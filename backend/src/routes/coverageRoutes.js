import { Router } from 'express';
import {
  createCoverageRule,
  deleteCoverageRule,
  getMonthlyCoveragePreview,
  listCoverageRules,
  updateCoverageRule,
} from '../controllers/calendarController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { coverageRuleSchema } from '../validators/calendarValidator.js';

const router = Router();

router.use(authenticate);
router.get('/preview', getMonthlyCoveragePreview);
router.get('/', listCoverageRules);
router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: coverageRuleSchema }),
  createCoverageRule
);
router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: coverageRuleSchema.partial() }),
  updateCoverageRule
);
router.delete('/:id', authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER), deleteCoverageRule);

export default router;
