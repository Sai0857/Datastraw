import { Router } from 'express';
import {
  applyDynamicReassignmentHandler,
  editRosterCellHandler,
  generateRosterHandler,
  getBackupRecommendationsHandler,
  getRosterById,
  getUnavailabilityImpactHandler,
  listAndCompareVersions,
  listRosters,
  partialRegenerateHandler,
  revalidateRosterHandler,
  rollbackVersionHandler,
} from '../controllers/rosterController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  applyDynamicReassignmentSchema,
  backupRecommendationQuerySchema,
  editRosterCellSchema,
  generateRosterSchema,
  partialRegenerateSchema,
  rollbackVersionSchema,
  unavailabilityImpactSchema,
} from '../validators/rosterValidator.js';

const router = Router();

router.use(authenticate);

router.get('/', listRosters);
router.get('/:id', getRosterById);
router.get('/:id/versions', listAndCompareVersions);

router.post(
  '/generate',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: generateRosterSchema }),
  generateRosterHandler
);

router.post(
  '/:id/revalidate',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  revalidateRosterHandler
);

router.put(
  '/:id/cells',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: editRosterCellSchema }),
  editRosterCellHandler
);

router.post(
  '/:id/backup-recommendations',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD, ROLES.TEAM_LEADER),
  validate({ body: backupRecommendationQuerySchema }),
  getBackupRecommendationsHandler
);

router.post(
  '/:id/unavailability-impact',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD, ROLES.TEAM_LEADER),
  validate({ body: unavailabilityImpactSchema }),
  getUnavailabilityImpactHandler
);

router.post(
  '/:id/apply-dynamic-reassignment',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: applyDynamicReassignmentSchema }),
  applyDynamicReassignmentHandler
);

router.post(
  '/:id/partial-regenerate',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: partialRegenerateSchema }),
  partialRegenerateHandler
);

router.post(
  '/:id/rollback',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: rollbackVersionSchema }),
  rollbackVersionHandler
);

export default router;
