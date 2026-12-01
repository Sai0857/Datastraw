import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { ROLE_PERMISSIONS, signAuthToken } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { sendEmailSafely } from '../services/notificationService.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        employee: {
          include: {
            pod: { select: { id: true, code: true, name: true } },
            leadingPod: { select: { id: true, code: true, name: true } },
            shiftPreference: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedError(`Account is ${user.status.toLowerCase()}. Please contact support.`);
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = signAuthToken(user);

    await recordAudit({
      req,
      actor: user,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
      afterValue: { email: user.email, role: user.role },
    });

    return sendSuccess(
      res,
      {
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          status: user.status,
          employeeId: user.employee?.id || null,
          employeeCode: user.employee?.employeeCode || null,
          podId: user.employee?.podId || user.employee?.leadingPod?.id || null,
          pod: user.employee?.pod || user.employee?.leadingPod || null,
          permissions: ROLE_PERMISSIONS[user.role] || [],
        },
      },
      'Logged in successfully'
    );
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res, next) {
  try {
    await recordAudit({
      req,
      action: 'USER_LOGOUT',
      entityType: 'User',
      entityId: req.user.id,
    });
    return sendSuccess(res, null, 'Logged out successfully');
  } catch (error) {
    return next(error);
  }
}

export async function getMe(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        employee: {
          include: {
            pod: true,
            leadingPod: true,
            shiftPreference: true,
            skills: { include: { skill: true } },
            qualifiedProcesses: { include: { process: true } },
          },
        },
      },
    });

    if (!user) throw new NotFoundError('User');

    return sendSuccess(res, {
      ...user,
      employeeId: user.employee?.id || null,
      employeeCode: user.employee?.employeeCode || null,
      podId: user.employee?.podId || user.employee?.leadingPod?.id || null,
      permissions: ROLE_PERMISSIONS[user.role] || [],
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateProfile(req, res, next) {
  try {
    const { fullName, phone, shiftPreferenceId } = req.body;
    const before = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { fullName: true, employee: { select: { id: true, phone: true, shiftPreferenceId: true } } },
    });

    const updatedUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: req.user.id },
        data: {
          ...(fullName ? { fullName } : {}),
        },
        select: { id: true, email: true, fullName: true, role: true, status: true },
      });

      if (req.user.employeeId) {
        await tx.employee.update({
          where: { id: req.user.employeeId },
          data: {
            ...(fullName ? { fullName } : {}),
            ...(phone !== undefined ? { phone } : {}),
            ...(shiftPreferenceId !== undefined ? { shiftPreferenceId } : {}),
          },
        });
      }
      return user;
    });

    await recordAudit({
      req,
      action: 'PROFILE_UPDATED',
      entityType: 'User',
      entityId: req.user.id,
      beforeValue: before,
      afterValue: { fullName, phone, shiftPreferenceId },
    });

    return sendSuccess(res, updatedUser, 'Profile updated successfully');
  } catch (error) {
    return next(error);
  }
}

export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) throw new NotFoundError('User');

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new ValidationError('Current password is incorrect');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    await recordAudit({
      req,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
    });

    return sendSuccess(res, null, 'Password updated successfully');
  } catch (error) {
    return next(error);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    const user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetToken: tokenHash,
          passwordResetExpiresAt: expiresAt,
        },
      });

      await sendEmailSafely({
        to: user.email,
        subject: 'DataStraw Workforce — Password Reset Request',
        text: `Use this reset token within 60 minutes: ${rawToken}`,
      });

      await recordAudit({
        req,
        actor: user,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'User',
        entityId: user.id,
      });

      return sendSuccess(
        res,
        env.isProduction ? { dispatched: true } : { dispatched: true, devResetToken: rawToken },
        'If an account exists for that email, a password reset link/token has been issued.'
      );
    }

    return sendSuccess(
      res,
      { dispatched: true },
      'If an account exists for that email, a password reset link/token has been issued.'
    );
  } catch (error) {
    return next(error);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const { token, newPassword } = req.body;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const user = await prisma.user.findFirst({
      where: {
        passwordResetToken: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
      },
    });

    if (!user) {
      throw new ValidationError('Invalid or expired password reset token');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordResetToken: null,
        passwordResetExpiresAt: null,
      },
    });

    await recordAudit({
      req,
      actor: user,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: user.id,
    });

    return sendSuccess(res, null, 'Password has been reset successfully');
  } catch (error) {
    return next(error);
  }
}

export async function listUsers(req, res, next) {
  try {
    const { role, status, search } = req.query;
    const where = {
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: String(search), mode: 'insensitive' } },
              { email: { contains: String(search), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            employeeCode: true,
            pod: { select: { id: true, name: true, code: true } },
          },
        },
      },
      orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
    });

    return sendSuccess(res, users);
  } catch (error) {
    return next(error);
  }
}

export async function updateUserAccess(req, res, next) {
  try {
    const { id } = req.params;
    const { role, status } = req.body;

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('User');

    if (existing.id === req.user.id && status && status !== 'ACTIVE') {
      throw new ValidationError('You cannot deactivate or suspend your own active admin session');
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(role ? { role } : {}),
        ...(status ? { status } : {}),
      },
      select: { id: true, email: true, fullName: true, role: true, status: true },
    });

    await recordAudit({
      req,
      action: 'USER_ACCESS_UPDATED',
      entityType: 'User',
      entityId: id,
      beforeValue: { role: existing.role, status: existing.status },
      afterValue: { role: updated.role, status: updated.status },
    });

    return sendSuccess(res, updated, 'User access updated');
  } catch (error) {
    return next(error);
  }
}
