import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Valid email is required').trim().toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().max(30).optional().nullable(),
  shiftPreferenceId: z.string().optional().nullable(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Valid email is required').trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(12, 'Valid reset token is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export const updateUserAccessSchema = z.object({
  role: z.enum(['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD', 'TEAM_LEADER', 'EMPLOYEE']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
});
