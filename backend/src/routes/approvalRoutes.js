import { Router } from 'express';
import { listApprovals, processApprovalAction } from '../controllers/approvalController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { approvalActionSchema } from '../validators/rosterValidator.js';

const router = Router();

router.use(authenticate);
router.get('/', listApprovals);
router.post('/:rosterId/action', validate({ body: approvalActionSchema }), processApprovalAction);

export default router;
