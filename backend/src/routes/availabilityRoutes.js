import { Router } from 'express';
import {
  bulkUpsertAvailability,
  getMonthlyAvailability,
  updateMyPreferences,
  upsertAvailability,
} from '../controllers/availabilityController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  availabilityEntrySchema,
  bulkAvailabilitySchema,
  preferencesSchema,
} from '../validators/calendarValidator.js';

const router = Router();

router.use(authenticate);
router.get('/', getMonthlyAvailability);
router.put('/entry', validate({ body: availabilityEntrySchema }), upsertAvailability);
router.put('/bulk', validate({ body: bulkAvailabilitySchema }), bulkUpsertAvailability);
router.put('/preferences', validate({ body: preferencesSchema }), updateMyPreferences);
router.put('/preferences/:employeeId', validate({ body: preferencesSchema }), updateMyPreferences);

export default router;
