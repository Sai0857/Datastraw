import { Router } from 'express';
import { createPod, getPodById, listPods, updatePod } from '../controllers/podController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { podSchema } from '../validators/organizationValidator.js';

const router = Router();

router.use(authenticate);

router.get('/', listPods);
router.get('/:id', getPodById);
router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: podSchema }),
  createPod
);
router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: podSchema.partial() }),
  updatePod
);

export default router;
