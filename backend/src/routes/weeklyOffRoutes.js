import { Router } from 'express';
import { createWeeklyOffRule, listWeeklyOffRules, updateWeeklyOffRule } from '../controllers/calendarController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { weeklyOffRuleSchema } from '../validators/calendarValidator.js';

const router = Router();

router.use(authenticate);
router.get('/', listWeeklyOffRules);
router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: weeklyOffRuleSchema }),
  createWeeklyOffRule
);
router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: weeklyOffRuleSchema.partial() }),
  updateWeeklyOffRule
);

export default router;
