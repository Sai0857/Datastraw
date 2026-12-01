import { Router } from 'express';
import { createShift, listShifts, updateShift } from '../controllers/shiftController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { shiftSchema } from '../validators/organizationValidator.js';

const router = Router();

router.use(authenticate);
router.get('/', listShifts);
router.post('/', authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER), validate({ body: shiftSchema }), createShift);
router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: shiftSchema.partial() }),
  updateShift
);

export default router;
