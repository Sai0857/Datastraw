import { Router } from 'express';
import { createHoliday, deleteHoliday, listHolidays, updateHoliday } from '../controllers/calendarController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { holidaySchema } from '../validators/calendarValidator.js';

const router = Router();

router.use(authenticate);
router.get('/', listHolidays);
router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: holidaySchema }),
  createHoliday
);
router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: holidaySchema.partial() }),
  updateHoliday
);
router.delete('/:id', authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER), deleteHoliday);

export default router;
