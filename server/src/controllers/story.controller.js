import { Story } from '../models/Story.js';
import { User } from '../models/User.js';
import { io, getUserRoom } from '../socket/socket.js';
import {
  validateStoryPayload,
  saveStoryMediaFile,
  deleteStoryMediaFile,
  cleanupOrphanStoryFiles,
  validateStoryReactionType,
  validateStoryCommentText,
  summarizeStoryReactions,
  formatStoryForViewer,
  groupStoriesByUser,
} from '../services/story.service.js';

export const runStoryFileCleanup = async () => {
  try {
    const activeStories = await Story.find({}).select('mediaUrl');
    await cleanupOrphanStoryFiles(activeStories.map((s) => s.mediaUrl));
  } catch (error) {
    console.warn('Story file cleanup skipped:', error.message);
  }
};

export const getStories = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const me = await User.findById(currentUserId).select('blockedUsers');
    const blockedByMeIds = (me?.blockedUsers || []).map((id) => id.toString());

    const usersBlockingMe = await User.find({ blockedUsers: currentUserId }).select('_id');
    const blockedMeIds = usersBlockingMe.map((u) => u._id.toString());
    const excludedIds = [...new Set([...blockedByMeIds, ...blockedMeIds])];

    const now = new Date();
    const query = {
      expiresAt: { $gt: now },
      ...(excludedIds.length > 0 ? { userId: { $nin: excludedIds } } : {}),
    };

    const stories = await Story.find(query)
      .sort({ createdAt: 1 })
      .populate('userId', 'fullName username avatar')
      .populate('viewers.userId', 'fullName username avatar')
      .populate('reactions.userId', 'fullName username avatar')
      .populate('comments.userId', 'fullName username avatar');

    const storyGroups = groupStoriesByUser(stories, currentUserId);

    return res.status(200).json({
      success: true,
      storyGroups,
    });
  } catch (error) {
    console.error('Error fetching stories:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load stories.',
      error: error.message,
    });
  }
};

export const createStory = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const validation = validateStoryPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: validation.message,
      });
    }

    const storedMediaUrl = await saveStoryMediaFile(validation.data.mediaUrl);

    const story = await Story.create({
      userId: currentUserId,
      ...validation.data,
      mediaUrl: storedMediaUrl,
    });

    await story.populate('userId', 'fullName username avatar');

    const formattedForOwner = formatStoryForViewer(story, currentUserId);

    // Notify connected clients so story rings refresh in real time
    io.emit('story:created', {
      storyId: String(story._id),
      userId: String(currentUserId),
    });

    return res.status(201).json({
      success: true,
      story: formattedForOwner,
    });
  } catch (error) {
    console.error('Error creating story:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to publish story.',
      error: error.message,
    });
  }
};

export const markStoryViewed = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const { storyId } = req.params;

    const story = await Story.findById(storyId);
    if (!story || new Date(story.expiresAt) <= new Date()) {
      return res.status(404).json({
        success: false,
        message: 'Story not found or has expired.',
      });
    }

    const ownerId = story.userId.toString();
    if (ownerId !== currentUserId.toString()) {
      const alreadyViewed = story.viewers.some(
        (v) => v.userId.toString() === currentUserId.toString()
      );
      if (!alreadyViewed) {
        story.viewers.push({ userId: currentUserId, viewedAt: new Date() });
        await story.save();

        const ownerRoom = getUserRoom(ownerId);
        if (ownerRoom) {
          io.to(ownerRoom).emit('story:viewed', {
            storyId: String(story._id),
            viewer: {
              userId: String(currentUserId),
              fullName: req.user.fullName,
              username: req.user.username,
              avatar: req.user.avatar,
              viewedAt: new Date().toISOString(),
            },
            viewCount: story.viewers.length,
          });
        }
      }
    }

    return res.status(200).json({
      success: true,
      storyId: String(story._id),
      viewCount: story.viewers.length,
    });
  } catch (error) {
    console.error('Error marking story viewed:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update story view status.',
      error: error.message,
    });
  }
};

export const deleteStory = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const { storyId } = req.params;

    const story = await Story.findById(storyId);
    if (!story) {
      return res.status(404).json({
        success: false,
        message: 'Story not found.',
      });
    }

    if (story.userId.toString() !== currentUserId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only delete your own stories.',
      });
    }

    const storedMediaUrl = story.mediaUrl;
    await story.deleteOne();
    deleteStoryMediaFile(storedMediaUrl);

    io.emit('story:deleted', {
      storyId: String(storyId),
      userId: String(currentUserId),
    });

    return res.status(200).json({
      success: true,
      storyId: String(storyId),
    });
  } catch (error) {
    console.error('Error deleting story:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete story.',
      error: error.message,
    });
  }
};

export const reactToStory = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const { storyId } = req.params;
    const check = validateStoryReactionType(req.body?.type);
    if (!check.valid) {
      return res.status(400).json({ success: false, message: check.message });
    }

    const story = await Story.findById(storyId);
    if (!story || new Date(story.expiresAt) <= new Date()) {
      return res.status(404).json({ success: false, message: 'Story not found or has expired.' });
    }

    const existingIdx = story.reactions.findIndex(
      (r) => r.userId.toString() === currentUserId.toString()
    );

    if (existingIdx >= 0) {
      if (story.reactions[existingIdx].type === check.type) {
        // Toggle off same reaction
        story.reactions.splice(existingIdx, 1);
      } else {
        story.reactions[existingIdx].type = check.type;
        story.reactions[existingIdx].reactedAt = new Date();
      }
    } else {
      story.reactions.push({
        userId: currentUserId,
        type: check.type,
        reactedAt: new Date(),
      });
    }

    await story.save();
    await story.populate('reactions.userId', 'fullName username avatar');

    const summary = summarizeStoryReactions(story.reactions, currentUserId);

    io.emit('story:reacted', {
      storyId: String(story._id),
      reactions: summary.reactions,
      reactionCounts: summary.reactionCounts,
    });

    return res.status(200).json({
      success: true,
      storyId: String(story._id),
      reactions: summary.reactions,
      reactionCounts: summary.reactionCounts,
      myReaction: summary.myReaction,
    });
  } catch (error) {
    console.error('Error reacting to story:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update story reaction.',
      error: error.message,
    });
  }
};

export const addStoryComment = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const { storyId } = req.params;
    const check = validateStoryCommentText(req.body?.text);
    if (!check.valid) {
      return res.status(400).json({ success: false, message: check.message });
    }

    const story = await Story.findById(storyId);
    if (!story || new Date(story.expiresAt) <= new Date()) {
      return res.status(404).json({ success: false, message: 'Story not found or has expired.' });
    }

    story.comments.push({
      userId: currentUserId,
      text: check.text,
      createdAt: new Date(),
    });
    await story.save();

    const created = story.comments[story.comments.length - 1];
    const formattedComment = {
      _id: String(created._id),
      userId: String(currentUserId),
      fullName: req.user.fullName || 'User',
      username: req.user.username || '',
      avatar: req.user.avatar || '',
      text: created.text,
      createdAt: created.createdAt,
    };

    io.emit('story:commented', {
      storyId: String(story._id),
      comment: formattedComment,
      commentCount: story.comments.length,
    });

    return res.status(201).json({
      success: true,
      storyId: String(story._id),
      comment: formattedComment,
      commentCount: story.comments.length,
    });
  } catch (error) {
    console.error('Error commenting on story:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to post story comment.',
      error: error.message,
    });
  }
};

export const deleteStoryComment = async (req, res) => {
  try {
    const currentUserId = req.user._id;
    const { storyId, commentId } = req.params;

    const story = await Story.findById(storyId);
    if (!story) {
      return res.status(404).json({ success: false, message: 'Story not found.' });
    }

    const comment = story.comments.id(commentId);
    if (!comment) {
      return res.status(404).json({ success: false, message: 'Comment not found.' });
    }

    const isCommentAuthor = comment.userId.toString() === currentUserId.toString();
    const isStoryOwner = story.userId.toString() === currentUserId.toString();
    if (!isCommentAuthor && !isStoryOwner) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this comment.' });
    }

    comment.deleteOne();
    await story.save();

    io.emit('story:commentDeleted', {
      storyId: String(story._id),
      commentId: String(commentId),
      commentCount: story.comments.length,
    });

    return res.status(200).json({
      success: true,
      storyId: String(story._id),
      commentId: String(commentId),
      commentCount: story.comments.length,
    });
  } catch (error) {
    console.error('Error deleting story comment:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete comment.',
      error: error.message,
    });
  }
};
