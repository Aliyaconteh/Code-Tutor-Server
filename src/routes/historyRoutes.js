import { Router } from 'express';
import { query } from 'express-validator';
import * as historyController from '../controllers/historyController.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';

const router = Router();

router.use(authenticate);

router.get('/', [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be positive integer'),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be 1-50'),
  query('language').optional().isString(),
  query('framework').optional().isString(),
  query('sortBy').optional().isIn(['created_at', 'language', 'framework']),
  query('sortOrder').optional().isIn(['asc', 'desc']),
  query('search').optional().isString(),
  validateRequest,
], historyController.getHistory);

router.get('/search', [
  query('q').isString().isLength({ min: 2 }).withMessage('Query must be at least 2 characters'),
  query('language').optional().isString(),
  query('framework').optional().isString(),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  validateRequest,
], historyController.searchHistory);

router.get('/filter', [
  query('language').optional().isString(),
  query('framework').optional().isString(),
  query('dateFrom').optional().isISO8601().withMessage('Invalid date format'),
  query('dateTo').optional().isISO8601().withMessage('Invalid date format'),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  validateRequest,
], historyController.filterHistory);

router.get('/languages', historyController.getLanguages);

export default router;