import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  OPERATIONS_MANAGER: 'OPERATIONS_MANAGER',
  POD_LEAD: 'POD_LEAD',
  TEAM_LEADER: 'TEAM_LEADER',
  EMPLOYEE: 'EMPLOYEE',
};

export const ROLE_PERMISSIONS = {
  SUPER_ADMIN: [
    'manage_users',
    'manage_settings',
    'manage_employees',
    'manage_brands',
    'manage_processes',
    'manage_pods',
    'manage_assignments',
    'manage_calendars',
    'generate_roster',
    'edit_roster',
    'approve_roster',
    'publish_roster',
    'review_leaves',
    'resolve_conflicts',
    'view_all_analytics',
    'view_audit_logs',
    'export_reports',
    'use_ai_assistant',
  ],
  OPERATIONS_MANAGER: [
    'manage_employees',
    'manage_brands',
    'manage_processes',
    'manage_pods',
    'manage_assignments',
    'manage_calendars',
    'generate_roster',
    'edit_roster',
    'approve_roster',
    'publish_roster',
    'review_leaves',
    'resolve_conflicts',
    'view_all_analytics',
    'export_reports',
    'use_ai_assistant',
  ],
  POD_LEAD: [
    'view_pod_employees',
    'manage_assignments',
    'review_pod_roster',
    'recommend_roster_changes',
    'review_leaves',
    'resolve_conflicts',
    'view_pod_analytics',
    'export_reports',
    'use_ai_assistant',
  ],
  TEAM_LEADER: [
    'view_pod_employees',
    'review_pod_roster',
    'recommend_roster_changes',
    'view_pod_analytics',
    'export_reports',
    'use_ai_assistant',
  ],
  EMPLOYEE: [
    'view_personal_roster',
    'submit_availability',
    'request_leave',
    'view_weekly_offs',
    'submit_preferences',
    'use_ai_assistant',
  ],
};

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.jwtSecret);

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        employee: {
          include: {
            pod: { select: { id: true, code: true, name: true } },
            leadingPod: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedError('User account no longer exists');
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenError(`Account is ${user.status.toLowerCase()}. Contact an administrator.`);
    }

    req.user = {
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
    };

    return next();
  } catch (error) {
    return next(error);
  }
}

export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Role ${req.user.role} is not authorized. Required: ${allowedRoles.join(', ')}`
        )
      );
    }
    return next();
  };
}
