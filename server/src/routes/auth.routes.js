import express from 'express';
import {
  signup,
  login,
  forgotPassword,
  resetPassword,
  getMe,
  updateProfile,
  deleteAccount,
  getLinkedDevices,
  createDeviceLinkCode,
  linkDevice,
  unlinkDevice,
} from '../controllers/auth.controller.js';
import { protectRoute } from '../middleware/auth.middleware.js';

const router = express.Router();

router.post('/signup', signup);
router.post('/login', login);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/devices/link', linkDevice);
router.get('/me', protectRoute, getMe);
router.get('/devices', protectRoute, getLinkedDevices);
router.post('/devices/link-code', protectRoute, createDeviceLinkCode);
router.put('/profile', protectRoute, updateProfile);
router.delete('/devices/:deviceId', protectRoute, unlinkDevice);
router.delete('/account', protectRoute, deleteAccount);

export default router;
