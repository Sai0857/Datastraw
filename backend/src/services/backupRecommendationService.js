import { prisma } from '../config/database.js';
import { doShiftsOverlap } from '../controllers/assignmentController.js';
import { evaluateEmployeeDayCalendar } from './calendarService.js';
import { formatUtcDate, getMonthDates, parseUtcDateString } from '../utils/dateUtils.js';

export async function recommendBackupsForSlot({
  rosterId = null,
  brandId,
  processId,
  date,
  excludeEmployeeId = null,
  limit = 6,
}) {
  const targetDate = parseUtcDateString(date);
  const targetKey = formatUtcDate(targetDate);
  const year = targetDate.getUTCFullYear();
  const month = targetDate.getUTCMonth() + 1;
  const monthDates = getMonthDates(year, month);

  const [brand, process, brandProcess, employees, holidays, availabilityEntries, approvedLeaves, weeklyOffRules, rosterRows] =
    await Promise.all([
      prisma.brand.findUnique({ where: { id: brandId }, include: { pod: true } }),
      prisma.process.findUnique({ where: { id: processId }, include: { defaultShift: true } }),
      prisma.brandProcess.findUnique({
        where: { brandId_processId: { brandId, processId } },
        include: { shift: true },
      }),
      prisma.employee.findMany({
        where: {
          employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
          ...(excludeEmployeeId ? { NOT: { id: excludeEmployeeId } } : {}),
        },
        include: {
          pod: { select: { id: true, code: true, name: true } },
          shiftPreference: true,
          qualifiedProcesses: true,
          skills: { include: { skill: true } },
          assignments: {
            where: { isActive: true },
            include: { brand: true, process: true, shift: true },
          },
          preference: true,
        },
        orderBy: { employeeCode: 'asc' },
      }),
      prisma.holiday.findMany({ where: { date: targetDate } }),
      prisma.employeeAvailability.findMany({ where: { date: targetDate } }),
      prisma.leaveRequest.findMany({
        where: { status: 'APPROVED', startDate: { lte: targetDate }, endDate: { gte: targetDate } },
      }),
      prisma.weeklyOffRule.findMany({ where: { isActive: true } }),
      rosterId
        ? prisma.rosterAssignment.findMany({
            where: {
              rosterId,
              date: { gte: monthDates[0], lte: monthDates[monthDates.length - 1] },
            },
            include: { shift: true, brand: true, process: true },
          })
        : Promise.resolve([]),
    ]);

  const targetShift = brandProcess?.shift || process?.defaultShift || null;
  const candidates = [];

  for (const emp of employees) {
    const isQualified = emp.qualifiedProcesses.some((qp) => qp.processId === processId);
    if (!isQualified) continue;

    const cal = evaluateEmployeeDayCalendar({
      employee: emp,
      date: targetDate,
      holidays,
      availabilityEntries,
      approvedLeaves,
      weeklyOffRules,
    });

    if (!cal.isAvailableForWork) continue;

    // Check existing roster shifts for this employee on targetDate
    const sameDayRosterRows = rosterRows.filter(
      (r) => r.employeeId === emp.id && formatUtcDate(r.date) === targetKey && r.status === 'WORKING'
    );

    const hasOverlappingShift = sameDayRosterRows.some(
      (r) => r.shift && targetShift && doShiftsOverlap(r.shift, targetShift)
    );
    if (hasOverlappingShift) continue;

    const alreadyOnSameBrandProcess = sameDayRosterRows.some(
      (r) => r.brandId === brandId && r.processId === processId
    );
    if (alreadyOnSameBrandProcess) continue;

    const maxBrands = emp.preference?.maxBrandsSimultaneous || 2;
    const distinctBrandsToday = new Set(sameDayRosterRows.map((r) => r.brandId).filter(Boolean));
    if (distinctBrandsToday.size >= maxBrands && !distinctBrandsToday.has(brandId)) continue;

    // Compute workload metrics
    const monthlyWorkedDays = new Set(
      rosterRows
        .filter((r) => r.employeeId === emp.id && r.status === 'WORKING')
        .map((r) => formatUtcDate(r.date))
    ).size;

    const activeAllocationPct = emp.assignments.reduce((sum, a) => sum + a.allocationPercent, 0);
    const hasBrandAssignment = emp.assignments.some(
      (a) => a.brandId === brandId && a.processId === processId
    );
    const samePod = brand?.podId && emp.podId === brand.podId;
    const shiftMatches = !targetShift || !emp.shiftPreferenceId || emp.shiftPreferenceId === targetShift.id;

    // Deterministic scoring
    let score = 50;
    if (hasBrandAssignment) score += 30;
    if (samePod) score += 15;
    if (shiftMatches) score += 10;
    if (sameDayRosterRows.length === 0) score += 15;
    else score -= 12 * sameDayRosterRows.length;

    score -= Math.round(monthlyWorkedDays * 0.6);
    score -= Math.round(activeAllocationPct * 0.15);
    if (cal.isRestricted) score -= 15;

    const finalScore = Math.max(1, Math.min(100, score));

    const reasons = [];
    if (hasBrandAssignment) reasons.push('Pre-mapped backup for this brand/process');
    if (samePod) reasons.push(`Same operational pod (${emp.pod?.name || 'Pod'})`);
    if (sameDayRosterRows.length === 0) reasons.push('Free capacity on target date');
    else reasons.push(`Already working ${sameDayRosterRows.length} compatible slot(s) today`);
    if (shiftMatches) reasons.push('Matches shift preference');
    else reasons.push('Shift preference mismatch (soft warning)');

    candidates.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      designation: emp.designation,
      pod: emp.pod,
      suitabilityScore: finalScore,
      hasBrandAssignment,
      samePod: Boolean(samePod),
      shiftMatches,
      monthlyWorkedDays,
      activeAllocationPct,
      existingSameDayAssignments: sameDayRosterRows.map((r) => ({
        brand: r.brand?.name || null,
        process: r.process?.code || null,
        shift: r.shift?.name || null,
      })),
      impactSummary:
        sameDayRosterRows.length === 0
          ? `Zero displacement; adds 1 shift (${monthlyWorkedDays + 1} total monthly shifts).`
          : `Shared capacity across ${distinctBrandsToday.size + 1} brand(s) on ${targetKey}.`,
      reasons,
    });
  }

  candidates.sort((a, b) => b.suitabilityScore - a.suitabilityScore || a.monthlyWorkedDays - b.monthlyWorkedDays);

  return {
    brand: brand ? { id: brand.id, brandCode: brand.brandCode, name: brand.name } : null,
    process: process ? { id: process.id, code: process.code, name: process.name } : null,
    date: targetKey,
    targetShift: targetShift ? { id: targetShift.id, name: targetShift.name, startTime: targetShift.startTime, endTime: targetShift.endTime } : null,
    recommendations: candidates.slice(0, limit),
    totalEligibleCount: candidates.length,
  };
}

export async function analyzeEmployeeUnavailabilityImpact({
  rosterId,
  employeeId,
  startDate,
  endDate,
}) {
  const start = parseUtcDateString(startDate);
  const end = parseUtcDateString(endDate);

  const [employee, affectedAssignments] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: employeeId },
      include: { pod: true },
    }),
    prisma.rosterAssignment.findMany({
      where: {
        rosterId,
        employeeId,
        date: { gte: start, lte: end },
        status: 'WORKING',
      },
      include: {
        brand: true,
        process: true,
        shift: true,
      },
      orderBy: { date: 'asc' },
    }),
  ]);

  if (!employee) return null;

  const slotEvaluations = [];
  const affectedBrandNames = new Set();

  for (const row of affectedAssignments) {
    if (!row.brandId || !row.processId) continue;
    affectedBrandNames.add(row.brand.name);

    const recResult = await recommendBackupsForSlot({
      rosterId,
      brandId: row.brandId,
      processId: row.processId,
      date: row.date,
      excludeEmployeeId: employeeId,
      limit: 4,
    });

    slotEvaluations.push({
      rosterAssignmentId: row.id,
      date: formatUtcDate(row.date),
      brand: { id: row.brand.id, brandCode: row.brand.brandCode, name: row.brand.name, isSingleResource: row.brand.isSingleResource },
      process: { id: row.process.id, code: row.process.code, name: row.process.name },
      shift: row.shift ? { id: row.shift.id, name: row.shift.name } : null,
      backupOptions: recResult.recommendations,
      hasViableBackup: recResult.recommendations.length > 0,
    });
  }

  const uncoveredSlots = slotEvaluations.filter((s) => !s.hasViableBackup);

  return {
    employee: {
      id: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      pod: employee.pod,
    },
    affectedShiftCount: affectedAssignments.length,
    affectedBrands: [...affectedBrandNames],
    uncoveredSlotCount: uncoveredSlots.length,
    slotEvaluations,
  };
}
