import { Router } from 'express';
import { listAuditLogs } from '../controllers/auditController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);
router.get('/', authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER), listAuditLogs);

export default router;
