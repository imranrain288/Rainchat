import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Message } from '../models/Message.js';
import { Conversation } from '../models/Conversation.js';
import { Story } from '../models/Story.js';
import { User } from '../models/User.js';
import { DeviceLink } from '../models/DeviceLink.js';
import { LinkedDevice } from '../models/LinkedDevice.js';
import { sendPasswordResetOtpEmail } from '../services/email.service.js';
import { io } from '../socket/socket.js';

const getJwtSecret = () =>
  process.env.JWT_SECRET || 'super_secret_jwt_key_mern_messaging_2026_xyz!@#';

const createToken = (userId, deviceId) =>
  jwt.sign({ id: userId, ...(deviceId ? { deviceId } : {}) }, getJwtSecret(), { expiresIn: '7d' });

const getDeviceDetails = (req) => {
  const deviceId = String(req.body?.deviceId || '').trim().slice(0, 128);
  const deviceType = ['phone', 'tablet', 'laptop', 'desktop', 'browser'].includes(req.body?.deviceType)
    ? req.body.deviceType : 'browser';
  const fallbackName = deviceType === 'phone' ? 'Phone' : deviceType === 'laptop' ? 'Laptop' : deviceType === 'desktop' ? 'Desktop' : 'This browser';
  return { deviceId, deviceType, name: String(req.body?.deviceName || fallbackName).trim().slice(0, 80) || fallbackName, userAgent: String(req.get('user-agent') || '').slice(0, 512) };
};

const registerDevice = async (userId, req) => {
  const device = getDeviceDetails(req);
  if (!device.deviceId) return null;
  await LinkedDevice.findOneAndUpdate({ deviceId: device.deviceId }, { $set: { ...device, userId, lastActiveAt: new Date() } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  return device.deviceId;
};

const normalizePhoneInput = (rawPhone) => {
  if (typeof rawPhone !== 'string' || !rawPhone.trim()) return null;
  let cleaned = rawPhone.trim().replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { error: 'Phone number must contain between 7 and 15 digits.' };
  }
  return {
    phone: hasPlus ? `+${digits}` : digits,
    phoneNormalized: digits,
  };
};

const publicUser = (user) => {
  const userData = user.toObject();
  delete userData.password;
  delete userData.blockedUsers;
  delete userData.resetPasswordOtp;
  delete userData.resetPasswordOtpExpires;
  return userData;
};

export const signup = async (req, res) => {
  try {
    const { fullName, username, email, phone, password, avatar, bio } = req.body;
    if (!fullName?.trim() || !username?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Please provide all required fields.' });
    }

    const trimmedFullName = fullName.trim();
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();
    let parsedPhone = null;
    if (phone && String(phone).trim()) {
      parsedPhone = normalizePhoneInput(String(phone));
      if (parsedPhone?.error) {
        return res.status(400).json({ success: false, message: parsedPhone.error });
      }
    }

    // 1. Name validation: all are letters
    const nameRegex = /^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/;
    if (!nameRegex.test(trimmedFullName)) {
      return res.status(400).json({ success: false, message: 'Name must contain only letters.' });
    }

    // 2. Username validation: all are letters and no white space
    const usernameRegex = /^[a-zA-Z]+$/;
    if (!usernameRegex.test(normalizedUsername)) {
      return res.status(400).json({
        success: false,
        message: 'Username must contain only letters and no white space or numbers.',
      });
    }

    if (normalizedUsername.length < 3) {
      return res.status(400).json({ success: false, message: 'Username must be at least 3 characters long.' });
    }

    // 3. Email validation: start with letters and email valid format rule
    const emailRegex = /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Email must start with a letter and follow a valid email format (e.g. user@example.com).',
      });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
    }

    const duplicateChecks = [{ username: normalizedUsername }, { email: normalizedEmail }];
    if (parsedPhone) {
      duplicateChecks.push({ phone: parsedPhone.phone }, { phoneNormalized: parsedPhone.phoneNormalized });
    }

    const existingUser = await User.findOne({ $or: duplicateChecks });
    if (existingUser) {
      if (parsedPhone && (existingUser.phone === parsedPhone.phone || existingUser.phoneNormalized === parsedPhone.phoneNormalized)) {
        return res.status(409).json({ success: false, message: 'This phone number is already registered.' });
      }
      return res.status(409).json({ success: false, message: 'Username or email is already in use.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userPayload = {
      fullName: trimmedFullName,
      username: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword,
      avatar,
      bio,
    };
    if (parsedPhone) {
      userPayload.phone = parsedPhone.phone;
      userPayload.phoneNormalized = parsedPhone.phoneNormalized;
    }

    const user = await User.create(userPayload);

    const userObj = publicUser(user);

    // Notify all connected clients in real-time that a new user registered
    try {
      io.emit('userRegistered', userObj);
    } catch (socketError) {
      console.warn('Socket userRegistered emit error:', socketError.message);
    }

    return res.status(201).json({
      success: true,
      user: userObj,
      token: createToken(user._id, await registerDevice(user._id, req)),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Username, email, or phone number is already in use.' });
    }
    if (error.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('Error in signup:', error);
    return res.status(500).json({ success: false, message: 'Failed to create account.' });
  }
};

export const login = async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier?.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Email, username, or phone number and password are required.' });
    }

    const rawIdentifier = identifier.trim();
    const normalizedIdentifier = rawIdentifier.toLowerCase();
    const lookupCriteria = [
      { email: normalizedIdentifier },
      { username: normalizedIdentifier },
    ];

    const parsedPhone = normalizePhoneInput(rawIdentifier);
    if (parsedPhone && !parsedPhone.error) {
      lookupCriteria.push(
        { phone: parsedPhone.phone },
        { phoneNormalized: parsedPhone.phoneNormalized }
      );
      if (parsedPhone.phoneNormalized.length >= 10) {
        const tail10 = parsedPhone.phoneNormalized.slice(-10);
        lookupCriteria.push({ phoneNormalized: new RegExp(`${tail10}$`) });
      }
    }

    const user = await User.findOne({ $or: lookupCriteria });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials or password.' });
    }

    const deviceId = await registerDevice(user._id, req);
    return res.status(200).json({
      success: true,
      user: publicUser(user),
      token: createToken(user._id, deviceId),
    });
  } catch (error) {
    console.error('Error in login:', error);
    return res.status(500).json({ success: false, message: 'Failed to log in.' });
  }
};

export const getLinkedDevices = async (req, res) => {
  const devices = await LinkedDevice.find({ userId: req.user._id }).sort({ lastActiveAt: -1 }).lean();
  return res.status(200).json({ success: true, devices, currentDeviceId: req.auth?.deviceId || '' });
};

export const createDeviceLinkCode = async (req, res) => {
  const code = `${Math.random().toString(36).slice(2, 6)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await DeviceLink.deleteMany({ userId: req.user._id });
  await DeviceLink.create({ userId: req.user._id, code, expiresAt });
  return res.status(201).json({ success: true, code, expiresAt: expiresAt.toISOString() });
};

export const linkDevice = async (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ success: false, message: 'Enter the linking code.' });
  const link = await DeviceLink.findOne({ code, expiresAt: { $gt: new Date() } });
  if (!link) return res.status(400).json({ success: false, message: 'That linking code is invalid or has expired.' });
  const user = await User.findById(link.userId);
  if (!user) return res.status(404).json({ success: false, message: 'The account for this linking code was not found.' });
  const deviceId = await registerDevice(user._id, req);
  if (!deviceId) return res.status(400).json({ success: false, message: 'Could not identify this device. Try again.' });
  await link.deleteOne();
  return res.status(200).json({ success: true, user: publicUser(user), token: createToken(user._id, deviceId) });
};

export const unlinkDevice = async (req, res) => {
  const device = await LinkedDevice.findOne({ _id: req.params.deviceId, userId: req.user._id });
  if (!device) return res.status(404).json({ success: false, message: 'Linked device not found.' });
  if (String(device.deviceId) === String(req.auth?.deviceId || '')) return res.status(400).json({ success: false, message: 'You cannot remove the device you are currently using.' });
  await device.deleteOne();
  return res.status(200).json({ success: true, message: 'Device unlinked.' });
};

export const getMe = (req, res) => {
  return res.status(200).json({ success: true, user: req.user });
};

export const updateProfile = async (req, res) => {
  try {
    const updates = {};
    let unsetPhone = false;
    for (const field of ['fullName', 'bio', 'avatar', 'displayPreference']) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }
    if (req.body.username !== undefined) {
      const normalizedUsername = String(req.body.username || '')
        .trim()
        .replace(/^@+/, '')
        .toLowerCase();
      if (normalizedUsername.length < 3) {
        return res.status(400).json({ success: false, message: 'Username must be at least 3 characters.' });
      }
      if (!/^[a-zA-Z]+$/.test(normalizedUsername)) {
        return res.status(400).json({ success: false, message: 'Username must contain only letters with no spaces or numbers.' });
      }
      const existingUsernameOwner = await User.findOne({
        _id: { $ne: req.user._id },
        username: normalizedUsername,
      });
      if (existingUsernameOwner) {
        return res.status(409).json({ success: false, message: 'This username is already taken.' });
      }
      updates.username = normalizedUsername;
    }
    if (req.body.email !== undefined) {
      const normalizedEmail = String(req.body.email || '').trim().toLowerCase();
      const emailRegex = /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailRegex.test(normalizedEmail)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
      }
      const existingEmailOwner = await User.findOne({
        _id: { $ne: req.user._id },
        email: normalizedEmail,
      });
      if (existingEmailOwner) {
        return res.status(409).json({ success: false, message: 'This email address is already registered to another account.' });
      }
      updates.email = normalizedEmail;
    }
    if (updates.bio !== undefined) {
      updates.bio = String(updates.bio || '').trim().slice(0, 120);
    }
    if (req.body.phone !== undefined) {
      const rawPhone = String(req.body.phone || '').trim();
      if (!rawPhone) {
        unsetPhone = true;
      } else {
        const parsedPhone = normalizePhoneInput(rawPhone);
        if (parsedPhone?.error) {
          return res.status(400).json({ success: false, message: parsedPhone.error });
        }
        const existingPhoneOwner = await User.findOne({
          _id: { $ne: req.user._id },
          $or: [{ phone: parsedPhone.phone }, { phoneNormalized: parsedPhone.phoneNormalized }],
        });
        if (existingPhoneOwner) {
          return res.status(409).json({ success: false, message: 'This phone number is already registered to another account.' });
        }
        updates.phone = parsedPhone.phone;
        updates.phoneNormalized = parsedPhone.phoneNormalized;
      }
    }
    if (updates.displayPreference !== undefined) {
      const normalizedPref = String(updates.displayPreference).trim().toLowerCase();
      if (!['original', 'devanagari', 'roman', 'english', 'nepali', 'hindi'].includes(normalizedPref)) {
        return res.status(400).json({
          success: false,
          message: 'Display preference must be original, devanagari, roman, english, nepali, or hindi.',
        });
      }
      updates.displayPreference = normalizedPref;
    }
    if (updates.fullName !== undefined) {
      updates.fullName = updates.fullName.trim();
      if (!updates.fullName) {
        return res.status(400).json({ success: false, message: 'Full name cannot be empty.' });
      }
      const nameRegex = /^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/;
      if (!nameRegex.test(updates.fullName)) {
        return res.status(400).json({ success: false, message: 'Name must contain only letters.' });
      }
    }

    const updateQuery = unsetPhone
      ? { ...(Object.keys(updates).length ? { $set: updates } : {}), $unset: { phone: 1, phoneNormalized: 1 } }
      : updates;

    const user = await User.findByIdAndUpdate(req.user._id, updateQuery, {
      new: true,
      runValidators: true,
    }).select('-password -resetPasswordOtp -resetPasswordOtpExpires');

    if (user) {
      io.emit('userProfileUpdated', {
        userId: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        phone: user.phone || '',
        bio: user.bio || '',
        avatar: user.avatar || '',
      });
    }

    return res.status(200).json({ success: true, user });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: error.message });
    }
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Username, email, or phone is already in use.' });
    }
    console.error('Error in updateProfile:', error);
    return res.status(500).json({ success: false, message: 'Failed to update profile.' });
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email?.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide your email address.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const emailRegex = /^[a-zA-Z][a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Email must start with a letter and follow a valid email format (e.g. user@example.com).',
      });
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'No registered account found with this email address.' });
    }

    // Generate secure 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const hashedOtp = await bcrypt.hash(otp, 10);

    user.resetPasswordOtp = hashedOtp;
    user.resetPasswordOtpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    await user.save();

    await sendPasswordResetOtpEmail({
      toEmail: user.email,
      otp,
      recipientName: user.fullName,
    });

    // NOTE: The OTP is deliberately NOT returned in the API response
    // to strictly adhere to: "otp not shown in login panel during reset password, it only sent to the valid email with otp shown there"
    return res.status(200).json({
      success: true,
      message: 'A 6-digit verification code has been sent to your email. Please check your inbox.',
    });
  } catch (error) {
    console.error('Error in forgotPassword:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to send password reset email. Please try again.',
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email?.trim() || !otp?.trim() || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email, verification code (OTP), and new password are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(404).json({ success: false, message: 'No registered account found with this email address.' });
    }

    if (!user.resetPasswordOtp || !user.resetPasswordOtpExpires) {
      return res.status(400).json({
        success: false,
        message: 'No active password reset request found. Please request a new code.',
      });
    }

    if (new Date() > new Date(user.resetPasswordOtpExpires)) {
      return res.status(400).json({
        success: false,
        message: 'Verification code has expired. Please request a new code.',
      });
    }

    const isMatch = await bcrypt.compare(otp.trim(), user.resetPasswordOtp);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Invalid verification code. Please check your email and try again.',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.resetPasswordOtp = null;
    user.resetPasswordOtpExpires = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully! You can now log in with your new password.',
    });
  } catch (error) {
    console.error('Error in resetPassword:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to reset password. Please try again.',
    });
  }
};

export const deleteAccount = async (req, res) => {
  try {
    const userId = req.user._id;
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    await Message.deleteMany({ $or: [{ senderId: userId }, { receiverId: userId }] });
    await Message.updateMany({ favoritedBy: userId }, { $pull: { favoritedBy: userId } });
    await Story.deleteMany({ userId });
    await Story.updateMany(
      { $or: [{ 'viewers.userId': userId }, { 'reactions.userId': userId }, { 'comments.userId': userId }] },
      { $pull: { viewers: { userId }, reactions: { userId }, comments: { userId } } }
    );
    await Conversation.deleteMany({ participants: userId });
    await User.updateMany({ blockedUsers: userId }, { $pull: { blockedUsers: userId } });
    await user.deleteOne();

    return res.status(200).json({ success: true, message: 'Account deleted.' });
  } catch (error) {
    console.error('Error deleting account:', error);
    return res.status(500).json({ success: false, message: 'Could not delete the account.' });
  }
};
