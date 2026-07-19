import { Router } from 'express';
import { body } from 'express-validator';
import * as profileController from '../controllers/profileController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

router.use(authenticate);

router.get('/dashboard', profileController.getDashboard);

router.get('/', profileController.getProfile);

router.put('/', [
  body('name').optional().trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  body('avatar_url').optional().isURL().withMessage('Avatar must be a valid URL'),
  validateRequest,
], profileController.updateProfile);

router.delete('/', [
  body('password').notEmpty().withMessage('Password required for confirmation'),
  validateRequest,
], profileController.deleteAccount);

export default router;