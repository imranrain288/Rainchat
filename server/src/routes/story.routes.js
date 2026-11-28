import express from 'express';
import { protectRoute } from '../middleware/auth.middleware.js';
import {
  getStories,
  createStory,
  markStoryViewed,
  deleteStory,
  reactToStory,
  addStoryComment,
  deleteStoryComment,
} from '../controllers/story.controller.js';

const router = express.Router();

router.use(protectRoute);

router.get('/', getStories);
router.post('/', createStory);
router.post('/:storyId/view', markStoryViewed);
router.post('/:storyId/react', reactToStory);
router.post('/:storyId/comments', addStoryComment);
router.delete('/:storyId/comments/:commentId', deleteStoryComment);
router.delete('/:storyId', deleteStory);

export default router;
