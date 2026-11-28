import express from 'express';
import { protectRoute } from '../middleware/auth.middleware.js';
import {
  getStories,
  createStory,
  markStoryViewed,
  deleteStory,
} from '../controllers/story.controller.js';

const router = express.Router();

router.use(protectRoute);

router.get('/', getStories);
router.post('/', createStory);
router.post('/:storyId/view', markStoryViewed);
router.delete('/:storyId', deleteStory);

export default router;
