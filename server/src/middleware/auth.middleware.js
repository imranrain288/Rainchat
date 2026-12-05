import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { LinkedDevice } from '../models/LinkedDevice.js';

const getJwtSecret = () =>
  process.env.JWT_SECRET || 'super_secret_jwt_key_mern_messaging_2026_xyz!@#';

export const protectRoute = async (req, res, next) => {
  try {
    let token = null;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.cookies && req.cookies.jwt) {
      token = req.cookies.jwt;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No token provided.',
      });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    req.auth = decoded;

    const user = await User.findById(decoded.id).select('-password -blockedUsers');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User belonging to this token no longer exists.',
      });
    }

    if (decoded.deviceId) {
      const linkedDevice = await LinkedDevice.exists({ userId: user._id, deviceId: decoded.deviceId });
      if (!linkedDevice) {
        return res.status(401).json({ success: false, message: 'This device has been unlinked.' });
      }
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Invalid token.' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired. Please log in again.' });
    }
    return res.status(500).json({ success: false, message: 'Authentication error.', error: error.message });
  }
};
