import { Router } from 'express';
import { body } from 'express-validator';
import * as analysisController from '../controllers/analysisController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { upload, handleUploadError } from '../middleware/uploadMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

router.use(authenticate);

router.post('/', [
  body('code').isString().isLength({ min: 1, max: 50000 }).withMessage('Code required, max 50000 characters'),
  body('language').optional().isString().withMessage('Language must be a string'),
  body('provider').optional().isIn(['gemini', 'openai']).withMessage('Invalid provider'),
  validateRequest,
], analysisController.analyzeCode);

router.post('/upload', upload.single('file'), handleUploadError, [
  body('provider').optional().isIn(['gemini', 'openai']).withMessage('Invalid provider'),
  validateRequest,
], analysisController.uploadFile);

router.get('/:id', analysisController.getAnalysis);

router.delete('/:id', analysisController.deleteAnalysis);

export default router;