import { z } from 'zod';

export const generateRosterSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2024).max(2035),
  podId: z.string().optional().nullable(),
  title: z.string().trim().min(3).max(150).optional().nullable(),
});

export const editRosterCellSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().min(8),
  status: z.enum([
    'WORKING',
    'WEEKLY_OFF',
    'PUBLIC_HOLIDAY',
    'PLANNED_LEAVE',
    'APPROVED_LEAVE',
    'COMP_OFF',
    'UNAVAILABLE',
  ]),
  brandId: z.string().optional().nullable(),
  processId: z.string().optional().nullable(),
  shiftId: z.string().optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
  confirmRevision: z.boolean().default(false),
  replaceExistingDay: z.boolean().default(true),
});

export const backupRecommendationQuerySchema = z.object({
  brandId: z.string().min(1),
  processId: z.string().min(1),
  date: z.string().min(8),
  excludeEmployeeId: z.string().optional().nullable(),
  limit: z.number().int().min(1).max(20).default(6),
});

export const unavailabilityImpactSchema = z.object({
  employeeId: z.string().min(1),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
});

export const applyDynamicReassignmentSchema = z.object({
  employeeId: z.string().min(1),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  reason: z.string().max(400).default('Employee unavailable'),
  markAvailabilityType: z.enum(['UNAVAILABLE', 'EMERGENCY_ABSENCE', 'APPROVED_LEAVE']).default('UNAVAILABLE'),
  confirmRevision: z.boolean().default(false),
  replacements: z
    .array(
      z.object({
        rosterAssignmentId: z.string().optional(),
        date: z.string().min(8),
        brandId: z.string().min(1),
        processId: z.string().min(1),
        shiftId: z.string().optional().nullable(),
        backupEmployeeId: z.string().min(1),
      })
    )
    .default([]),
});

export const partialRegenerateSchema = z.object({
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  brandId: z.string().optional().nullable(),
  confirmRevision: z.boolean().default(false),
});

export const rollbackVersionSchema = z.object({
  versionNumber: z.number().int().min(1),
  reason: z.string().max(400).optional(),
});

export const resolveConflictSchema = z.object({
  action: z.enum([
    'ASSIGN_BACKUP',
    'REASSIGN_EMPLOYEE',
    'CHANGE_WEEKLY_OFF',
    'REQUEST_MANAGER_REVIEW',
    'IGNORE',
  ]),
  backupEmployeeId: z.string().optional().nullable(),
  targetBrandId: z.string().optional().nullable(),
  targetProcessId: z.string().optional().nullable(),
  targetShiftId: z.string().optional().nullable(),
  newOffDate: z.string().optional().nullable(),
  reason: z.string().max(500).optional().nullable(),
});

export const approvalActionSchema = z.object({
  action: z.enum(['SUBMIT', 'POD_APPROVE', 'RECOMMEND_CHANGES', 'APPROVE', 'REJECT', 'PUBLISH']),
  comments: z.string().max(600).optional().nullable(),
});
