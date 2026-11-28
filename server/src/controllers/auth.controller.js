import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Message } from '../models/Message.js';
import { Conversation } from '../models/Conversation.js';
import { User } from '../models/User.js';
import { sendPasswordResetOtpEmail } from '../services/email.service.js';
import { io } from '../socket/socket.js';

const getJwtSecret = () =>
  process.env.JWT_SECRET || 'super_secret_jwt_key_mern_messaging_2026_xyz!@#';

const createToken = (userId) =>
  jwt.sign({ id: userId }, getJwtSecret(), { expiresIn: '7d' });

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
    const { fullName, username, email, password, avatar, bio } = req.body;
    if (!fullName?.trim() || !username?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ success: false, message: 'Please provide all required fields.' });
    }

    const trimmedFullName = fullName.trim();
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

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

    const existingUser = await User.findOne({
      $or: [{ username: normalizedUsername }, { email: normalizedEmail }],
    });
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'Username or email is already in use.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      fullName: trimmedFullName,
      username: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword,
      avatar,
      bio,
    });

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
      token: createToken(user._id),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Username or email is already in use.' });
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
      return res.status(400).json({ success: false, message: 'Username/email and password are required.' });
    }

    const normalizedIdentifier = identifier.trim().toLowerCase();
    const user = await User.findOne({
      $or: [{ email: normalizedIdentifier }, { username: normalizedIdentifier }],
    });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ success: false, message: 'Invalid username/email or password.' });
    }

    return res.status(200).json({
      success: true,
      user: publicUser(user),
      token: createToken(user._id),
    });
  } catch (error) {
    console.error('Error in login:', error);
    return res.status(500).json({ success: false, message: 'Failed to log in.' });
  }
};

export const getMe = (req, res) => {
  return res.status(200).json({ success: true, user: req.user });
};

export const updateProfile = async (req, res) => {
  try {
    const updates = {};
    for (const field of ['fullName', 'bio', 'avatar', 'displayPreference']) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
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

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    }).select('-password -resetPasswordOtp -resetPasswordOtpExpires');

    return res.status(200).json({ success: true, user });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ success: false, message: error.message });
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
    await Conversation.deleteMany({ participants: userId });
    await User.updateMany({ blockedUsers: userId }, { $pull: { blockedUsers: userId } });
    await user.deleteOne();

    return res.status(200).json({ success: true, message: 'Account deleted.' });
  } catch (error) {
    console.error('Error deleting account:', error);
    return res.status(500).json({ success: false, message: 'Could not delete the account.' });
  }
};
