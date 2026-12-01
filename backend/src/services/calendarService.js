import { prisma } from '../config/database.js';
import { enumerateDateRange, formatUtcDate, getDayOfWeekUtc, parseUtcDateString } from '../utils/dateUtils.js';

export function resolveHolidayForDate({ date, brandId = null, holidays = [] }) {
  const targetKey = formatUtcDate(date);
  const matching = holidays.filter((h) => formatUtcDate(h.date) === targetKey);
  if (matching.length === 0) return null;

  // Prefer client-specific holiday for this brand if present, otherwise public/regional/company
  const brandSpecific = brandId
    ? matching.find((h) => h.holidayType === 'CLIENT_SPECIFIC' && h.brandId === brandId)
    : null;
  if (brandSpecific) return brandSpecific;

  return matching.find((h) => h.holidayType !== 'CLIENT_SPECIFIC') || null;
}

export function evaluateBrandProcessDayOperating({
  brand,
  brandProcess,
  process,
  date,
  holidays = [],
  coverageRules = [],
}) {
  if (!brand || brand.operationalStatus !== 'ACTIVE') {
    return { operates: false, minStaffing: 0, reason: 'Brand is not active', isHoliday: false };
  }
  if (!brandProcess || !brandProcess.isActive || (process && !process.isActive)) {
    return { operates: false, minStaffing: 0, reason: 'Process is disabled', isHoliday: false };
  }

  const targetKey = formatUtcDate(date);
  const dow = getDayOfWeekUtc(date);

  // 1. Check explicit date CoverageRule overrides (process-specific first, then brand-wide)
  const dateRule =
    coverageRules.find(
      (r) =>
        r.isActive &&
        r.effectiveDate &&
        formatUtcDate(r.effectiveDate) === targetKey &&
        r.brandId === brand.id &&
        r.processId === brandProcess.processId
    ) ||
    coverageRules.find(
      (r) =>
        r.isActive &&
        r.effectiveDate &&
        formatUtcDate(r.effectiveDate) === targetKey &&
        r.brandId === brand.id &&
        !r.processId
    );

  const holiday = resolveHolidayForDate({ date, brandId: brand.id, holidays });

  if (dateRule) {
    if (dateRule.isEmergencyWorkingDay || dateRule.isSpecialOperatingDay) {
      return {
        operates: true,
        minStaffing: dateRule.minStaffing,
        maxStaffing: dateRule.maxStaffing,
        isSpecialOverride: true,
        isEmergencyWorkingDay: dateRule.isEmergencyWorkingDay,
        isHoliday: Boolean(holiday),
        holidayName: holiday?.name || null,
        reason: dateRule.ruleName,
      };
    }
    if (dateRule.minStaffing === 0) {
      return {
        operates: false,
        minStaffing: 0,
        isSpecialOverride: true,
        isHoliday: Boolean(holiday),
        holidayName: holiday?.name || null,
        reason: dateRule.ruleName,
      };
    }
  }

  // 2. Determine effective calendar rule for this brand-process
  const effectiveCalendarType =
    brandProcess.calendarRuleType === 'PROCESS_SPECIFIC'
      ? process?.defaultCalendarType || brand.calendarRuleType
      : brandProcess.calendarRuleType;

  const effectiveOperatingDays =
    brandProcess.operatingDays?.length > 0
      ? brandProcess.operatingDays
      : process?.operatingDays?.length > 0
      ? process.operatingDays
      : brand.operatingDays;

  // 3. Holiday rule check
  if (holiday && !holiday.overrideWorking) {
    const ignoresHoliday =
      effectiveCalendarType === 'OPERATE_365' &&
      !brandProcess.respectPublicHolidays &&
      !holiday.isMandatoryOff;

    if (!ignoresHoliday) {
      return {
        operates: false,
        minStaffing: 0,
        isHoliday: true,
        holidayName: holiday.name,
        holidayType: holiday.holidayType,
        reason: `Off for ${holiday.name}`,
      };
    }
  }

  // 4. Weekday rule check
  if (effectiveCalendarType === 'SUNDAYS_AND_HOLIDAYS_OFF' && dow === 0) {
    return {
      operates: false,
      minStaffing: 0,
      isHoliday: Boolean(holiday),
      holidayName: holiday?.name || null,
      reason: 'Sunday off per calendar rule',
    };
  }

  if (effectiveCalendarType !== 'OPERATE_365' && !effectiveOperatingDays.includes(dow)) {
    return {
      operates: false,
      minStaffing: 0,
      isHoliday: Boolean(holiday),
      holidayName: holiday?.name || null,
      reason: 'Non-operating weekday for process calendar',
    };
  }

  // 5. Check day-of-week CoverageRule adjustment
  const dowRule = coverageRules.find(
    (r) =>
      r.isActive &&
      !r.effectiveDate &&
      r.dayOfWeek === dow &&
      r.brandId === brand.id &&
      (r.processId === brandProcess.processId || !r.processId)
  );

  return {
    operates: true,
    minStaffing: dowRule ? dowRule.minStaffing : brandProcess.minStaffing || 1,
    maxStaffing: dowRule?.maxStaffing || null,
    isHoliday: Boolean(holiday),
    holidayName: holiday?.name || null,
    reason: holiday ? `365-day operations (${holiday.name})` : 'Standard operating day',
  };
}

export function evaluateEmployeeDayCalendar({
  employee,
  date,
  holidays = [],
  availabilityEntries = [],
  approvedLeaves = [],
  weeklyOffRules = [],
}) {
  const targetKey = formatUtcDate(date);
  const dow = getDayOfWeekUtc(date);

  if (!['ACTIVE', 'PROBATION', 'ON_LEAVE'].includes(employee.employmentStatus)) {
    return {
      status: 'UNAVAILABLE',
      isAvailableForWork: false,
      isHardUnavailable: true,
      reason: `Employment status is ${employee.employmentStatus}`,
    };
  }

  // 1. Approved leave request takes top priority
  const activeLeave = approvedLeaves.find(
    (l) =>
      l.employeeId === employee.id &&
      l.status === 'APPROVED' &&
      targetKey >= formatUtcDate(l.startDate) &&
      targetKey <= formatUtcDate(l.endDate)
  );

  if (activeLeave) {
    return {
      status: activeLeave.leaveType === 'COMP_OFF' ? 'COMP_OFF' : 'APPROVED_LEAVE',
      isAvailableForWork: false,
      isHardUnavailable: true,
      reason: `Approved ${activeLeave.leaveType} leave: ${activeLeave.reason}`,
    };
  }

  // 2. Explicit availability override for this date
  const explicitAvail = availabilityEntries.find(
    (a) => a.employeeId === employee.id && formatUtcDate(a.date) === targetKey
  );

  if (explicitAvail) {
    const type = explicitAvail.availabilityType;
    if (type === 'AVAILABLE') {
      return {
        status: 'AVAILABLE',
        isAvailableForWork: true,
        isHardUnavailable: false,
        shiftId: explicitAvail.shiftId || null,
        reason: explicitAvail.reason || 'Explicitly marked available',
      };
    }
    if (type === 'RESTRICTED') {
      return {
        status: 'RESTRICTED',
        isAvailableForWork: true,
        isRestricted: true,
        isHardUnavailable: false,
        shiftId: explicitAvail.shiftId || null,
        reason: explicitAvail.reason || 'Restricted availability',
      };
    }
    return {
      status: type,
      isAvailableForWork: false,
      isHardUnavailable: ['UNAVAILABLE', 'APPROVED_LEAVE', 'EMERGENCY_ABSENCE', 'COMP_OFF', 'WEEKLY_OFF'].includes(type),
      reason: explicitAvail.reason || `Availability set to ${type}`,
    };
  }

  // 3. Employee personal weekly-off rule
  const rule = weeklyOffRules.find(
    (r) =>
      r.isActive &&
      r.employeeId === employee.id &&
      targetKey >= formatUtcDate(r.effectiveFrom) &&
      (!r.effectiveTo || targetKey <= formatUtcDate(r.effectiveTo))
  );

  const offDays = rule?.offDays?.length
    ? rule.offDays
    : employee.preference?.preferredOffDays?.length
    ? employee.preference.preferredOffDays
    : [0];

  if (offDays.includes(dow)) {
    return {
      status: 'WEEKLY_OFF',
      isAvailableForWork: false,
      isHardUnavailable: true,
      reason: 'Scheduled personal weekly off',
    };
  }

  // 4. Employee personal calendar public holiday check
  const publicHoliday = resolveHolidayForDate({ date, holidays });
  if (publicHoliday && !publicHoliday.overrideWorking) {
    const personalIgnoresHoliday = employee.calendarRuleType === 'OPERATE_365' && !publicHoliday.isMandatoryOff;
    if (!personalIgnoresHoliday) {
      return {
        status: 'PUBLIC_HOLIDAY',
        isAvailableForWork: false,
        isHardUnavailable: Boolean(publicHoliday.isMandatoryOff),
        isPersonalHoliday: true,
        holidayName: publicHoliday.name,
        reason: `Personal calendar off for ${publicHoliday.name}`,
      };
    }
  }

  if (employee.availabilityStatus === 'UNAVAILABLE' || employee.availabilityStatus === 'ON_LEAVE') {
    return {
      status: 'UNAVAILABLE',
      isAvailableForWork: false,
      isHardUnavailable: true,
      reason: `Employee global availability status is ${employee.availabilityStatus}`,
    };
  }

  return {
    status: 'AVAILABLE',
    isAvailableForWork: true,
    isHardUnavailable: false,
    reason: 'Available per personal calendar',
  };
}

export async function evaluateLeaveCoverageImpact({ employeeId, startDate, endDate }) {
  const start = parseUtcDateString(startDate);
  const end = parseUtcDateString(endDate);
  const dates = enumerateDateRange(start, end);

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: {
      assignments: {
        where: { isActive: true },
        include: {
          brand: {
            include: {
              brandProcesses: { include: { process: true } },
              coverageRules: { where: { isActive: true } },
            },
          },
          process: true,
        },
      },
    },
  });

  if (!employee) return { impactWarning: false, gaps: [], existingRosterAssignments: [] };

  const [holidays, allRelevantAssignments, availabilityEntries, approvedLeaves, weeklyOffRules, existingRosterAssignments] =
    await Promise.all([
      prisma.holiday.findMany({ where: { date: { gte: start, lte: end } } }),
      prisma.employeeAssignment.findMany({
        where: {
          isActive: true,
          brandId: { in: [...new Set(employee.assignments.map((a) => a.brandId))] },
        },
        include: {
          employee: {
            include: { preference: true },
          },
        },
      }),
      prisma.employeeAvailability.findMany({ where: { date: { gte: start, lte: end } } }),
      prisma.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: end },
          endDate: { gte: start },
        },
      }),
      prisma.weeklyOffRule.findMany({ where: { isActive: true } }),
      prisma.rosterAssignment.findMany({
        where: {
          employeeId,
          date: { gte: start, lte: end },
          status: 'WORKING',
          roster: { status: { in: ['DRAFT', 'PENDING_POD_LEAD_REVIEW', 'PENDING_OPS_MANAGER_APPROVAL', 'APPROVED', 'PUBLISHED'] } },
        },
        include: {
          roster: { select: { id: true, title: true, status: true, month: true, year: true } },
          brand: { select: { id: true, name: true } },
          process: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);

  const gaps = [];
  const affectedBrandsSet = new Set();
  const affectedProcessesSet = new Set();

  for (const date of dates) {
    for (const assignment of employee.assignments) {
      const bp = assignment.brand.brandProcesses.find((p) => p.processId === assignment.processId);
      if (!bp) continue;

      const brandDay = evaluateBrandProcessDayOperating({
        brand: assignment.brand,
        brandProcess: bp,
        process: assignment.process,
        date,
        holidays,
        coverageRules: assignment.brand.coverageRules,
      });

      if (!brandDay.operates) continue;

      const peerAssignments = allRelevantAssignments.filter(
        (a) =>
          a.brandId === assignment.brandId &&
          a.processId === assignment.processId &&
          a.employeeId !== employeeId
      );

      let availablePeerCount = 0;
      const availableBackups = [];

      for (const peer of peerAssignments) {
        const peerCal = evaluateEmployeeDayCalendar({
          employee: peer.employee,
          date,
          holidays,
          availabilityEntries,
          approvedLeaves,
          weeklyOffRules,
        });
        if (peerCal.isAvailableForWork) {
          availablePeerCount += 1;
          availableBackups.push({
            employeeId: peer.employee.id,
            employeeCode: peer.employee.employeeCode,
            fullName: peer.employee.fullName,
          });
        }
      }

      if (availablePeerCount < brandDay.minStaffing) {
        affectedBrandsSet.add(assignment.brand.name);
        affectedProcessesSet.add(assignment.process.name);
        gaps.push({
          date: formatUtcDate(date),
          brandId: assignment.brandId,
          brandName: assignment.brand.name,
          processId: assignment.processId,
          processCode: assignment.process.code,
          processName: assignment.process.name,
          isSingleResourceBrand: assignment.brand.isSingleResource,
          minStaffing: brandDay.minStaffing,
          remainingAvailable: availablePeerCount,
          availableBackups,
        });
      }
    }
  }

  const impactWarning = gaps.length > 0 || existingRosterAssignments.length > 0;
  return {
    impactWarning,
    affectedBrands: [...affectedBrandsSet],
    affectedProcesses: [...affectedProcessesSet],
    gapCount: gaps.length,
    gaps: gaps.slice(0, 31),
    existingRosterConflictCount: existingRosterAssignments.length,
    existingRosterAssignments: existingRosterAssignments.map((r) => ({
      rosterId: r.roster.id,
      rosterTitle: r.roster.title,
      rosterStatus: r.roster.status,
      date: formatUtcDate(r.date),
      brand: r.brand?.name || null,
      process: r.process?.name || null,
    })),
    message:
      gaps.length > 0
        ? `Coverage gap detected on ${gaps.length} brand-process-day slot(s) across ${[...affectedBrandsSet].join(', ')}. Assign backup coverage before approving.`
        : existingRosterAssignments.length > 0
        ? `Employee is already scheduled on ${existingRosterAssignments.length} working shift(s) in active rosters.`
        : 'No operational coverage gap detected for this leave window.',
  };
}
