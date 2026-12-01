import { prisma } from '../config/database.js';
import { doShiftsOverlap } from '../controllers/assignmentController.js';
import { evaluateBrandProcessDayOperating, evaluateEmployeeDayCalendar } from './calendarService.js';
import { formatUtcDate, getMonthDates } from '../utils/dateUtils.js';

export async function validateRosterSchedule({
  rosterId,
  year,
  month,
  podId = null,
  assignments = null, // optional in-memory assignments for dry-run / generation
  persist = true,
}) {
  const dates = getMonthDates(year, month);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const [
    loadedAssignments,
    brands,
    employees,
    holidays,
    availabilityEntries,
    approvedLeaves,
    weeklyOffRules,
    employeeAssignments,
  ] = await Promise.all([
    assignments
      ? Promise.resolve(assignments)
      : prisma.rosterAssignment.findMany({
          where: { rosterId },
          include: {
            employee: true,
            brand: true,
            process: true,
            shift: true,
          },
        }),
    prisma.brand.findMany({
      where: { operationalStatus: 'ACTIVE', ...(podId ? { podId } : {}) },
      include: {
        brandProcesses: { where: { isActive: true }, include: { process: true, shift: true } },
        coverageRules: { where: { isActive: true } },
      },
    }),
    prisma.employee.findMany({
      where: {
        employmentStatus: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE', 'INACTIVE'] },
        ...(podId ? { podId } : {}),
      },
      include: {
        qualifiedProcesses: true,
        skills: true,
        preference: true,
      },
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
    prisma.employeeAssignment.findMany({ where: { isActive: true } }),
  ]);

  const employeeMap = new Map(employees.map((e) => [e.id, e]));
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const allShifts = await prisma.shift.findMany();
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));

  // Include any employees referenced in assignments even if cross-pod
  const missingEmpIds = [
    ...new Set(loadedAssignments.map((a) => a.employeeId).filter((id) => !employeeMap.has(id))),
  ];
  if (missingEmpIds.length > 0) {
    const extraEmps = await prisma.employee.findMany({
      where: { id: { in: missingEmpIds } },
      include: { qualifiedProcesses: true, skills: true, preference: true },
    });
    for (const emp of extraEmps) employeeMap.set(emp.id, emp);
  }

  const detectedConflicts = [];
  let conflictCounter = 1;
  const nextCode = () => `CNF-${String(conflictCounter++).padStart(4, '0')}`;

  // Group working assignments by date, by (employeeId, date), and by (brandId, processId, date)
  const workingRows = loadedAssignments.filter((r) => r.status === 'WORKING');
  const byEmpDate = new Map();
  const byBrandProcessDate = new Map();
  const byBrandDate = new Map();
  const workedDatesByEmp = new Map();
  const offCountByEmp = new Map();

  for (const row of loadedAssignments) {
    const dateKey = formatUtcDate(row.date);
    if (row.status === 'WEEKLY_OFF' || row.status === 'COMP_OFF' || row.status === 'PUBLIC_HOLIDAY') {
      offCountByEmp.set(row.employeeId, (offCountByEmp.get(row.employeeId) || 0) + 1);
    }
    if (row.status !== 'WORKING') continue;

    const empDateKey = `${row.employeeId}|${dateKey}`;
    if (!byEmpDate.has(empDateKey)) byEmpDate.set(empDateKey, []);
    byEmpDate.get(empDateKey).push(row);

    if (row.brandId && row.processId) {
      const bpDateKey = `${row.brandId}|${row.processId}|${dateKey}`;
      if (!byBrandProcessDate.has(bpDateKey)) byBrandProcessDate.set(bpDateKey, []);
      byBrandProcessDate.get(bpDateKey).push(row);
    }

    if (row.brandId) {
      const bDateKey = `${row.brandId}|${dateKey}`;
      if (!byBrandDate.has(bDateKey)) byBrandDate.set(bDateKey, []);
      byBrandDate.get(bDateKey).push(row);
    }

    if (!workedDatesByEmp.has(row.employeeId)) workedDatesByEmp.set(row.employeeId, new Set());
    workedDatesByEmp.get(row.employeeId).add(dateKey);
  }

  // 1. Validate per-brand & per-process coverage across all operating dates
  let totalRequiredSlots = 0;
  let totalCoveredSlots = 0;

  for (const date of dates) {
    const dateKey = formatUtcDate(date);
    for (const brand of brands) {
      let brandRequiredToday = 0;
      const brandWorkingEmployeesToday = new Set();

      for (const bp of brand.brandProcesses) {
        const evalOp = evaluateBrandProcessDayOperating({
          brand,
          brandProcess: bp,
          process: bp.process,
          date,
          holidays,
          coverageRules: brand.coverageRules,
        });

        const assignedRows = byBrandProcessDate.get(`${brand.id}|${bp.processId}|${dateKey}`) || [];

        if (!evalOp.operates) {
          // Check if someone was manually scheduled on a non-operating day
          for (const invalidRow of assignedRows) {
            if (invalidRow.isManualOverride) {
              detectedConflicts.push({
                conflictCode: nextCode(),
                conflictType: evalOp.isHoliday ? 'PUBLIC_HOLIDAY_VIOLATION' : 'INVALID_MANUAL_EDIT',
                severity: 'HIGH',
                isHardConstraint: true,
                date,
                employeeId: invalidRow.employeeId,
                brandId: brand.id,
                processId: bp.processId,
                description: `${brand.name} — ${bp.process.name} is non-operating on ${dateKey} (${evalOp.reason}), but an employee was manually scheduled.`,
                suggestedResolution: `Remove manual assignment or add a Special Operating Day coverage rule for ${dateKey}.`,
              });
            }
          }
          continue;
        }

        const required = evalOp.minStaffing;
        brandRequiredToday += required;
        totalRequiredSlots += required;

        const actualCount = new Set(assignedRows.map((r) => r.employeeId)).size;
        totalCoveredSlots += Math.min(required, actualCount);
        for (const r of assignedRows) brandWorkingEmployeesToday.add(r.employeeId);

        if (actualCount < required) {
          const shortfall = required - actualCount;
          const isSingle = brand.isSingleResource || actualCount === 0;
          detectedConflicts.push({
            conflictCode: nextCode(),
            conflictType: actualCount === 0 && brand.isSingleResource ? 'BRAND_COVERAGE_GAP' : 'PROCESS_COVERAGE_GAP',
            severity: actualCount === 0 ? 'CRITICAL' : 'HIGH',
            isHardConstraint: true,
            date,
            brandId: brand.id,
            processId: bp.processId,
            description: `${brand.name} (${bp.process.code}) requires ${required} specialist(s) on ${dateKey} (${evalOp.reason}) but only ${actualCount} scheduled (shortfall: ${shortfall}).`,
            suggestedResolution: isSingle
              ? `Assign an eligible backup specialist for ${brand.name} — ${bp.process.name} on ${dateKey}.`
              : `Reassign an available ${bp.process.code}-certified agent from pod bench.`,
            metadata: { required, actual: actualCount, shortfall, isSingleResource: brand.isSingleResource },
          });
        }
      }

      // Check brand-level minimum total staffing if brand operates today
      if (brandRequiredToday > 0 && brandWorkingEmployeesToday.size === 0) {
        detectedConflicts.push({
          conflictCode: nextCode(),
          conflictType: 'INSUFFICIENT_STAFFING',
          severity: 'CRITICAL',
          isHardConstraint: true,
          date,
          brandId: brand.id,
          description: `${brand.name} has zero active working specialists on ${dateKey} despite operational demand.`,
          suggestedResolution: `Review employee leave/weekly offs and assign backup coverage for ${brand.name}.`,
        });
      }
    }
  }

  // 2. Validate per-employee daily rows (Double booking, Overlapping shifts, Leave, Weekly-off, Unqualified, Cross-brand, Preferences)
  for (const [empDateKey, rows] of byEmpDate.entries()) {
    const [employeeId, dateKey] = empDateKey.split('|');
    const employee = employeeMap.get(employeeId);
    const date = rows[0].date;
    if (!employee) continue;

    // Check employee personal calendar
    const empCal = evaluateEmployeeDayCalendar({
      employee,
      date,
      holidays,
      availabilityEntries,
      approvedLeaves,
      weeklyOffRules,
    });

    if (empCal.status === 'APPROVED_LEAVE' || empCal.status === 'COMP_OFF' || empCal.status === 'UNAVAILABLE' || empCal.status === 'EMERGENCY_ABSENCE') {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'LEAVE_SCHEDULE_CONFLICT',
        severity: 'CRITICAL',
        isHardConstraint: true,
        date,
        employeeId,
        brandId: rows[0].brandId || null,
        processId: rows[0].processId || null,
        description: `${employee.employeeCode} (${employee.fullName}) is scheduled to work on ${dateKey} despite ${empCal.status}: ${empCal.reason}.`,
        suggestedResolution: `Remove working assignment for ${employee.employeeCode} on ${dateKey} and assign a backup specialist.`,
      });
    } else if (empCal.status === 'WEEKLY_OFF') {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'WEEKLY_OFF_VIOLATION',
        severity: 'HIGH',
        isHardConstraint: true,
        date,
        employeeId,
        brandId: rows[0].brandId || null,
        processId: rows[0].processId || null,
        description: `${employee.employeeCode} (${employee.fullName}) is scheduled to work on their personal weekly-off day (${dateKey}).`,
        suggestedResolution: `Swap ${employee.employeeCode}'s weekly off or assign a rotational backup.`,
      });
    } else if (empCal.status === 'PUBLIC_HOLIDAY' && empCal.isHardUnavailable) {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'PUBLIC_HOLIDAY_VIOLATION',
        severity: 'HIGH',
        isHardConstraint: true,
        date,
        employeeId,
        brandId: rows[0].brandId || null,
        description: `${employee.employeeCode} scheduled on mandatory public holiday ${empCal.holidayName} (${dateKey}).`,
        suggestedResolution: `Assign an OPERATE_365 eligible employee or mark holiday working override.`,
      });
    } else if (empCal.status === 'PLANNED_LEAVE') {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'PREFERENCE_VIOLATION',
        severity: 'MEDIUM',
        isHardConstraint: false,
        date,
        employeeId,
        brandId: rows[0].brandId || null,
        description: `${employee.employeeCode} has pending PLANNED_LEAVE on ${dateKey} while scheduled to work.`,
        suggestedResolution: `Review pending leave request or prepare backup coverage.`,
      });
    }

    // Multiple rows for same employee on same date: check overlapping shifts, duplicate brand+process, allocation %, cross-brand limits
    const uniqueBrandsToday = new Set(rows.map((r) => r.brandId).filter(Boolean));
    const seenBrandProcess = new Set();
    let totalPctToday = 0;

    for (let i = 0; i < rows.length; i += 1) {
      const rA = rows[i];

      if (!rA.brandId || !rA.processId) {
        detectedConflicts.push({
          conflictCode: nextCode(),
          conflictType: 'INVALID_MANUAL_EDIT',
          severity: 'HIGH',
          isHardConstraint: true,
          date,
          employeeId,
          description: `Working assignment for ${employee.employeeCode} on ${dateKey} is missing brand or process target.`,
          suggestedResolution: `Specify a valid Brand and Process or set cell to Weekly Off.`,
        });
      }

      if (rA.brandId && rA.processId) {
        const bpKey = `${rA.brandId}|${rA.processId}`;
        if (seenBrandProcess.has(bpKey)) {
          detectedConflicts.push({
            conflictCode: nextCode(),
            conflictType: 'EMPLOYEE_DOUBLE_BOOKING',
            severity: 'CRITICAL',
            isHardConstraint: true,
            date,
            employeeId,
            brandId: rA.brandId,
            processId: rA.processId,
            description: `${employee.employeeCode} is double-booked on the same brand & process on ${dateKey}.`,
            suggestedResolution: `Remove duplicate roster assignment row.`,
          });
        }
        seenBrandProcess.add(bpKey);

        // Process qualification check
        const isQualified = employee.qualifiedProcesses?.some((qp) => qp.processId === rA.processId);
        if (!isQualified) {
          detectedConflicts.push({
            conflictCode: nextCode(),
            conflictType: 'UNQUALIFIED_ASSIGNMENT',
            severity: 'CRITICAL',
            isHardConstraint: true,
            date,
            employeeId,
            brandId: rA.brandId,
            processId: rA.processId,
            description: `${employee.employeeCode} (${employee.fullName}) is not certified for assigned process on ${dateKey}.`,
            suggestedResolution: `Replace with a process-certified specialist or certify the employee.`,
          });
        }

        const matchedEA = employeeAssignments.find(
          (ea) => ea.employeeId === employeeId && ea.brandId === rA.brandId && ea.processId === rA.processId
        );
        totalPctToday += matchedEA ? matchedEA.allocationPercent : 100;
      }

      // Check shift preference (soft constraint)
      if (employee.shiftPreferenceId && rA.shiftId && employee.shiftPreferenceId !== rA.shiftId) {
        detectedConflicts.push({
          conflictCode: nextCode(),
          conflictType: 'PREFERENCE_VIOLATION',
          severity: 'LOW',
          isHardConstraint: false,
          date,
          employeeId,
          brandId: rA.brandId || null,
          processId: rA.processId || null,
          description: `${employee.employeeCode} assigned to non-preferred shift on ${dateKey}.`,
          suggestedResolution: `Consider swapping to employee's preferred shift if coverage allows.`,
        });
      }

      // Compare pairs for overlapping shifts
      for (let j = i + 1; j < rows.length; j += 1) {
        const rB = rows[j];
        const shiftA = rA.shift || (rA.shiftId ? shiftMap.get(rA.shiftId) : null);
        const shiftB = rB.shift || (rB.shiftId ? shiftMap.get(rB.shiftId) : null);
        if (shiftA && shiftB && doShiftsOverlap(shiftA, shiftB)) {
          detectedConflicts.push({
            conflictCode: nextCode(),
            conflictType: 'OVERLAPPING_SHIFTS',
            severity: 'CRITICAL',
            isHardConstraint: true,
            date,
            employeeId,
            brandId: rB.brandId || null,
            processId: rB.processId || null,
            description: `${employee.employeeCode} has overlapping shifts (${shiftA.name} and ${shiftB.name}) on ${dateKey}.`,
            suggestedResolution: `Reassign one of the overlapping brand assignments to another specialist.`,
          });
        }
      }
    }

    const maxBrandsAllowed = employee.preference?.maxBrandsSimultaneous || 2;
    if (uniqueBrandsToday.size > maxBrandsAllowed) {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'CROSS_BRAND_CONFLICT',
        severity: 'HIGH',
        isHardConstraint: true,
        date,
        employeeId,
        description: `${employee.employeeCode} is scheduled across ${uniqueBrandsToday.size} brands on ${dateKey} (max allowed: ${maxBrandsAllowed}).`,
        suggestedResolution: `Redistribute one brand's shift to a pod backup.`,
      });
    } else if (totalPctToday > 120) {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'EMPLOYEE_DOUBLE_BOOKING',
        severity: 'CRITICAL',
        isHardConstraint: true,
        date,
        employeeId,
        description: `${employee.employeeCode} daily allocation reaches ${totalPctToday}% across multiple brands on ${dateKey}.`,
        suggestedResolution: `Reduce simultaneous brand allocations to <= 100% capacity.`,
      });
    }
  }

  // 3. Excessive consecutive working days & minimum monthly weekly offs check
  for (const [employeeId, workedSet] of workedDatesByEmp.entries()) {
    const employee = employeeMap.get(employeeId);
    if (!employee) continue;

    const rule = weeklyOffRules.find((r) => r.employeeId === employeeId && r.isActive);
    const maxConsecutive = rule?.maxConsecutiveWorkDays || 6;
    const minOffs = rule?.minWeeklyOffsPerMonth || 4;

    let streak = 0;
    let flaggedStreak = false;
    for (const date of dates) {
      const key = formatUtcDate(date);
      if (workedSet.has(key)) {
        streak += 1;
        if (streak > maxConsecutive && !flaggedStreak) {
          flaggedStreak = true;
          detectedConflicts.push({
            conflictCode: nextCode(),
            conflictType: 'EXCESSIVE_WORKLOAD',
            severity: 'MEDIUM',
            isHardConstraint: false,
            date,
            employeeId,
            description: `${employee.employeeCode} (${employee.fullName}) exceeds ${maxConsecutive} consecutive working days (${streak} straight days ending ${key}).`,
            suggestedResolution: `Insert a weekly off or rotational rest day for ${employee.employeeCode}.`,
          });
        }
      } else {
        streak = 0;
        flaggedStreak = false;
      }
    }

    const totalWeeklyOffs = offCountByEmp.get(employeeId) || 0;
    if (workedSet.size > 0 && totalWeeklyOffs < minOffs) {
      detectedConflicts.push({
        conflictCode: nextCode(),
        conflictType: 'WEEKLY_OFF_VIOLATION',
        severity: 'MEDIUM',
        isHardConstraint: false,
        employeeId,
        description: `${employee.employeeCode} has only ${totalWeeklyOffs} off/holiday days in ${year}-${String(month).padStart(2, '0')} (minimum policy: ${minOffs}).`,
        suggestedResolution: `Balance weekly off allocation for ${employee.employeeCode}.`,
      });
    }
  }

  // Compute summary metrics
  const hardConflicts = detectedConflicts.filter((c) => c.isHardConstraint);
  const softConflicts = detectedConflicts.filter((c) => !c.isHardConstraint);
  const coveragePercent =
    totalRequiredSlots > 0 ? Math.round((totalCoveredSlots / totalRequiredSlots) * 1000) / 10 : 100;
  const hardConstraintPassed = hardConflicts.length === 0;

  if (persist && rosterId) {
    await prisma.$transaction(async (tx) => {
      await tx.rosterConflict.deleteMany({
        where: { rosterId, status: { in: ['OPEN', 'IN_REVIEW'] } },
      });

      if (detectedConflicts.length > 0) {
        await tx.rosterConflict.createMany({
          data: detectedConflicts.map((c) => ({
            conflictCode: c.conflictCode,
            rosterId,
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

      await tx.roster.update({
        where: { id: rosterId },
        data: {
          coveragePercent,
          conflictCount: detectedConflicts.length,
          softViolationCount: softConflicts.length,
          hardConstraintPassed,
        },
      });
    });
  }

  return {
    totalRequiredSlots,
    totalCoveredSlots,
    coveragePercent,
    conflictCount: detectedConflicts.length,
    hardConflictCount: hardConflicts.length,
    softViolationCount: softConflicts.length,
    hardConstraintPassed,
    conflicts: detectedConflicts,
  };
}
