import mongoose from 'mongoose';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;

const storyViewerSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const storyReactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: ['heart', 'thumb', 'laughing', 'care'],
      required: true,
    },
    reactedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const storyCommentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const storySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    mediaType: {
      type: String,
      enum: ['image', 'video'],
      required: true,
    },
    mediaUrl: {
      type: String,
      required: true,
    },
    caption: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    textOverlay: {
      text: {
        type: String,
        trim: true,
        maxlength: 140,
        default: '',
      },
      color: {
        type: String,
        default: '#ffffff',
      },
      bgStyle: {
        type: String,
        enum: ['none', 'glass', 'solid'],
        default: 'glass',
      },
      position: {
        type: String,
        enum: ['top', 'center', 'bottom'],
        default: 'center',
      },
      x: { type: Number, default: 50 },
      y: { type: Number, default: 50 },
      scale: { type: Number, default: 1 },
    },
    filter: {
      type: String,
      enum: ['none', 'vivid', 'warm', 'cool', 'mono', 'sepia', 'fade', 'dramatic'],
      default: 'none',
    },
    music: {
      type: {
        type: String,
        enum: ['preset', 'custom', ''],
        default: '',
      },
      presetId: {
        type: String,
        default: '',
      },
      title: {
        type: String,
        trim: true,
        maxlength: 80,
        default: '',
      },
      artist: {
        type: String,
        trim: true,
        maxlength: 80,
        default: '',
      },
      audioUrl: {
        type: String,
        default: '',
      },
    },
    durationSeconds: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
      default: 5,
    },
    viewers: {
      type: [storyViewerSchema],
      default: [],
    },
    reactions: {
      type: [storyReactionSchema],
      default: [],
    },
    comments: {
      type: [storyCommentSchema],
      default: [],
    },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + STORY_TTL_MS),
    },
  },
  {
    timestamps: true,
  }
);

// Automatically expire stories 24 hours after creation
storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
storySchema.index({ userId: 1, createdAt: 1 });

export const Story = mongoose.model('Story', storySchema);
