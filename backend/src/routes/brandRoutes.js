import { Router } from 'express';
import { z } from 'zod';
import {
  createBrand,
  deactivateBrand,
  getBrandById,
  listBrands,
  updateBrand,
  updateBrandProcesses,
} from '../controllers/brandController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { brandProcessConfigSchema, brandSchema } from '../validators/organizationValidator.js';

const router = Router();

router.use(authenticate);

router.get('/', listBrands);
router.get('/:id', getBrandById);

router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: brandSchema }),
  createBrand
);

router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: brandSchema.partial() }),
  updateBrand
);

router.put(
  '/:id/processes',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: z.object({ processes: z.array(brandProcessConfigSchema) }) }),
  updateBrandProcesses
);

router.patch(
  '/:id/deactivate',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  deactivateBrand
);

export default router;
