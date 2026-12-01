import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { recommendBackupsForSlot } from '../services/backupRecommendationService.js';
import { validateRosterSchedule } from '../services/conflictDetectionService.js';
import { notifyRoles } from '../services/notificationService.js';
import { saveRosterVersionSnapshot } from '../services/schedulingEngine.js';
import { parseUtcDateString } from '../utils/dateUtils.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function listConflicts(req, res, next) {
  try {
    const { rosterId, severity, status, conflictType, brandId, employeeId, isHardConstraint } = req.query;

    const conflicts = await prisma.rosterConflict.findMany({
      where: {
        ...(rosterId ? { rosterId: String(rosterId) } : {}),
        ...(severity ? { severity: String(severity) } : {}),
        ...(status ? { status: String(status) } : {}),
        ...(conflictType ? { conflictType: String(conflictType) } : {}),
        ...(brandId ? { brandId: String(brandId) } : {}),
        ...(employeeId ? { employeeId: String(employeeId) } : {}),
        ...(isHardConstraint !== undefined ? { isHardConstraint: isHardConstraint === 'true' } : {}),
      },
      include: {
        roster: { select: { id: true, title: true, month: true, year: true, status: true } },
        employee: { select: { id: true, employeeCode: true, fullName: true } },
        brand: { select: { id: true, brandCode: true, name: true } },
        process: { select: { id: true, code: true, name: true } },
        resolvedBy: { select: { id: true, fullName: true } },
      },
      orderBy: [{ status: 'asc' }, { severity: 'asc' }, { createdAt: 'desc' }],
    });

    return sendSuccess(res, conflicts);
  } catch (error) {
    return next(error);
  }
}

export async function getConflictSuggestions(req, res, next) {
  try {
    const { id } = req.params;
    const conflict = await prisma.rosterConflict.findUnique({ where: { id } });
    if (!conflict) throw new NotFoundError('RosterConflict');

    if (!conflict.brandId || !conflict.processId || !conflict.date) {
      return sendSuccess(res, { recommendations: [], message: 'No slot-specific backup needed for this conflict type.' });
    }

    const suggestions = await recommendBackupsForSlot({
      rosterId: conflict.rosterId,
      brandId: conflict.brandId,
      processId: conflict.processId,
      date: conflict.date,
      excludeEmployeeId: conflict.employeeId,
      limit: 8,
    });

    return sendSuccess(res, suggestions);
  } catch (error) {
    return next(error);
  }
}

export async function resolveConflict(req, res, next) {
  try {
    const { id } = req.params;
    const { action, backupEmployeeId, targetBrandId, targetProcessId, targetShiftId, newOffDate, reason } = req.body;

    const conflict = await prisma.rosterConflict.findUnique({
      where: { id },
      include: { roster: true, employee: true, brand: true, process: true },
    });
    if (!conflict) throw new NotFoundError('RosterConflict');

    if (action === 'IGNORE') {
      if (conflict.isHardConstraint) {
        throw new ValidationError(
          'Mandatory hard constraint conflicts cannot be ignored. Resolve the underlying staffing or scheduling issue.'
        );
      }
      if (!reason || reason.trim().length < 4) {
        throw new ValidationError('A clear operational reason is required to ignore a soft warning');
      }

      const ignored = await prisma.rosterConflict.update({
        where: { id },
        data: {
          status: 'IGNORED',
          resolutionNote: reason,
          resolvedById: req.user.id,
          resolvedAt: new Date(),
        },
      });

      await recordAudit({
        req,
        action: 'CONFLICT_IGNORED',
        entityType: 'RosterConflict',
        entityId: id,
        afterValue: { reason },
      });

      return sendSuccess(res, { conflict: ignored }, 'Non-mandatory warning ignored with reason');
    }

    if (action === 'REQUEST_MANAGER_REVIEW') {
      const updated = await prisma.rosterConflict.update({
        where: { id },
        data: {
          status: 'IN_REVIEW',
          resolutionNote: reason || 'Escalated for Operations Manager review',
        },
      });

      await notifyRoles({
        roles: ['SUPER_ADMIN', 'OPERATIONS_MANAGER'],
        title: `Conflict Escalated: ${conflict.conflictCode}`,
        message: `${conflict.description}${reason ? ` Note: ${reason}` : ''}`,
        type: 'CONFLICT_ALERT',
        relatedEntityType: 'RosterConflict',
        relatedEntityId: id,
      });

      return sendSuccess(res, { conflict: updated }, 'Conflict escalated for manager review');
    }

    if (action === 'ASSIGN_BACKUP') {
      if (!backupEmployeeId || !conflict.date) {
        throw new ValidationError('backupEmployeeId and conflict date are required to assign backup');
      }
      const resolvedBrandId = targetBrandId || conflict.brandId;
      const resolvedProcessId = targetProcessId || conflict.processId;
      if (!resolvedBrandId || !resolvedProcessId) {
        throw new ValidationError('Target brand and process are required');
      }

      await prisma.$transaction(async (tx) => {
        // If the conflict involved an unavailable employee scheduled to work on that day, clear their invalid working row
        if (
          conflict.employeeId &&
          ['LEAVE_SCHEDULE_CONFLICT', 'WEEKLY_OFF_VIOLATION', 'PUBLIC_HOLIDAY_VIOLATION', 'UNQUALIFIED_ASSIGNMENT'].includes(
            conflict.conflictType
          )
        ) {
          await tx.rosterAssignment.deleteMany({
            where: {
              rosterId: conflict.rosterId,
              employeeId: conflict.employeeId,
              date: conflict.date,
              status: 'WORKING',
            },
          });
        }

        await tx.rosterAssignment.deleteMany({
          where: {
            rosterId: conflict.rosterId,
            employeeId: backupEmployeeId,
            date: conflict.date,
            status: { not: 'WORKING' },
          },
        });

        await tx.rosterAssignment.create({
          data: {
            rosterId: conflict.rosterId,
            versionNumber: conflict.roster.currentVersionNumber,
            date: conflict.date,
            employeeId: backupEmployeeId,
            brandId: resolvedBrandId,
            processId: resolvedProcessId,
            shiftId: targetShiftId || null,
            status: 'WORKING',
            isManualOverride: true,
            isBackupAssignment: true,
            notes: reason || `Resolved ${conflict.conflictCode}`,
          },
        });

        await tx.rosterConflict.update({
          where: { id },
          data: {
            status: 'RESOLVED',
            resolutionNote: reason || 'Assigned backup specialist',
            resolvedById: req.user.id,
            resolvedAt: new Date(),
          },
        });
      });
    } else if (action === 'REASSIGN_EMPLOYEE') {
      if (!conflict.employeeId || !conflict.date) {
        throw new ValidationError('Employee and date are required for reassignment');
      }
      await prisma.$transaction(async (tx) => {
        await tx.rosterAssignment.deleteMany({
          where: {
            rosterId: conflict.rosterId,
            employeeId: conflict.employeeId,
            date: conflict.date,
            ...(conflict.brandId ? { brandId: conflict.brandId } : {}),
          },
        });

        if (targetBrandId && targetProcessId) {
          await tx.rosterAssignment.create({
            data: {
              rosterId: conflict.rosterId,
              versionNumber: conflict.roster.currentVersionNumber,
              date: conflict.date,
              employeeId: conflict.employeeId,
              brandId: targetBrandId,
              processId: targetProcessId,
              shiftId: targetShiftId || null,
              status: 'WORKING',
              isManualOverride: true,
              notes: reason || `Reassigned from ${conflict.conflictCode}`,
            },
          });
        } else {
          await tx.rosterAssignment.create({
            data: {
              rosterId: conflict.rosterId,
              versionNumber: conflict.roster.currentVersionNumber,
              date: conflict.date,
              employeeId: conflict.employeeId,
              status: 'WEEKLY_OFF',
              isManualOverride: true,
              notes: reason || `Cleared conflicting shift for ${conflict.conflictCode}`,
            },
          });
        }

        await tx.rosterConflict.update({
          where: { id },
          data: {
            status: 'RESOLVED',
            resolutionNote: reason || 'Employee reassigned',
            resolvedById: req.user.id,
            resolvedAt: new Date(),
          },
        });
      });
    } else if (action === 'CHANGE_WEEKLY_OFF') {
      if (!conflict.employeeId || !conflict.date || !newOffDate) {
        throw new ValidationError('employeeId, conflict date, and newOffDate are required');
      }
      const targetNewOffDate = parseUtcDateString(newOffDate);

      await prisma.$transaction(async (tx) => {
        // Mark original off-day as AVAILABLE override so employee can work it
        await tx.employeeAvailability.upsert({
          where: { employeeId_date: { employeeId: conflict.employeeId, date: conflict.date } },
          update: {
            availabilityType: 'AVAILABLE',
            reason: `Weekly off swapped to ${newOffDate}`,
            source: 'MANAGER_OVERRIDE',
            createdById: req.user.id,
          },
          create: {
            employeeId: conflict.employeeId,
            date: conflict.date,
            availabilityType: 'AVAILABLE',
            reason: `Weekly off swapped to ${newOffDate}`,
            source: 'MANAGER_OVERRIDE',
            createdById: req.user.id,
          },
        });

        // Mark newOffDate as WEEKLY_OFF override & clear any working shift on newOffDate
        await tx.employeeAvailability.upsert({
          where: { employeeId_date: { employeeId: conflict.employeeId, date: targetNewOffDate } },
          update: {
            availabilityType: 'WEEKLY_OFF',
            reason: `Swapped weekly off from ${conflict.date.toISOString().slice(0, 10)}`,
            source: 'MANAGER_OVERRIDE',
            createdById: req.user.id,
          },
          create: {
            employeeId: conflict.employeeId,
            date: targetNewOffDate,
            availabilityType: 'WEEKLY_OFF',
            reason: `Swapped weekly off from ${conflict.date.toISOString().slice(0, 10)}`,
            source: 'MANAGER_OVERRIDE',
            createdById: req.user.id,
          },
        });

        await tx.rosterAssignment.deleteMany({
          where: {
            rosterId: conflict.rosterId,
            employeeId: conflict.employeeId,
            date: targetNewOffDate,
          },
        });

        await tx.rosterAssignment.create({
          data: {
            rosterId: conflict.rosterId,
            versionNumber: conflict.roster.currentVersionNumber,
            date: targetNewOffDate,
            employeeId: conflict.employeeId,
            status: 'WEEKLY_OFF',
            isManualOverride: true,
            notes: `Swapped weekly off (${reason || conflict.conflictCode})`,
          },
        });

        await tx.rosterConflict.update({
          where: { id },
          data: {
            status: 'RESOLVED',
            resolutionNote: reason || `Weekly off moved to ${newOffDate}`,
            resolvedById: req.user.id,
            resolvedAt: new Date(),
          },
        });
      });
    }

    // Revalidate entire roster after every conflict resolution
    const validation = await validateRosterSchedule({
      rosterId: conflict.rosterId,
      year: conflict.roster.year,
      month: conflict.roster.month,
      podId: conflict.roster.podId,
      persist: true,
    });

    await saveRosterVersionSnapshot({
      rosterId: conflict.rosterId,
      label: `Resolved ${conflict.conflictCode} (${action})`,
      changeSummary: `${action}: ${reason || conflict.description}`,
      createdById: req.user.id,
    });

    await recordAudit({
      req,
      action: 'CONFLICT_RESOLVED',
      entityType: 'RosterConflict',
      entityId: id,
      afterValue: {
        action,
        conflictCode: conflict.conflictCode,
        remainingHardConflicts: validation.hardConflictCount,
      },
    });

    return sendSuccess(res, { validation }, 'Conflict resolved and roster revalidated');
  } catch (error) {
    return next(error);
  }
}
