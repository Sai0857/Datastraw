import { prisma } from '../config/database.js';
import { doShiftsOverlap } from '../controllers/assignmentController.js';
import { recordAudit } from './auditService.js';
import { evaluateBrandProcessDayOperating, evaluateEmployeeDayCalendar } from './calendarService.js';
import { validateRosterSchedule } from './conflictDetectionService.js';
import { notifyRoles } from './notificationService.js';
import { formatUtcDate, getMonthDates } from '../utils/dateUtils.js';

const PRIORITY_WEIGHT = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export async function generateMonthlyRoster({
  year,
  month,
  podId = null,
  title = null,
  createdById,
  actor = null,
  req = null,
}) {
  const dates = getMonthDates(year, month);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const [brands, allActiveEmployees, allAssignments, holidays, availabilityEntries, approvedLeaves, weeklyOffRules, shifts, pod] =
    await Promise.all([
      prisma.brand.findMany({
        where: { operationalStatus: 'ACTIVE', ...(podId ? { podId } : {}) },
        include: {
          pod: true,
          brandProcesses: {
            where: { isActive: true },
            include: { process: true, shift: true },
          },
          coverageRules: { where: { isActive: true } },
        },
        orderBy: [{ priority: 'asc' }, { brandCode: 'asc' }],
      }),
      prisma.employee.findMany({
        where: {
          employmentStatus: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE'] },
        },
        include: {
          pod: true,
          shiftPreference: true,
          qualifiedProcesses: true,
          skills: true,
          preference: true,
        },
        orderBy: { employeeCode: 'asc' },
      }),
      prisma.employeeAssignment.findMany({
        where: {
          isActive: true,
          startDate: { lte: endDate },
          OR: [{ endDate: null }, { endDate: { gte: startDate } }],
        },
        include: { shift: true },
      }),
      prisma.holiday.findMany({ where: { date: { gte: startDate, lte: endDate } } }),
      prisma.employeeAvailability.findMany({ where: { date: { gte: startDate, lte: endDate } } }),
      prisma.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      }),
      prisma.weeklyOffRule.findMany({ where: { isActive: true } }),
      prisma.shift.findMany(),
      podId ? prisma.pod.findUnique({ where: { id: podId } }) : Promise.resolve(null),
    ]);

  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const rosterEmployees = podId
    ? allActiveEmployees.filter(
        (e) =>
          e.podId === podId ||
          allAssignments.some(
            (a) => a.employeeId === e.id && brands.some((b) => b.id === a.brandId)
          )
      )
    : allActiveEmployees;

  // Step 5: Precompute personal calendars for every employee across the month
  const personalCalendar = new Map(); // `${empId}|${dateKey}` -> evalResult
  for (const emp of allActiveEmployees) {
    for (const date of dates) {
      const dateKey = formatUtcDate(date);
      personalCalendar.set(
        `${emp.id}|${dateKey}`,
        evaluateEmployeeDayCalendar({
          employee: emp,
          date,
          holidays,
          availabilityEntries,
          approvedLeaves,
          weeklyOffRules,
        })
      );
    }
  }

  // Tracking state for deterministic scheduling
  const workedDaysCount = new Map(); // empId -> count of distinct working days
  const workedDateSets = new Map(); // empId -> Set(dateKey)
  const dayAllocations = new Map(); // `${empId}|${dateKey}` -> Array of slot objects
  const generatedSlots = []; // Working slots generated per (brand, process, date)

  for (const emp of allActiveEmployees) {
    workedDaysCount.set(emp.id, 0);
    workedDateSets.set(emp.id, new Set());
  }

  function getConsecutiveWorkDaysBefore(empId, dateIndex) {
    const workedSet = workedDateSets.get(empId);
    let streak = 0;
    for (let i = dateIndex - 1; i >= 0; i -= 1) {
      const key = formatUtcDate(dates[i]);
      if (workedSet.has(key)) streak += 1;
      else break;
    }
    return streak;
  }

  function canEmployeeTakeSlot(emp, date, dateIndex, brand, brandProcess, targetShift, allocationCost, allowSoftConsecutive = false) {
    const dateKey = formatUtcDate(date);
    const cal = personalCalendar.get(`${emp.id}|${dateKey}`);
    if (!cal || !cal.isAvailableForWork) return { ok: false, reason: cal?.reason || 'Unavailable' };

    // Must be qualified for the process
    const isQualified = emp.qualifiedProcesses.some((qp) => qp.processId === brandProcess.processId);
    if (!isQualified) return { ok: false, reason: 'Unqualified for process' };

    // Check personal max consecutive work days
    const rule = weeklyOffRules.find((r) => r.employeeId === emp.id && r.isActive);
    const maxConsecutive = rule?.maxConsecutiveWorkDays || 6;
    const streak = getConsecutiveWorkDaysBefore(emp.id, dateIndex);
    if (streak >= maxConsecutive && (!allowSoftConsecutive || streak >= maxConsecutive + 1)) {
      return { ok: false, reason: 'Exceeds max consecutive working days' };
    }

    const existingToday = dayAllocations.get(`${emp.id}|${dateKey}`) || [];

    // Already assigned to this exact (brand, process) today
    if (existingToday.some((s) => s.brandId === brand.id && s.processId === brandProcess.processId)) {
      return { ok: false, reason: 'Already scheduled for this brand & process' };
    }

    // Check overlapping shifts
    if (targetShift) {
      for (const s of existingToday) {
        if (s.shift && doShiftsOverlap(s.shift, targetShift)) {
          return { ok: false, reason: `Overlaps with ${s.shift.name}` };
        }
      }
    }

    // Check max simultaneous brands
    const maxBrands = emp.preference?.maxBrandsSimultaneous || 2;
    const distinctBrands = new Set(existingToday.map((s) => s.brandId));
    if (distinctBrands.size >= maxBrands && !distinctBrands.has(brand.id)) {
      return { ok: false, reason: 'Max simultaneous brands reached' };
    }

    // Check daily allocation capacity
    const usedAlloc = existingToday.reduce((sum, s) => sum + s.allocationCost, 0);
    if (usedAlloc + allocationCost > 100) {
      return { ok: false, reason: 'Exceeds 100% daily allocation capacity' };
    }

    return { ok: true, cal, streak, existingTodayCount: existingToday.length };
  }

  function scoreCandidate(emp, dateIndex, brand, brandProcess, targetShift, assignment, eligibilityInfo) {
    let score = 0;

    if (assignment?.isPrimary) score += 120;
    else if (assignment) score += 75;
    else if (emp.podId === brand.podId) score += 30;
    else score += 10;

    if (!targetShift || !emp.shiftPreferenceId || emp.shiftPreferenceId === targetShift.id) {
      score += 25;
    }

    const worked = workedDaysCount.get(emp.id) || 0;
    score -= worked * 4;
    score -= eligibilityInfo.streak * 9;
    score -= eligibilityInfo.existingTodayCount * 35;

    if (eligibilityInfo.cal.isRestricted) score -= 20;

    return score;
  }

  function assignEmployeeToSlot(emp, date, brand, brandProcess, targetShift, allocationCost, isBackup, softNotes = null) {
    const dateKey = formatUtcDate(date);
    const empDateKey = `${emp.id}|${dateKey}`;
    if (!dayAllocations.has(empDateKey)) dayAllocations.set(empDateKey, []);

    const slotRecord = {
      date,
      dateKey,
      employeeId: emp.id,
      brandId: brand.id,
      processId: brandProcess.processId,
      shiftId: targetShift?.id || null,
      shift: targetShift || null,
      allocationCost,
      isBackupAssignment: isBackup,
      softConstraintNotes: softNotes,
    };

    dayAllocations.get(empDateKey).push(slotRecord);
    generatedSlots.push(slotRecord);

    const empWorked = workedDateSets.get(emp.id);
    if (!empWorked.has(dateKey)) {
      empWorked.add(dateKey);
      workedDaysCount.set(emp.id, empWorked.size);
    }
  }

  // Step 6 & 7: Iterate date by date, prioritizing constrained/critical brand-processes first
  const candidatePool = podId ? rosterEmployees : allActiveEmployees;

  for (let dateIndex = 0; dateIndex < dates.length; dateIndex += 1) {
    const date = dates[dateIndex];
    const dateKey = formatUtcDate(date);

    // Build all operating demand items for this date
    const demands = [];
    for (const brand of brands) {
      for (const bp of brand.brandProcesses) {
        const evalOp = evaluateBrandProcessDayOperating({
          brand,
          brandProcess: bp,
          process: bp.process,
          date,
          holidays,
          coverageRules: brand.coverageRules,
        });
        if (!evalOp.operates) continue;

        const targetShift = bp.shift || bp.process.defaultShiftId ? shiftMap.get(bp.shiftId || bp.process.defaultShiftId) : null;
        const mappedCount = allAssignments.filter(
          (a) => a.brandId === brand.id && a.processId === bp.processId
        ).length;

        demands.push({
          brand,
          bp,
          minStaffing: evalOp.minStaffing,
          targetShift,
          mappedCount,
          priorityScore:
            (PRIORITY_WEIGHT[brand.priority] || 1) * 100 +
            (brand.isSingleResource ? 50 : 0) -
            mappedCount * 5,
        });
      }
    }

    demands.sort((a, b) => b.priorityScore - a.priorityScore);

    const unmetDemands = [];

    for (const demand of demands) {
      const { brand, bp, minStaffing, targetShift } = demand;
      let filled = 0;

      // Build ordered candidates: assigned first, then same-pod floaters, then cross-pod floaters
      const brandAssignments = allAssignments.filter(
        (a) => a.brandId === brand.id && a.processId === bp.processId
      );

      for (let pass = 0; pass < 2 && filled < minStaffing; pass += 1) {
        const allowSoftConsecutive = pass === 1;
        const scored = [];

        for (const emp of candidatePool) {
          const assignment = brandAssignments.find((a) => a.employeeId === emp.id) || null;
          // In pod-scoped roster generation, prefer pod employees unless explicitly assigned to this brand
          if (podId && !assignment && emp.podId !== podId) continue;

          const allocationCost = assignment ? assignment.allocationPercent : 100;
          const check = canEmployeeTakeSlot(
            emp,
            date,
            dateIndex,
            brand,
            bp,
            targetShift,
            allocationCost,
            allowSoftConsecutive
          );
          if (!check.ok) continue;

          const score = scoreCandidate(emp, dateIndex, brand, bp, targetShift, assignment, check);
          scored.push({
            emp,
            assignment,
            allocationCost,
            score,
            softNote:
              !assignment?.isPrimary && !assignment
                ? 'Cross-trained pod backup allocated to prevent coverage gap'
                : allowSoftConsecutive
                ? 'Extended consecutive shift fallback'
                : targetShift && emp.shiftPreferenceId && emp.shiftPreferenceId !== targetShift.id
                ? 'Assigned outside preferred shift window'
                : null,
          });
        }

        scored.sort((a, b) => b.score - a.score);

        for (const cand of scored) {
          if (filled >= minStaffing) break;
          const isBackup = !cand.assignment || !cand.assignment.isPrimary;
          assignEmployeeToSlot(
            cand.emp,
            date,
            brand,
            bp,
            targetShift,
            cand.allocationCost,
            isBackup,
            cand.softNote
          );
          filled += 1;
        }
      }

      if (filled < minStaffing) {
        unmetDemands.push({ demand, filled, needed: minStaffing - filled });
      }
    }

    // Backtracking Swap Retry Pass for any unmet demands on this date
    for (const unmet of unmetDemands) {
      let remainingNeed = unmet.needed;
      const { brand, bp, targetShift } = unmet.demand;
      const brandAssignments = allAssignments.filter(
        (a) => a.brandId === brand.id && a.processId === bp.processId
      );

      for (const emp of candidatePool) {
        if (remainingNeed <= 0) break;
        const cal = personalCalendar.get(`${emp.id}|${dateKey}`);
        if (!cal || !cal.isAvailableForWork) continue;
        if (!emp.qualifiedProcesses.some((qp) => qp.processId === bp.processId)) continue;

        const existingToday = dayAllocations.get(`${emp.id}|${dateKey}`) || [];
        if (existingToday.length === 0) continue; // Already tried free employees above

        // Check if emp's existing slot today belongs to a demand that has an idle substitute
        const blockerSlot = existingToday[0];
        const blockerBrand = brands.find((b) => b.id === blockerSlot.brandId);
        const blockerBp = blockerBrand?.brandProcesses.find((p) => p.processId === blockerSlot.processId);
        if (!blockerBrand || !blockerBp) continue;

        const blockerAssignment = allAssignments.find(
          (a) => a.employeeId === emp.id && a.brandId === blockerBrand.id && a.processId === blockerBp.processId
        );

        const substitute = candidatePool.find((sub) => {
          if (sub.id === emp.id) return false;
          const subAssign = allAssignments.find(
            (a) => a.employeeId === sub.id && a.brandId === blockerBrand.id && a.processId === blockerBp.processId
          );
          const subCheck = canEmployeeTakeSlot(
            sub,
            date,
            dateIndex,
            blockerBrand,
            blockerBp,
            blockerSlot.shift,
            subAssign ? subAssign.allocationPercent : 100,
            false
          );
          return subCheck.ok;
        });

        if (substitute) {
          // Perform swap: remove blockerSlot for emp, assign substitute to blockerSlot, assign emp to unmet slot
          const idx = generatedSlots.indexOf(blockerSlot);
          if (idx !== -1) generatedSlots.splice(idx, 1);
          dayAllocations.set(
            `${emp.id}|${dateKey}`,
            existingToday.filter((s) => s !== blockerSlot)
          );
          if (dayAllocations.get(`${emp.id}|${dateKey}`).length === 0) {
            workedDateSets.get(emp.id).delete(dateKey);
            workedDaysCount.set(emp.id, workedDateSets.get(emp.id).size);
          }

          const subAssign = allAssignments.find(
            (a) => a.employeeId === substitute.id && a.brandId === blockerBrand.id && a.processId === blockerBp.processId
          );
          assignEmployeeToSlot(
            substitute,
            date,
            blockerBrand,
            blockerBp,
            blockerSlot.shift,
            subAssign ? subAssign.allocationPercent : 100,
            !subAssign?.isPrimary,
            'Reallocated via backtracking solver to resolve coverage bottleneck'
          );

          const targetAssign = brandAssignments.find((a) => a.employeeId === emp.id);
          assignEmployeeToSlot(
            emp,
            date,
            brand,
            bp,
            targetShift,
            targetAssign ? targetAssign.allocationPercent : 100,
            !targetAssign?.isPrimary,
            'Assigned via backtracking swap'
          );
          remainingNeed -= 1;
        }
      }
    }
  }

  // Step 8: Populate explicit daily non-working status rows for every roster employee on days they aren't working
  const rosterAssignmentInputs = [];

  for (const slot of generatedSlots) {
    rosterAssignmentInputs.push({
      date: slot.date,
      employeeId: slot.employeeId,
      brandId: slot.brandId,
      processId: slot.processId,
      shiftId: slot.shiftId,
      status: 'WORKING',
      isManualOverride: false,
      isBackupAssignment: slot.isBackupAssignment,
      softConstraintNotes: slot.softConstraintNotes,
    });
  }

  for (const emp of rosterEmployees) {
    for (const date of dates) {
      const dateKey = formatUtcDate(date);
      const existingToday = dayAllocations.get(`${emp.id}|${dateKey}`) || [];
      if (existingToday.length > 0) continue;

      const cal = personalCalendar.get(`${emp.id}|${dateKey}`);
      let cellStatus = 'WEEKLY_OFF';
      if (cal?.status === 'APPROVED_LEAVE') cellStatus = 'APPROVED_LEAVE';
      else if (cal?.status === 'PLANNED_LEAVE') cellStatus = 'PLANNED_LEAVE';
      else if (cal?.status === 'COMP_OFF') cellStatus = 'COMP_OFF';
      else if (cal?.status === 'PUBLIC_HOLIDAY') cellStatus = 'PUBLIC_HOLIDAY';
      else if (cal?.status === 'UNAVAILABLE' || cal?.status === 'EMERGENCY_ABSENCE') cellStatus = 'UNAVAILABLE';
      else if (cal?.status === 'AVAILABLE' || cal?.status === 'RESTRICTED') {
        // Bench / available standby employee on this day -> check if public holiday or standby off
        const holidayToday = holidays.find((h) => formatUtcDate(h.date) === dateKey);
        cellStatus = holidayToday ? 'PUBLIC_HOLIDAY' : 'WEEKLY_OFF';
      }

      rosterAssignmentInputs.push({
        date,
        employeeId: emp.id,
        brandId: null,
        processId: null,
        shiftId: null,
        status: cellStatus,
        isManualOverride: false,
        isBackupAssignment: false,
        softConstraintNotes: cal?.reason || null,
      });
    }
  }

  // Step 9: Run full Conflict Detection & Validation on the generated assignments
  const validation = await validateRosterSchedule({
    rosterId: null,
    year,
    month,
    podId,
    assignments: rosterAssignmentInputs,
    persist: false,
  });

  const generationScore = Math.max(
    0,
    Math.round(
      (validation.coveragePercent - validation.hardConflictCount * 5 - validation.softViolationCount * 0.5) * 10
    ) / 10
  );

  const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const resolvedTitle =
    title || `${pod ? `${pod.name} — ` : 'Company-Wide '}${monthLabel} Roster`;

  // Step 10: Persist Roster, RosterAssignments, RosterConflicts, RosterVersion v1
  const createdRoster = await prisma.$transaction(async (tx) => {
    const roster = await tx.roster.create({
      data: {
        title: resolvedTitle,
        month,
        year,
        podId: podId || null,
        status: 'DRAFT',
        currentVersionNumber: 1,
        generationScore,
        coveragePercent: validation.coveragePercent,
        conflictCount: validation.conflictCount,
        softViolationCount: validation.softViolationCount,
        hardConstraintPassed: validation.hardConstraintPassed,
        summaryNotes: validation.hardConstraintPassed
          ? `Draft validated with ${validation.coveragePercent}% coverage and zero hard constraint violations.`
          : `Draft generated with ${validation.hardConflictCount} unresolved hard constraint conflict(s) requiring review.`,
        createdById,
      },
    });

    await tx.rosterAssignment.createMany({
      data: rosterAssignmentInputs.map((item) => ({
        rosterId: roster.id,
        versionNumber: 1,
        ...item,
      })),
    });

    if (validation.conflicts.length > 0) {
      await tx.rosterConflict.createMany({
        data: validation.conflicts.map((c) => ({
          conflictCode: c.conflictCode,
          rosterId: roster.id,
          conflictType: c.conflictType,
          severity: c.severity,
          isHardConstraint: c.isHardConstraint,
          date: c.date || null,
          employeeId: c.employeeId || null,
          brandId: c.brandId || null,
          processId: c.processId || null,
          description: c.description,
          suggestedResolution: c.suggestedResolution || null,
          metadata: c.metadata || undefined,
          status: 'OPEN',
        })),
      });
    }

    await tx.rosterVersion.create({
      data: {
        rosterId: roster.id,
        versionNumber: 1,
        label: 'v1 — Deterministic Engine Initial Draft',
        changeSummary: `Generated ${rosterAssignmentInputs.length} roster entries across ${dates.length} days.`,
        snapshotData: rosterAssignmentInputs.map((r) => ({
          date: formatUtcDate(r.date),
          employeeId: r.employeeId,
          brandId: r.brandId,
          processId: r.processId,
          shiftId: r.shiftId,
          status: r.status,
          isBackupAssignment: r.isBackupAssignment,
          isManualOverride: r.isManualOverride,
        })),
        metricsSnapshot: {
          coveragePercent: validation.coveragePercent,
          conflictCount: validation.conflictCount,
          hardConflictCount: validation.hardConflictCount,
          softViolationCount: validation.softViolationCount,
          hardConstraintPassed: validation.hardConstraintPassed,
          generationScore,
        },
        createdById,
      },
    });

    return roster;
  });

  if (actor) {
    await notifyRoles({
      roles: ['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'],
      podId,
      title: `Roster Draft Generated: ${resolvedTitle}`,
      message: validation.hardConstraintPassed
        ? `Coverage ${validation.coveragePercent}% with 0 hard conflicts. Ready for Pod Lead review.`
        : `Coverage ${validation.coveragePercent}% with ${validation.hardConflictCount} hard conflict(s) flagged in Conflict Center.`,
      type: validation.hardConstraintPassed ? 'ROSTER_GENERATED' : 'CONFLICT_ALERT',
      relatedEntityType: 'Roster',
      relatedEntityId: createdRoster.id,
    });

    await recordAudit({
      req,
      actor,
      action: 'ROSTER_GENERATED',
      entityType: 'Roster',
      entityId: createdRoster.id,
      afterValue: {
        title: resolvedTitle,
        coveragePercent: validation.coveragePercent,
        hardConstraintPassed: validation.hardConstraintPassed,
        conflictCount: validation.conflictCount,
      },
    });
  }

  return {
    roster: createdRoster,
    validation,
  };
}

export async function saveRosterVersionSnapshot({
  rosterId,
  label,
  changeSummary,
  createdById,
}) {
  const [roster, assignments] = await Promise.all([
    prisma.roster.findUnique({ where: { id: rosterId } }),
    prisma.rosterAssignment.findMany({ where: { rosterId } }),
  ]);

  if (!roster) return null;
  const nextVersion = roster.currentVersionNumber + 1;

  const version = await prisma.$transaction(async (tx) => {
    await tx.roster.update({
      where: { id: rosterId },
      data: {
        currentVersionNumber: nextVersion,
        ...(roster.status === 'PUBLISHED' || roster.status === 'APPROVED'
          ? { status: 'REVISED' }
          : {}),
      },
    });

    await tx.rosterAssignment.updateMany({
      where: { rosterId },
      data: { versionNumber: nextVersion },
    });

    return tx.rosterVersion.create({
      data: {
        rosterId,
        versionNumber: nextVersion,
        label: label || `v${nextVersion} — Manual/Dynamic Update`,
        changeSummary,
        snapshotData: assignments.map((r) => ({
          date: formatUtcDate(r.date),
          employeeId: r.employeeId,
          brandId: r.brandId,
          processId: r.processId,
          shiftId: r.shiftId,
          status: r.status,
          isBackupAssignment: r.isBackupAssignment,
          isManualOverride: r.isManualOverride,
          notes: r.notes,
        })),
        metricsSnapshot: {
          coveragePercent: roster.coveragePercent,
          conflictCount: roster.conflictCount,
          hardConstraintPassed: roster.hardConstraintPassed,
        },
        createdById,
      },
    });
  });

  return version;
}
