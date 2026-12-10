import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();
dotenv.config({ path: path.join(__dirname, '../.env') });

import { app, server, getCurrentAppRelease, broadcastAppUpdate } from './socket/socket.js';
import { connectDB } from './config/db.js';
import { protectRoute } from './middleware/auth.middleware.js';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import messageRoutes from './routes/message.routes.js';
import aiRoutes from './routes/ai.routes.js';
import storyRoutes from './routes/story.routes.js';
import { startScheduledMessageWorker } from './services/scheduledMessage.service.js';
import { runStoryFileCleanup } from './controllers/story.controller.js';

const PORT = process.env.PORT || 5000;
const allowedOrigins = [
  ...(process.env.CLIENT_ORIGIN || process.env.CLIENT_URL || [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ].join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  'https://localhost',
];

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Middleware
// Story routes and raw binary attachment uploads handle their own large bodies (up to 100 MB for APK/app packages)
const defaultJsonParser = express.json({ limit: '25mb' });
app.use((req, res, next) => {
  if (req.path.startsWith('/api/stories') || req.path.startsWith('/api/messages/upload-attachment')) return next();
  return defaultJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Conversa API',
    health: '/api/health',
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'MERN Messaging Server',
    version: getCurrentAppRelease().version,
    timestamp: new Date(),
  });
});

app.get('/api/app-version', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    ...getCurrentAppRelease(),
  });
});

app.post('/api/app-version/notify', protectRoute, (req, res) => {
  const { version, message } = req.body || {};
  const release = broadcastAppUpdate({
    version: version || `${getCurrentAppRelease().version}-${Date.now()}`,
    message: message || 'Conversa has been updated with new features and improvements.',
  });
  res.status(200).json({ success: true, release });
});

app.use('/api', async (req, res, next) => {
  try {
    const connected = await connectDB();
    if (!connected) {
      return res.status(503).json({ message: 'Database connection unavailable' });
    }
    return next();
  } catch (error) {
    return next(error);
  }
});

// Serve static uploads (with proper APK/app MIME and download headers)
app.use(
  '/uploads',
  express.static(uploadsDir, {
    setHeaders: (res, filePath) => {
      const ext = path.extname(filePath).toLowerCase();
      if (ext === '.apk') {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      } else if (['.xapk', '.apks', '.aab', '.ipa', '.exe', '.msi', '.dmg', '.appimage', '.deb', '.rpm', '.zip'].includes(ext)) {
        res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
      }
    },
  })
);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/stories', storyRoutes);

// Global JSON error handler (prevents socket resets / HTML error pages on large uploads)
app.use((err, req, res, next) => {
  if (!err) return next();
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({
      success: false,
      message: 'Uploaded file is too large. Please keep videos under 10 MB and audio under 5 MB.',
    });
  }
  console.error('Unhandled API error:', err.message || err);
  return res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error.',
  });
});

export default app;

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

// Start Server immediately so dev restarts don't cause long ECONNREFUSED windows
const startServer = () => {
  server.listen(PORT, () => {
    console.log(`\x1b[35m✨ Server running on http://localhost:${PORT}\x1b[0m`);
    console.log(`\x1b[36m📡 Socket.IO server ready for real-time messaging\x1b[0m`);
  });

  connectDB()
    .then((connected) => {
      if (connected) {
        startScheduledMessageWorker();
        // Remove expired story media files from disk (hourly)
        setTimeout(runStoryFileCleanup, 60 * 1000);
        setInterval(runStoryFileCleanup, 60 * 60 * 1000);
      }
    })
    .catch((err) => {
      console.error('Startup DB connection error:', err.message);
    });
};

if (!process.env.VERCEL) {
  startServer();
}
