import mongoose from 'mongoose';

const linkedDeviceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  deviceId: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  deviceType: { type: String, enum: ['phone', 'tablet', 'laptop', 'desktop', 'browser'], default: 'browser' },
  userAgent: { type: String, default: '', maxlength: 512 },
  lastActiveAt: { type: Date, default: Date.now },
}, { timestamps: true });

export const LinkedDevice = mongoose.model('LinkedDevice', linkedDeviceSchema);
