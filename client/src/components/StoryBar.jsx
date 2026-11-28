import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useChat } from '../context/ChatContext';
import { api } from '../services/api';
import { fetchStoriesResilient } from '../services/story.service';
import { StoryUploadModal } from './StoryUploadModal';
import { StoryViewerModal } from './StoryViewerModal';

export const StoryBar = ({ onSelectUser }) => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { users, setSelectedUser } = useChat();

  const [storyGroups, setStoryGroups] = useState([]);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [viewerGroupIndex, setViewerGroupIndex] = useState(null);

  const fetchStories = useCallback(async () => {
    if (!user?._id) return;
    try {
      const merged = await fetchStoriesResilient(api, user._id);
      setStoryGroups(merged);
    } catch (err) {
      console.warn('Story fetch warning:', err.message);
    }
  }, [user?._id]);

  useEffect(() => {
    fetchStories();
    const interval = setInterval(fetchStories, 60_000);
    return () => clearInterval(interval);
  }, [fetchStories]);

  useEffect(() => {
    if (!socket) return undefined;

    const handleRefresh = () => {
      fetchStories();
    };

    const handleViewed = ({ storyId, viewer, viewCount }) => {
      setStoryGroups((prev) =>
        prev.map((group) => {
          if (!group.isOwn) return group;
          return {
            ...group,
            stories: group.stories.map((story) => {
              if (story._id !== storyId) return story;
              const exists = (story.viewers || []).some((v) => v.userId === viewer?.userId);
              return {
                ...story,
                viewCount: typeof viewCount === 'number' ? viewCount : story.viewCount,
                viewers:
                  viewer && !exists ? [viewer, ...(story.viewers || [])] : story.viewers || [],
              };
            }),
          };
        })
      );
    };

    const handleReacted = ({ storyId, reactions, reactionCounts }) => {
      const meId = String(user?._id || '');
      const myReaction =
        (reactions || []).find((r) => String(r.userId) === meId)?.type || null;
      setStoryGroups((prev) =>
        prev.map((group) => ({
          ...group,
          stories: group.stories.map((st) =>
            st._id === storyId
              ? { ...st, reactions: reactions || [], reactionCounts, myReaction }
              : st
          ),
        }))
      );
    };

    const handleCommented = ({ storyId, comment, commentCount }) => {
      setStoryGroups((prev) =>
        prev.map((group) => ({
          ...group,
          stories: group.stories.map((st) => {
            if (st._id !== storyId) return st;
            const existing = st.comments || [];
            const alreadyIn = existing.some((c) => String(c._id) === String(comment?._id));
            const nextComments = alreadyIn ? existing : [...existing, comment];
            return {
              ...st,
              comments: nextComments,
              commentCount: typeof commentCount === 'number' ? commentCount : nextComments.length,
            };
          }),
        }))
      );
    };

    const handleCommentDeleted = ({ storyId, commentId, commentCount }) => {
      setStoryGroups((prev) =>
        prev.map((group) => ({
          ...group,
          stories: group.stories.map((st) => {
            if (st._id !== storyId) return st;
            const nextComments = (st.comments || []).filter(
              (c) => String(c._id) !== String(commentId)
            );
            return {
              ...st,
              comments: nextComments,
              commentCount: typeof commentCount === 'number' ? commentCount : nextComments.length,
            };
          }),
        }))
      );
    };

    socket.on('story:created', handleRefresh);
    socket.on('story:deleted', handleRefresh);
    socket.on('story:viewed', handleViewed);
    socket.on('story:reacted', handleReacted);
    socket.on('story:commented', handleCommented);
    socket.on('story:commentDeleted', handleCommentDeleted);

    return () => {
      socket.off('story:created', handleRefresh);
      socket.off('story:deleted', handleRefresh);
      socket.off('story:viewed', handleViewed);
      socket.off('story:reacted', handleReacted);
      socket.off('story:commented', handleCommented);
      socket.off('story:commentDeleted', handleCommentDeleted);
    };
  }, [socket, fetchStories, user?._id]);

  const ownGroupIndex = storyGroups.findIndex((g) => g.isOwn);
  const ownGroup = ownGroupIndex >= 0 ? storyGroups[ownGroupIndex] : null;
  const otherGroups = storyGroups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => !group.isOwn);

  const myAvatar =
    user?.avatar ||
    `https://api.dicebear.com/7.x/notionists/svg?seed=${user?.username || 'me'}&backgroundColor=b6e3f4`;

  const handleStoryViewedLocal = (storyId) => {
    setStoryGroups((prev) =>
      prev.map((group) => {
        const updatedStories = group.stories.map((st) =>
          st._id === storyId ? { ...st, viewedByMe: true } : st
        );
        return {
          ...group,
          stories: updatedStories,
          hasUnviewed: updatedStories.some((st) => !st.viewedByMe),
        };
      })
    );
  };

  const handleStoryDeletedLocal = (storyId) => {
    setStoryGroups((prev) =>
      prev
        .map((group) => ({
          ...group,
          stories: group.stories.filter((st) => st._id !== storyId),
        }))
        .filter((group) => group.stories.length > 0)
    );
  };

  const handleStoryReactedLocal = ({ storyId, reactions, reactionCounts, myReaction }) => {
    setStoryGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: group.stories.map((st) =>
          st._id === storyId ? { ...st, reactions, reactionCounts, myReaction } : st
        ),
      }))
    );
  };

  const handleStoryCommentedLocal = ({ storyId, comment, commentCount }) => {
    setStoryGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: group.stories.map((st) => {
          if (st._id !== storyId) return st;
          const existing = st.comments || [];
          const alreadyIn = existing.some((c) => String(c._id) === String(comment?._id));
          const nextComments = alreadyIn ? existing : [...existing, comment];
          return {
            ...st,
            comments: nextComments,
            commentCount: typeof commentCount === 'number' ? commentCount : nextComments.length,
          };
        }),
      }))
    );
  };

  const handleStoryCommentDeletedLocal = ({ storyId, commentId }) => {
    setStoryGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: group.stories.map((st) => {
          if (st._id !== storyId) return st;
          const nextComments = (st.comments || []).filter(
            (c) => String(c._id) !== String(commentId)
          );
          return { ...st, comments: nextComments, commentCount: nextComments.length };
        }),
      }))
    );
  };

  const handleMessageFromStory = (storyOwner) => {
    if (!storyOwner?._id) return;
    const matched = users.find((u) => !u.isGroup && String(u._id) === String(storyOwner._id));
    if (matched) {
      setSelectedUser(matched);
      onSelectUser?.(matched);
    }
  };

  return (
    <>
      <div className="story-bar-container" role="region" aria-label="Stories">
        <div className="story-bar-scroll">
          {/* Your Story Circle */}
          <div className="story-item">
            <div className="story-avatar-slot">
              <button
                type="button"
                className={`story-ring-btn ${ownGroup ? 'has-story own' : 'empty'}`}
                onClick={() => {
                  if (ownGroup) {
                    setViewerGroupIndex(ownGroupIndex);
                  } else {
                    setIsUploadOpen(true);
                  }
                }}
                title={ownGroup ? 'View your story' : 'Add a photo or 20s video story'}
                aria-label={ownGroup ? 'View your story' : 'Add your story'}
              >
                <span className="story-ring-inner">
                  <img src={myAvatar} alt="Your story" className="story-ring-img" />
                </span>
              </button>
              <button
                type="button"
                className="story-add-badge"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsUploadOpen(true);
                }}
                title="Add story (photo or 20s video)"
                aria-label="Add story"
              >
                <Plus size={12} strokeWidth={3} />
              </button>
            </div>
            <span className="story-label">Your Story</span>
          </div>

          {/* Other Users' Stories */}
          {otherGroups.map(({ group, index }) => {
            const avatarSrc =
              group.user?.avatar ||
              `https://api.dicebear.com/7.x/notionists/svg?seed=${group.user?.username || group.user?.fullName}&backgroundColor=b6e3f4`;
            const firstName = (group.user?.fullName || 'User').split(' ')[0];
            return (
              <div key={group.user._id} className="story-item">
                <div className="story-avatar-slot">
                  <button
                    type="button"
                    className={`story-ring-btn ${group.hasUnviewed ? 'has-story unviewed' : 'viewed'}`}
                    onClick={() => setViewerGroupIndex(index)}
                    title={`View ${group.user?.fullName}'s story`}
                    aria-label={`View ${group.user?.fullName}'s story`}
                  >
                    <span className="story-ring-inner">
                      <img src={avatarSrc} alt={group.user?.fullName} className="story-ring-img" />
                    </span>
                  </button>
                </div>
                <span className="story-label">{firstName}</span>
              </div>
            );
          })}
        </div>
      </div>

      <StoryUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onPublished={() => {
          fetchStories();
        }}
      />

      <StoryViewerModal
        isOpen={viewerGroupIndex !== null}
        storyGroups={storyGroups}
        initialGroupIndex={viewerGroupIndex ?? 0}
        onClose={() => setViewerGroupIndex(null)}
        onStoryViewed={handleStoryViewedLocal}
        onStoryDeleted={handleStoryDeletedLocal}
        onStoryReacted={handleStoryReactedLocal}
        onStoryCommented={handleStoryCommentedLocal}
        onStoryCommentDeleted={handleStoryCommentDeletedLocal}
        onOpenAddStory={() => setIsUploadOpen(true)}
        onMessageUser={handleMessageFromStory}
      />
    </>
  );
};
