import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import {
  createEmployee,
  deactivateEmployee,
  deleteEmployee,
  getEmployeeById,
  getEmployeeWorkload,
  listEmployees,
  updateEmployee,
  uploadEmployeePhoto,
} from '../controllers/employeeController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ValidationError } from '../utils/errors.js';
import { createEmployeeSchema, updateEmployeeSchema } from '../validators/employeeValidator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '..', '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
    cb(null, `emp-${req.params.id}-${Date.now()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new ValidationError('Only PNG, JPEG, and WebP images up to 2MB are allowed'));
    }
  },
});

const router = Router();

router.use(authenticate);

router.get('/', listEmployees);
router.get('/:id', getEmployeeById);
router.get('/:id/workload', getEmployeeWorkload);

router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  validate({ body: createEmployeeSchema }),
  createEmployee
);

router.put(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER, ROLES.POD_LEAD),
  validate({ body: updateEmployeeSchema }),
  updateEmployee
);

router.post('/:id/photo', upload.single('photo'), uploadEmployeePhoto);

router.patch(
  '/:id/deactivate',
  authorize(ROLES.SUPER_ADMIN, ROLES.OPERATIONS_MANAGER),
  deactivateEmployee
);

router.delete('/:id', authorize(ROLES.SUPER_ADMIN), deleteEmployee);

export default router;
