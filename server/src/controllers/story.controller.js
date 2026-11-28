import { Story } from '../models/Story.js';
import { User } from '../models/User.js';
import { io, getUserRoom } from '../socket/socket.js';
import {
  validateStoryPayload,
  formatStoryForViewer,
  groupStoriesByUser,
} from '../services/story.service.js';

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
      .populate('viewers.userId', 'fullName username avatar');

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

    const story = await Story.create({
      userId: currentUserId,
      ...validation.data,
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

    await story.deleteOne();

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
