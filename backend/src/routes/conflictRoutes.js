import { Router } from 'express';
import {
  getConflictSuggestions,
  listConflicts,
  resolveConflict,
} from '../controllers/conflictController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { resolveConflictSchema } from '../validators/rosterValidator.js';

const router = Router();

router.use(authenticate);

router.get('/', listConflicts);
router.get('/:id/suggestions', getConflictSuggestions);
router.post(
  '/:id/resolve',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: resolveConflictSchema }),
  resolveConflict
);

export default router;
