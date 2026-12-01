import { Router } from 'express';
import {
  createAssignment,
  deleteAssignment,
  listAssignments,
  updateAssignment,
} from '../controllers/assignmentController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { assignmentSchema } from '../validators/organizationValidator.js';

const router = Router();

router.use(authenticate);

router.get('/', listAssignments);

router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: assignmentSchema }),
  createAssignment
);

router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: assignmentSchema.partial() }),
  updateAssignment
);

router.delete(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  deleteAssignment
);

export default router;
