import { Router } from 'express';
import {
  decideLeaveRequest,
  listLeaveRequests,
  previewLeaveImpact,
  submitLeaveRequest,
} from '../controllers/availabilityController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { leaveDecisionSchema, leaveRequestSchema } from '../validators/calendarValidator.js';

const router = Router();

router.use(authenticate);
router.get('/', listLeaveRequests);
router.get('/impact-preview', previewLeaveImpact);
router.post('/', validate({ body: leaveRequestSchema }), submitLeaveRequest);
router.patch(
  '/:id/decision',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: leaveDecisionSchema }),
  decideLeaveRequest
);

export default router;
