import { Router } from 'express';
import {
  createProcess,
  getProcessById,
  listProcesses,
  listSkills,
  updateProcess,
} from '../controllers/processController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { processSchema } from '../validators/organizationValidator.js';

const router = Router();

router.use(authenticate);

router.get('/skills', listSkills);
router.get('/', listProcesses);
router.get('/:id', getProcessById);
router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: processSchema }),
  createProcess
);
router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: processSchema.partial() }),
  updateProcess
);

export default router;
