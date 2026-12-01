import { Router } from 'express';
import { getReportData } from '../controllers/reportController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);
router.get('/', getReportData);

export default router;
