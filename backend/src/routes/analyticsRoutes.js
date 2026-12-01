import { Router } from 'express';
import { getDashboardOverview } from '../controllers/dashboardController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);
router.get('/summary', getDashboardOverview);

export default router;
