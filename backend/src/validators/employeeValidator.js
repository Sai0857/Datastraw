import { z } from 'zod';

const calendarRuleEnum = z.enum([
  'OPERATE_365',
  'DAILY_EXCEPT_HOLIDAYS',
  'SUNDAYS_AND_HOLIDAYS_OFF',
  'CUSTOM_DAYS',
  'PROCESS_SPECIFIC',
  'SPECIAL_OVERRIDE',
]);

const weeklyOffPatternEnum = z.enum([
  'SUNDAY_ONLY',
  'SATURDAY_SUNDAY',
  'ROTATIONAL',
  'FRIDAY_SATURDAY',
  'CUSTOM',
]);

export const createEmployeeSchema = z.object({
  employeeCode: z.string().trim().min(3).max(20).optional(),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().email('Valid email is required').trim().toLowerCase(),
  phone: z.string().max(30).optional().nullable(),
  profileImage: z.string().max(500).optional().nullable(),
  department: z.string().min(2).max(80).default('Client Operations'),
  designation: z.string().min(2).max(100).default('Operations Specialist'),
  podId: z.string().optional().nullable(),
  podLeadId: z.string().optional().nullable(),
  joiningDate: z.string().optional(),
  employmentStatus: z.enum(['ACTIVE', 'ON_LEAVE', 'PROBATION', 'INACTIVE', 'TERMINATED']).default('ACTIVE'),
  workingHoursPerDay: z.number().min(1).max(16).default(8),
  maxWeeklyHours: z.number().min(8).max(72).default(48),
  shiftPreferenceId: z.string().optional().nullable(),
  weeklyOffPattern: weeklyOffPatternEnum.default('SUNDAY_ONLY'),
  availabilityStatus: z.enum(['AVAILABLE', 'UNAVAILABLE', 'ON_LEAVE', 'RESTRICTED']).default('AVAILABLE'),
  calendarRuleType: calendarRuleEnum.default('SUNDAYS_AND_HOLIDAYS_OFF'),
  operatingDays: z.array(z.number().int().min(0).max(6)).min(1).default([1, 2, 3, 4, 5, 6]),
  preferredOffDays: z.array(z.number().int().min(0).max(6)).default([0]),
  skillIds: z.array(z.string()).default([]),
  qualifiedProcessIds: z.array(z.string()).default([]),
  createUserAccount: z.boolean().default(true),
  userRole: z.enum(['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD', 'TEAM_LEADER', 'EMPLOYEE']).default('EMPLOYEE'),
  initialPassword: z.string().min(8).default('Employee@123'),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().omit({
  createUserAccount: true,
  initialPassword: true,
});
