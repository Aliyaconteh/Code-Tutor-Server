import { Router } from 'express';
import { body, param } from 'express-validator';
import * as chatController from '../controllers/chatController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

router.use(authenticate);

router.post('/', [
  body('analysisId').isUUID().withMessage('Valid analysis ID required'),
  body('message').isString().isLength({ min: 1, max: 5000 }).withMessage('Message required, max 5000 characters'),
  body('provider').optional().isIn(['gemini', 'openai']).withMessage('Invalid provider'),
  validateRequest,
], chatController.sendMessage);

router.get('/:analysisId', [
  param('analysisId').isUUID().withMessage('Valid analysis ID required'),
  validateRequest,
], chatController.getChatHistory);

router.delete('/:analysisId', [
  param('analysisId').isUUID().withMessage('Valid analysis ID required'),
  validateRequest,
], chatController.deleteChatHistory);

export default router;