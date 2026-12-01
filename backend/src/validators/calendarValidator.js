import { z } from 'zod';

export const holidaySchema = z.object({
  name: z.string().trim().min(2).max(120),
  date: z.string().min(8),
  holidayType: z.enum(['PUBLIC', 'REGIONAL', 'CLIENT_SPECIFIC', 'COMPANY']).default('PUBLIC'),
  region: z.string().max(80).optional().nullable(),
  brandId: z.string().optional().nullable(),
  isMandatoryOff: z.boolean().default(false),
  overrideWorking: z.boolean().default(false),
  description: z.string().max(400).optional().nullable(),
});

export const weeklyOffRuleSchema = z.object({
  employeeId: z.string().optional().nullable(),
  podId: z.string().optional().nullable(),
  brandId: z.string().optional().nullable(),
  ruleName: z.string().trim().min(2).max(120),
  patternType: z.enum(['SUNDAY_ONLY', 'SATURDAY_SUNDAY', 'ROTATIONAL', 'FRIDAY_SATURDAY', 'CUSTOM']).default('SUNDAY_ONLY'),
  offDays: z.array(z.number().int().min(0).max(6)).min(1),
  rotationalOffset: z.number().int().min(0).max(6).default(0),
  maxConsecutiveWorkDays: z.number().int().min(1).max(14).default(6),
  minWeeklyOffsPerMonth: z.number().int().min(1).max(12).default(4),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const coverageRuleSchema = z.object({
  brandId: z.string().min(1),
  processId: z.string().optional().nullable(),
  ruleName: z.string().trim().min(2).max(120),
  ruleType: z
    .enum(['OPERATE_365', 'DAILY_EXCEPT_HOLIDAYS', 'SUNDAYS_AND_HOLIDAYS_OFF', 'CUSTOM_DAYS', 'PROCESS_SPECIFIC', 'SPECIAL_OVERRIDE'])
    .default('SPECIAL_OVERRIDE'),
  effectiveDate: z.string().optional().nullable(),
  dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
  minStaffing: z.number().int().min(0).max(50).default(1),
  maxStaffing: z.number().int().min(1).max(100).optional().nullable(),
  isEmergencyWorkingDay: z.boolean().default(false),
  isSpecialOperatingDay: z.boolean().default(false),
  notes: z.string().max(400).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const availabilityEntrySchema = z.object({
  employeeId: z.string().min(1).optional(),
  date: z.string().min(8),
  availabilityType: z.enum([
    'AVAILABLE',
    'UNAVAILABLE',
    'PLANNED_LEAVE',
    'APPROVED_LEAVE',
    'COMP_OFF',
    'WEEKLY_OFF',
    'EMERGENCY_ABSENCE',
    'RESTRICTED',
  ]),
  shiftId: z.string().optional().nullable(),
  reason: z.string().max(400).optional().nullable(),
});

export const bulkAvailabilitySchema = z.object({
  employeeId: z.string().min(1).optional(),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  availabilityType: z.enum([
    'AVAILABLE',
    'UNAVAILABLE',
    'PLANNED_LEAVE',
    'COMP_OFF',
    'WEEKLY_OFF',
    'EMERGENCY_ABSENCE',
    'RESTRICTED',
  ]),
  shiftId: z.string().optional().nullable(),
  reason: z.string().max(400).optional().nullable(),
});

export const preferencesSchema = z.object({
  preferredShiftId: z.string().optional().nullable(),
  preferredOffDays: z.array(z.number().int().min(0).max(6)).min(1),
  avoidedOffDays: z.array(z.number().int().min(0).max(6)).default([]),
  maxShiftsPerWeek: z.number().int().min(1).max(7).default(6),
  maxBrandsSimultaneous: z.number().int().min(1).max(5).default(2),
  notes: z.string().max(400).optional().nullable(),
});

export const leaveRequestSchema = z.object({
  employeeId: z.string().min(1).optional(),
  leaveType: z.enum(['ANNUAL', 'SICK', 'CASUAL', 'COMP_OFF', 'EMERGENCY', 'UNPAID']).default('ANNUAL'),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  reason: z.string().trim().min(3, 'Please provide a reason').max(500),
});

export const leaveDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewerComment: z.string().max(500).optional().nullable(),
  confirmImpactOverride: z.boolean().default(false),
});
