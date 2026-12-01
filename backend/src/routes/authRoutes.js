import { Router } from 'express';
import {
  changePassword,
  forgotPassword,
  getMe,
  listUsers,
  login,
  logout,
  resetPassword,
  updateProfile,
  updateUserAccess,
} from '../controllers/authController.js';
import { authenticate, authorize, ROLES } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  updateProfileSchema,
  updateUserAccessSchema,
} from '../validators/authValidator.js';

const router = Router();

router.post('/login', authLimiter, validate({ body: loginSchema }), login);
router.post('/forgot-password', authLimiter, validate({ body: forgotPasswordSchema }), forgotPassword);
router.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), resetPassword);

router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getMe);
router.put('/profile', authenticate, validate({ body: updateProfileSchema }), updateProfile);
router.put('/change-password', authenticate, validate({ body: changePasswordSchema }), changePassword);

router.get('/users', authenticate, authorize(ROLES.SUPER_ADMIN), listUsers);
router.patch(
  '/users/:id',
  authenticate,
  authorize(ROLES.SUPER_ADMIN),
  validate({ body: updateUserAccessSchema }),
  updateUserAccess
);

export default router;
