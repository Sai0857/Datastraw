import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import {
  analyzeEmployeeUnavailabilityImpact,
  recommendBackupsForSlot,
} from '../services/backupRecommendationService.js';
import { evaluateBrandProcessDayOperating, evaluateEmployeeDayCalendar } from '../services/calendarService.js';
import { validateRosterSchedule } from '../services/conflictDetectionService.js';
import { notifyRoles } from '../services/notificationService.js';
import { generateMonthlyRoster, saveRosterVersionSnapshot } from '../services/schedulingEngine.js';
import { enumerateDateRange, formatUtcDate, getMonthDates, parseUtcDateString } from '../utils/dateUtils.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function listRosters(req, res, next) {
  try {
    const { year, month, podId, status } = req.query;
    const rosters = await prisma.roster.findMany({
      where: {
        ...(year ? { year: Number(year) } : {}),
        ...(month ? { month: Number(month) } : {}),
        ...(podId ? { podId: String(podId) } : {}),
        ...(status ? { status: String(status) } : {}),
      },
      include: {
        pod: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, fullName: true, role: true } },
        _count: {
          select: {
            assignments: true,
            conflicts: { where: { status: { in: ['OPEN', 'IN_REVIEW'] } } },
            versions: true,
          },
        },
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { createdAt: 'desc' }],
    });

    return sendSuccess(res, rosters);
  } catch (error) {
    return next(error);
  }
}

export async function getRosterById(req, res, next) {
  try {
    const { id } = req.params;
    const { podId, brandId, processId, employeeId } = req.query;

    const roster = await prisma.roster.findUnique({
      where: { id },
      include: {
        pod: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, fullName: true, email: true, role: true } },
        versions: {
          orderBy: { versionNumber: 'desc' },
          select: {
            id: true,
            versionNumber: true,
            label: true,
            changeSummary: true,
            metricsSnapshot: true,
            createdAt: true,
            createdBy: { select: { id: true, fullName: true } },
          },
        },
        approvals: {
          orderBy: { createdAt: 'desc' },
          include: { actor: { select: { id: true, fullName: true, role: true } } },
        },
        conflicts: {
          include: {
            employee: { select: { id: true, employeeCode: true, fullName: true } },
            brand: { select: { id: true, brandCode: true, name: true } },
            process: { select: { id: true, code: true, name: true } },
          },
          orderBy: [{ status: 'asc' }, { severity: 'asc' }, { date: 'asc' }],
        },
      },
    });

    if (!roster) throw new NotFoundError('Roster');

    const effectiveEmployeeId =
      req.user.role === 'EMPLOYEE' && roster.status !== 'PUBLISHED'
        ? req.user.employeeId
        : employeeId
        ? String(employeeId)
        : undefined;

    const assignments = await prisma.rosterAssignment.findMany({
      where: {
        rosterId: id,
        ...(effectiveEmployeeId ? { employeeId: effectiveEmployeeId } : {}),
        ...(brandId ? { brandId: String(brandId) } : {}),
        ...(processId ? { processId: String(processId) } : {}),
        ...(podId ? { employee: { podId: String(podId) } } : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            designation: true,
            podId: true,
            pod: { select: { id: true, code: true, name: true } },
          },
        },
        brand: { select: { id: true, brandCode: true, name: true, priority: true } },
        process: { select: { id: true, code: true, name: true } },
        shift: { select: { id: true, code: true, name: true, startTime: true, endTime: true, colorHex: true } },
      },
      orderBy: [{ employee: { employeeCode: 'asc' } }, { date: 'asc' }],
    });

    const dates = getMonthDates(roster.year, roster.month).map((d) => formatUtcDate(d));
    const holidays = await prisma.holiday.findMany({
      where: {
        date: {
          gte: parseUtcDateString(dates[0]),
          lte: parseUtcDateString(dates[dates.length - 1]),
        },
      },
    });

    return sendSuccess(res, {
      ...roster,
      dates,
      holidays,
      assignments,
    });
  } catch (error) {
    return next(error);
  }
}

export async function generateRosterHandler(req, res, next) {
  try {
    const { month, year, podId, title } = req.body;
    const result = await generateMonthlyRoster({
      month,
      year,
      podId: podId || null,
      title: title || null,
      createdById: req.user.id,
      actor: req.user,
      req,
    });

    return sendSuccess(res, result, 'Monthly roster generated and validated', 201);
  } catch (error) {
    return next(error);
  }
}

export async function revalidateRosterHandler(req, res, next) {
  try {
    const { id } = req.params;
    const roster = await prisma.roster.findUnique({ where: { id } });
    if (!roster) throw new NotFoundError('Roster');

    const validation = await validateRosterSchedule({
      rosterId: id,
      year: roster.year,
      month: roster.month,
      podId: roster.podId,
      persist: true,
    });

    return sendSuccess(res, validation, 'Roster schedule revalidated');
  } catch (error) {
    return next(error);
  }
}

export async function editRosterCellHandler(req, res, next) {
  try {
    const { id } = req.params;
    const {
      employeeId,
      date,
      status,
      brandId,
      processId,
      shiftId,
      notes,
      confirmRevision,
      replaceExistingDay,
    } = req.body;

    const roster = await prisma.roster.findUnique({ where: { id } });
    if (!roster) throw new NotFoundError('Roster');

    if (roster.status === 'PUBLISHED') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER'].includes(req.user.role)) {
        throw new ForbiddenError('Only Operations Manager or Super Admin may initiate revisions to a published roster');
      }
      if (!confirmRevision) {
        return res.status(409).json({
          success: false,
          message:
            'This roster is PUBLISHED. Modifying it requires an authorized change workflow that creates a REVISED version and requires re-approval.',
          error: { code: 'PUBLISHED_ROSTER_REVISION_REQUIRED' },
        });
      }
    }

    if (status === 'WORKING' && (!brandId || !processId)) {
      throw new ValidationError('Working assignment requires both brandId and processId');
    }

    const parsedDate = parseUtcDateString(date);
    const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundError('Employee');

    const beforeRows = await prisma.rosterAssignment.findMany({
      where: { rosterId: id, employeeId, date: parsedDate },
    });

    await prisma.$transaction(async (tx) => {
      if (replaceExistingDay || status !== 'WORKING') {
        await tx.rosterAssignment.deleteMany({
          where: { rosterId: id, employeeId, date: parsedDate },
        });
      }

      await tx.rosterAssignment.create({
        data: {
          rosterId: id,
          versionNumber: roster.currentVersionNumber,
          date: parsedDate,
          employeeId,
          brandId: status === 'WORKING' ? brandId : null,
          processId: status === 'WORKING' ? processId : null,
          shiftId: status === 'WORKING' ? shiftId || employee.shiftPreferenceId || null : null,
          status,
          isManualOverride: true,
          notes: notes || 'Manual schedule adjustment',
        },
      });
    });

    const validation = await validateRosterSchedule({
      rosterId: id,
      year: roster.year,
      month: roster.month,
      podId: roster.podId,
      persist: true,
    });

    const version = await saveRosterVersionSnapshot({
      rosterId: id,
      label: `Manual edit for ${employee.employeeCode} on ${date}`,
      changeSummary: `Updated ${employee.employeeCode} (${date}) to ${status}. Coverage: ${validation.coveragePercent}%, Conflicts: ${validation.conflictCount}.`,
      createdById: req.user.id,
    });

    if (roster.status === 'PUBLISHED') {
      await prisma.rosterApproval.create({
        data: {
          rosterId: id,
          versionNumber: version.versionNumber,
          stage: 'REVISION_REQUESTED',
          action: 'RECOMMEND_CHANGES',
          actorId: req.user.id,
          comments: `Published roster revised via manual edit for ${employee.employeeCode} on ${date}.`,
        },
      });
    }

    await recordAudit({
      req,
      action: 'ROSTER_CELL_EDITED',
      entityType: 'Roster',
      entityId: id,
      beforeValue: beforeRows,
      afterValue: { employeeId, date, status, brandId, processId, shiftId, versionNumber: version?.versionNumber },
    });

    return sendSuccess(
      res,
      { validation, versionNumber: version?.versionNumber },
      'Roster cell updated and schedule revalidated'
    );
  } catch (error) {
    return next(error);
  }
}

export async function getBackupRecommendationsHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { brandId, processId, date, excludeEmployeeId, limit } = req.body;
    const rec = await recommendBackupsForSlot({
      rosterId: id,
      brandId,
      processId,
      date,
      excludeEmployeeId: excludeEmployeeId || null,
      limit,
    });
    return sendSuccess(res, rec);
  } catch (error) {
    return next(error);
  }
}

export async function getUnavailabilityImpactHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { employeeId, startDate, endDate } = req.body;
    const impact = await analyzeEmployeeUnavailabilityImpact({
      rosterId: id,
      employeeId,
      startDate,
      endDate,
    });
    if (!impact) throw new NotFoundError('Employee');
    return sendSuccess(res, impact);
  } catch (error) {
    return next(error);
  }
}

export async function applyDynamicReassignmentHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { employeeId, startDate, endDate, reason, markAvailabilityType, confirmRevision, replacements } = req.body;

    const roster = await prisma.roster.findUnique({ where: { id } });
    if (!roster) throw new NotFoundError('Roster');

    if (roster.status === 'PUBLISHED' && !confirmRevision) {
      return res.status(409).json({
        success: false,
        message: 'Applying dynamic changes to a PUBLISHED roster creates a REVISED version requiring re-approval.',
        error: { code: 'PUBLISHED_ROSTER_REVISION_REQUIRED' },
      });
    }

    const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) throw new NotFoundError('Employee');

    const start = parseUtcDateString(startDate);
    const end = parseUtcDateString(endDate);
    const dates = enumerateDateRange(start, end);

    await prisma.$transaction(async (tx) => {
      // 1. Update employee availability for the affected dates
      for (const d of dates) {
        await tx.employeeAvailability.upsert({
          where: { employeeId_date: { employeeId, date: d } },
          update: {
            availabilityType: markAvailabilityType,
            reason,
            source: 'MANAGER_OVERRIDE',
            createdById: req.user.id,
          },
          create: {
            employeeId,
            date: d,
            availabilityType: markAvailabilityType,
            reason,
            source: 'MANAGER_OVERRIDE',
            createdById: req.user.id,
          },
        });
      }

      // 2. Replace affected working rows for the unavailable employee
      await tx.rosterAssignment.deleteMany({
        where: {
          rosterId: id,
          employeeId,
          date: { gte: start, lte: end },
          status: 'WORKING',
        },
      });

      for (const d of dates) {
        await tx.rosterAssignment.create({
          data: {
            rosterId: id,
            versionNumber: roster.currentVersionNumber,
            date: d,
            employeeId,
            status: markAvailabilityType === 'APPROVED_LEAVE' ? 'APPROVED_LEAVE' : 'UNAVAILABLE',
            isManualOverride: true,
            notes: reason,
          },
        });
      }

      // 3. Apply backup replacements selected by the manager
      for (const rep of replacements) {
        const repDate = parseUtcDateString(rep.date);
        // Remove non-working standby cell for the backup employee on that date if any
        await tx.rosterAssignment.deleteMany({
          where: {
            rosterId: id,
            employeeId: rep.backupEmployeeId,
            date: repDate,
            status: { not: 'WORKING' },
          },
        });

        await tx.rosterAssignment.create({
          data: {
            rosterId: id,
            versionNumber: roster.currentVersionNumber,
            date: repDate,
            employeeId: rep.backupEmployeeId,
            brandId: rep.brandId,
            processId: rep.processId,
            shiftId: rep.shiftId || null,
            status: 'WORKING',
            isManualOverride: true,
            isBackupAssignment: true,
            notes: `Backup coverage replacing ${employee.employeeCode}: ${reason}`,
          },
        });
      }
    });

    const validation = await validateRosterSchedule({
      rosterId: id,
      year: roster.year,
      month: roster.month,
      podId: roster.podId,
      persist: true,
    });

    const version = await saveRosterVersionSnapshot({
      rosterId: id,
      label: `Dynamic reassignment (${employee.employeeCode} unavailable)`,
      changeSummary: `Marked ${employee.employeeCode} ${markAvailabilityType} (${startDate}..${endDate}) and applied ${replacements.length} backup reassignment(s).`,
      createdById: req.user.id,
    });

    await notifyRoles({
      roles: ['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'],
      podId: employee.podId,
      title: `Dynamic Roster Change: ${employee.employeeCode}`,
      message: `${employee.fullName} became unavailable (${startDate} to ${endDate}). ${replacements.length} backup slot(s) applied. Remaining hard conflicts: ${validation.hardConflictCount}.`,
      type: 'ROSTER_CHANGED',
      relatedEntityType: 'Roster',
      relatedEntityId: id,
    });

    await recordAudit({
      req,
      action: 'ROSTER_DYNAMIC_REASSIGNMENT',
      entityType: 'Roster',
      entityId: id,
      afterValue: {
        unavailableEmployee: employee.employeeCode,
        startDate,
        endDate,
        replacementsCount: replacements.length,
        versionNumber: version?.versionNumber,
        coveragePercent: validation.coveragePercent,
        hardConflictCount: validation.hardConflictCount,
      },
    });

    return sendSuccess(
      res,
      { version, validation },
      'Dynamic reassignment applied and roster revalidated'
    );
  } catch (error) {
    return next(error);
  }
}

export async function partialRegenerateHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { startDate, endDate, brandId, confirmRevision } = req.body;

    const roster = await prisma.roster.findUnique({ where: { id } });
    if (!roster) throw new NotFoundError('Roster');

    if (roster.status === 'PUBLISHED' && !confirmRevision) {
      return res.status(409).json({
        success: false,
        message: 'Partial regeneration of a PUBLISHED roster requires creating a REVISED version.',
        error: { code: 'PUBLISHED_ROSTER_REVISION_REQUIRED' },
      });
    }

    const start = parseUtcDateString(startDate);
    const end = parseUtcDateString(endDate);
    const dates = enumerateDateRange(start, end);

    const [brands, employees, assignments, holidays, availabilityEntries, approvedLeaves, weeklyOffRules, shifts] =
      await Promise.all([
        prisma.brand.findMany({
          where: {
            operationalStatus: 'ACTIVE',
            ...(brandId ? { id: brandId } : roster.podId ? { podId: roster.podId } : {}),
          },
          include: {
            brandProcesses: { where: { isActive: true }, include: { process: true, shift: true } },
            coverageRules: { where: { isActive: true } },
          },
        }),
        prisma.employee.findMany({
          where: {
            employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
            ...(roster.podId ? { podId: roster.podId } : {}),
          },
          include: { qualifiedProcesses: true, preference: true },
          orderBy: { employeeCode: 'asc' },
        }),
        prisma.employeeAssignment.findMany({ where: { isActive: true } }),
        prisma.holiday.findMany({ where: { date: { gte: start, lte: end } } }),
        prisma.employeeAvailability.findMany({ where: { date: { gte: start, lte: end } } }),
        prisma.leaveRequest.findMany({
          where: { status: 'APPROVED', startDate: { lte: end }, endDate: { gte: start } },
        }),
        prisma.weeklyOffRule.findMany({ where: { isActive: true } }),
        prisma.shift.findMany(),
      ]);

    const shiftMap = new Map(shifts.map((s) => [s.id, s]));

    await prisma.$transaction(async (tx) => {
      await tx.rosterAssignment.deleteMany({
        where: {
          rosterId: id,
          date: { gte: start, lte: end },
          ...(brandId ? { brandId } : {}),
        },
      });

      const existingRemaining = await tx.rosterAssignment.findMany({
        where: { rosterId: id, date: { gte: start, lte: end }, status: 'WORKING' },
      });

      for (const d of dates) {
        const dateKey = formatUtcDate(d);
        const busyToday = new Set(
          existingRemaining.filter((r) => formatUtcDate(r.date) === dateKey).map((r) => r.employeeId)
        );

        for (const brand of brands) {
          for (const bp of brand.brandProcesses) {
            const evalOp = evaluateBrandProcessDayOperating({
              brand,
              brandProcess: bp,
              process: bp.process,
              date: d,
              holidays,
              coverageRules: brand.coverageRules,
            });
            if (!evalOp.operates) continue;

            const alreadyCovered = existingRemaining.filter(
              (r) => r.brandId === brand.id && r.processId === bp.processId && formatUtcDate(r.date) === dateKey
            ).length;

            let needed = Math.max(0, evalOp.minStaffing - alreadyCovered);
            const targetShift = bp.shiftId
              ? shiftMap.get(bp.shiftId)
              : bp.process.defaultShiftId
              ? shiftMap.get(bp.process.defaultShiftId)
              : null;

            const mappedIds = new Set(
              assignments
                .filter((a) => a.brandId === brand.id && a.processId === bp.processId)
                .map((a) => a.employeeId)
            );

            const candidates = employees
              .filter((emp) => {
                if (busyToday.has(emp.id)) return false;
                if (!emp.qualifiedProcesses.some((qp) => qp.processId === bp.processId)) return false;
                const cal = evaluateEmployeeDayCalendar({
                  employee: emp,
                  date: d,
                  holidays,
                  availabilityEntries,
                  approvedLeaves,
                  weeklyOffRules,
                });
                return cal.isAvailableForWork;
              })
              .sort((a, b) => Number(mappedIds.has(b.id)) - Number(mappedIds.has(a.id)));

            for (const cand of candidates) {
              if (needed <= 0) break;
              busyToday.add(cand.id);
              await tx.rosterAssignment.create({
                data: {
                  rosterId: id,
                  versionNumber: roster.currentVersionNumber,
                  date: d,
                  employeeId: cand.id,
                  brandId: brand.id,
                  processId: bp.processId,
                  shiftId: targetShift?.id || cand.shiftPreferenceId || null,
                  status: 'WORKING',
                  isBackupAssignment: !mappedIds.has(cand.id),
                  notes: 'Partially regenerated slot',
                },
              });
              needed -= 1;
            }
          }
        }
      }
    });

    const validation = await validateRosterSchedule({
      rosterId: id,
      year: roster.year,
      month: roster.month,
      podId: roster.podId,
      persist: true,
    });

    const version = await saveRosterVersionSnapshot({
      rosterId: id,
      label: `Partial regeneration (${startDate}..${endDate})`,
      changeSummary: `Regenerated ${startDate} to ${endDate}${brandId ? ' for selected brand' : ''}.`,
      createdById: req.user.id,
    });

    await recordAudit({
      req,
      action: 'ROSTER_PARTIAL_REGENERATED',
      entityType: 'Roster',
      entityId: id,
      afterValue: { startDate, endDate, brandId, versionNumber: version?.versionNumber },
    });

    return sendSuccess(res, { version, validation }, 'Partial roster regeneration completed');
  } catch (error) {
    return next(error);
  }
}

export async function listAndCompareVersions(req, res, next) {
  try {
    const { id } = req.params;
    const { v1, v2 } = req.query;

    const versions = await prisma.rosterVersion.findMany({
      where: { rosterId: id },
      include: { createdBy: { select: { id: true, fullName: true, role: true } } },
      orderBy: { versionNumber: 'desc' },
    });

    let comparison = null;
    if (v1 && v2) {
      const verA = versions.find((v) => v.versionNumber === Number(v1));
      const verB = versions.find((v) => v.versionNumber === Number(v2));
      if (!verA || !verB) throw new NotFoundError('RosterVersion');

      const mapA = new Map(
        (verA.snapshotData || []).map((r) => [`${r.employeeId}|${r.date}|${r.brandId || ''}|${r.processId || ''}`, r])
      );
      const mapB = new Map(
        (verB.snapshotData || []).map((r) => [`${r.employeeId}|${r.date}|${r.brandId || ''}|${r.processId || ''}`, r])
      );

      const added = [];
      const removed = [];

      for (const [k, row] of mapB.entries()) {
        if (!mapA.has(k)) added.push(row);
      }
      for (const [k, row] of mapA.entries()) {
        if (!mapB.has(k)) removed.push(row);
      }

      comparison = {
        fromVersion: verA.versionNumber,
        toVersion: verB.versionNumber,
        fromMetrics: verA.metricsSnapshot,
        toMetrics: verB.metricsSnapshot,
        addedCount: added.length,
        removedCount: removed.length,
        added: added.slice(0, 100),
        removed: removed.slice(0, 100),
      };
    }

    return sendSuccess(res, { versions, comparison });
  } catch (error) {
    return next(error);
  }
}

export async function rollbackVersionHandler(req, res, next) {
  try {
    const { id } = req.params;
    const { versionNumber, reason } = req.body;

    const roster = await prisma.roster.findUnique({ where: { id } });
    if (!roster) throw new NotFoundError('Roster');

    if (roster.status === 'PUBLISHED') {
      throw new ConflictError('Cannot directly overwrite a published roster via rollback. Submit a revision first.');
    }

    const targetVersion = await prisma.rosterVersion.findUnique({
      where: { rosterId_versionNumber: { rosterId: id, versionNumber } },
    });
    if (!targetVersion) throw new NotFoundError('RosterVersion');

    const snapshot = Array.isArray(targetVersion.snapshotData) ? targetVersion.snapshotData : [];

    await prisma.$transaction(async (tx) => {
      await tx.rosterAssignment.deleteMany({ where: { rosterId: id } });
      if (snapshot.length > 0) {
        await tx.rosterAssignment.createMany({
          data: snapshot.map((item) => ({
            rosterId: id,
            versionNumber: roster.currentVersionNumber + 1,
            date: parseUtcDateString(item.date),
            employeeId: item.employeeId,
            brandId: item.brandId || null,
            processId: item.processId || null,
            shiftId: item.shiftId || null,
            status: item.status,
            isBackupAssignment: Boolean(item.isBackupAssignment),
            isManualOverride: Boolean(item.isManualOverride),
            notes: item.notes || null,
          })),
        });
      }
    });

    const validation = await validateRosterSchedule({
      rosterId: id,
      year: roster.year,
      month: roster.month,
      podId: roster.podId,
      persist: true,
    });

    const newVersion = await saveRosterVersionSnapshot({
      rosterId: id,
      label: `Rollback to v${versionNumber}`,
      changeSummary: reason || `Rolled back roster schedule to v${versionNumber}.`,
      createdById: req.user.id,
    });

    await prisma.rosterApproval.create({
      data: {
        rosterId: id,
        versionNumber: newVersion.versionNumber,
        stage: 'REVISION_REQUESTED',
        action: 'ROLLBACK',
        actorId: req.user.id,
        comments: reason || `Rolled back to version ${versionNumber}`,
      },
    });

    await recordAudit({
      req,
      action: 'ROSTER_ROLLED_BACK',
      entityType: 'Roster',
      entityId: id,
      afterValue: { rolledBackTo: versionNumber, newVersion: newVersion.versionNumber },
    });

    return sendSuccess(res, { version: newVersion, validation }, `Rolled back to v${versionNumber}`);
  } catch (error) {
    return next(error);
  }
}
