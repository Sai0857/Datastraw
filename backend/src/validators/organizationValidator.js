import { z } from 'zod';

const calendarRuleEnum = z.enum([
  'OPERATE_365',
  'DAILY_EXCEPT_HOLIDAYS',
  'SUNDAYS_AND_HOLIDAYS_OFF',
  'CUSTOM_DAYS',
  'PROCESS_SPECIFIC',
  'SPECIAL_OVERRIDE',
]);

export const podSchema = z.object({
  code: z.string().trim().min(2).max(24).optional(),
  name: z.string().trim().min(2).max(100),
  description: z.string().max(500).optional().nullable(),
  status: z.enum(['ACTIVE', 'PAUSED', 'ONBOARDING', 'INACTIVE']).default('ACTIVE'),
  podLeadId: z.string().optional().nullable(),
});

export const processSchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional().nullable(),
  operationalRules: z.string().max(1000).optional().nullable(),
  defaultCalendarType: calendarRuleEnum.default('DAILY_EXCEPT_HOLIDAYS'),
  defaultMinStaffing: z.number().int().min(1).max(50).default(1),
  operatingDays: z.array(z.number().int().min(0).max(6)).min(1).default([1, 2, 3, 4, 5, 6]),
  defaultShiftId: z.string().optional().nullable(),
  requiredSkillIds: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});

export const shiftSchema = z.object({
  code: z.string().trim().min(2).max(30).toUpperCase(),
  name: z.string().trim().min(2).max(100),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format must be HH:mm'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format must be HH:mm'),
  durationHours: z.number().min(1).max(16).default(8),
  isOvernight: z.boolean().default(false),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#2563EB'),
  isActive: z.boolean().default(true),
});

export const brandProcessConfigSchema = z.object({
  processId: z.string().min(1),
  calendarRuleType: calendarRuleEnum.default('PROCESS_SPECIFIC'),
  operatingDays: z.array(z.number().int().min(0).max(6)).min(1).default([1, 2, 3, 4, 5, 6]),
  minStaffing: z.number().int().min(1).max(50).default(1),
  shiftId: z.string().optional().nullable(),
  respectPublicHolidays: z.boolean().default(true),
  isActive: z.boolean().default(true),
  notes: z.string().max(300).optional().nullable(),
});

export const brandSchema = z.object({
  brandCode: z.string().trim().min(3).max(20).optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(600).optional().nullable(),
  clientContactName: z.string().max(120).optional().nullable(),
  clientContactEmail: z.string().email().optional().nullable().or(z.literal('')),
  clientContactPhone: z.string().max(40).optional().nullable(),
  operationalStatus: z.enum(['ACTIVE', 'PAUSED', 'ONBOARDING', 'INACTIVE']).default('ACTIVE'),
  podId: z.string().optional().nullable(),
  calendarRuleType: calendarRuleEnum.default('OPERATE_365'),
  operatingDays: z.array(z.number().int().min(0).max(6)).min(1).default([0, 1, 2, 3, 4, 5, 6]),
  priority: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).default('MEDIUM'),
  minStaffingTotal: z.number().int().min(1).max(50).default(1),
  isSingleResource: z.boolean().default(true),
  rulesSummary: z.string().max(600).optional().nullable(),
  processes: z.array(brandProcessConfigSchema).optional(),
});

export const assignmentSchema = z.object({
  employeeId: z.string().min(1, 'Employee is required'),
  brandId: z.string().min(1, 'Brand is required'),
  processId: z.string().min(1, 'Process is required'),
  shiftId: z.string().optional().nullable(),
  startDate: z.string().optional(),
  endDate: z.string().optional().nullable(),
  allocationPercent: z.number().int().min(5).max(100).default(100),
  isPrimary: z.boolean().default(true),
  isActive: z.boolean().default(true),
  notes: z.string().max(400).optional().nullable(),
});
