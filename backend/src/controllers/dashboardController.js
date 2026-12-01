import { prisma } from '../config/database.js';
import { evaluateBrandProcessDayOperating } from '../services/calendarService.js';
import { formatUtcDate, getDayOfWeekUtc, getMonthDates } from '../utils/dateUtils.js';
import { sendSuccess } from '../utils/response.js';

export async function getDashboardOverview(req, res, next) {
  try {
    const year = Number(req.query.year || 2026);
    const month = Number(req.query.month || 12);
    const podId = req.query.podId ? String(req.query.podId) : null;
    const brandId = req.query.brandId ? String(req.query.brandId) : null;

    const dates = getMonthDates(year, month);
    const startDate = dates[0];
    const endDate = dates[dates.length - 1];

    const [
      employees,
      brands,
      processes,
      pods,
      rosters,
      openConflicts,
      leavesInMonth,
      pendingLeavesCount,
      holidays,
      availabilityEntries,
    ] = await Promise.all([
      prisma.employee.findMany({
        where: {
          employmentStatus: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE'] },
          ...(podId ? { podId } : {}),
        },
        include: {
          pod: { select: { id: true, code: true, name: true } },
          assignments: {
            where: { isActive: true, ...(brandId ? { brandId } : {}) },
            include: { brand: { select: { id: true, name: true } }, process: { select: { id: true, code: true, name: true } } },
          },
        },
        orderBy: { employeeCode: 'asc' },
      }),
      prisma.brand.findMany({
        where: {
          operationalStatus: 'ACTIVE',
          ...(podId ? { podId } : {}),
          ...(brandId ? { id: brandId } : {}),
        },
        include: {
          pod: { select: { id: true, name: true } },
          brandProcesses: { where: { isActive: true }, include: { process: true } },
          coverageRules: { where: { isActive: true } },
          assignments: { where: { isActive: true } },
        },
        orderBy: { brandCode: 'asc' },
      }),
      prisma.process.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } }),
      prisma.pod.findMany({ where: { status: 'ACTIVE' }, orderBy: { code: 'asc' } }),
      prisma.roster.findMany({
        where: {
          year,
          ...(podId ? { podId } : {}),
        },
        orderBy: [{ month: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma.rosterConflict.findMany({
        where: {
          status: { in: ['OPEN', 'IN_REVIEW'] },
          ...(brandId ? { brandId } : {}),
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          startDate: { lte: endDate },
          endDate: { gte: startDate },
          ...(podId ? { employee: { podId } } : {}),
        },
        include: { employee: { select: { id: true, podId: true } } },
      }),
      prisma.leaveRequest.count({
        where: {
          status: 'PENDING',
          ...(podId ? { employee: { podId } } : {}),
        },
      }),
      prisma.holiday.findMany({ where: { date: { gte: startDate, lte: endDate } } }),
      prisma.employeeAvailability.findMany({ where: { date: { gte: startDate, lte: endDate } } }),
    ]);

    const currentMonthRosters = rosters.filter((r) => r.month === month);
    const activeRoster =
      currentMonthRosters.find((r) => r.status === 'PUBLISHED') ||
      currentMonthRosters.find((r) => r.status === 'APPROVED') ||
      currentMonthRosters[0] ||
      null;

    let rosterAssignments = [];
    if (activeRoster) {
      rosterAssignments = await prisma.rosterAssignment.findMany({
        where: {
          rosterId: activeRoster.id,
          ...(podId ? { employee: { podId } } : {}),
          ...(brandId ? { brandId } : {}),
        },
      });
    }

    // KPIs
    const totalEmployees = employees.length;
    const activeBrandsCount = brands.length;
    const activeProcessesCount = processes.length;
    const operationalPodsCount = pods.length;
    const employeesOnLeave = new Set(
      leavesInMonth.filter((l) => l.status === 'APPROVED').map((l) => l.employeeId)
    ).size;
    const pendingApprovals =
      currentMonthRosters.filter((r) =>
        ['PENDING_POD_LEAD_REVIEW', 'PENDING_OPS_MANAGER_APPROVAL', 'REVISED'].includes(r.status)
      ).length + pendingLeavesCount;

    const currentRosterCompletion = activeRoster
      ? activeRoster.status === 'PUBLISHED'
        ? 100
        : activeRoster.status === 'APPROVED'
        ? 90
        : activeRoster.status === 'PENDING_OPS_MANAGER_APPROVAL'
        ? 75
        : activeRoster.status === 'PENDING_POD_LEAD_REVIEW'
        ? 60
        : 45
      : 0;

    // Understaffed processes check
    const understaffedProcessesSet = new Set();
    for (const c of openConflicts) {
      if (c.processId && ['PROCESS_COVERAGE_GAP', 'BRAND_COVERAGE_GAP', 'INSUFFICIENT_STAFFING'].includes(c.conflictType)) {
        understaffedProcessesSet.add(c.processId);
      }
    }
    if (understaffedProcessesSet.size === 0) {
      for (const b of brands) {
        for (const bp of b.brandProcesses) {
          const assignedCount = b.assignments.filter((a) => a.processId === bp.processId).length;
          if (assignedCount < bp.minStaffing) understaffedProcessesSet.add(bp.processId);
        }
      }
    }

    // Chart 1: Workforce distribution by pod
    const workforceByPod = pods.map((pod) => {
      const podEmps = employees.filter((e) => e.podId === pod.id);
      return {
        podId: pod.id,
        name: pod.name,
        code: pod.code,
        employees: podEmps.length,
        available: podEmps.filter((e) => e.availabilityStatus === 'AVAILABLE').length,
        brands: brands.filter((b) => b.podId === pod.id).length,
      };
    });

    // Chart 2: Employee allocation by brand
    const allocationByBrand = brands.map((b) => {
      const uniqueAssigned = new Set(b.assignments.map((a) => a.employeeId)).size;
      const primaryCount = new Set(b.assignments.filter((a) => a.isPrimary).map((a) => a.employeeId)).size;
      return {
        brandId: b.id,
        name: b.name,
        code: b.brandCode,
        assigned: uniqueAssigned,
        primary: primaryCount,
        backup: Math.max(0, uniqueAssigned - primaryCount),
        requiredMin: b.minStaffingTotal,
      };
    });

    // Chart 3: Brand coverage percentage + Coverage Heatmap (Brands x Dates)
    const coverageHeatmap = [];
    const brandCoverageData = [];

    for (const b of brands) {
      let totalReq = 0;
      let totalCov = 0;
      const dayCells = [];

      for (const d of dates) {
        const dateKey = formatUtcDate(d);
        let dayReq = 0;
        let dayCov = 0;

        for (const bp of b.brandProcesses) {
          const evalOp = evaluateBrandProcessDayOperating({
            brand: b,
            brandProcess: bp,
            process: bp.process,
            date: d,
            holidays,
            coverageRules: b.coverageRules,
          });
          if (!evalOp.operates) continue;
          dayReq += evalOp.minStaffing;
          const actual = activeRoster
            ? new Set(
                rosterAssignments
                  .filter(
                    (ra) =>
                      ra.status === 'WORKING' &&
                      ra.brandId === b.id &&
                      ra.processId === bp.processId &&
                      formatUtcDate(ra.date) === dateKey
                  )
                  .map((ra) => ra.employeeId)
              ).size
            : b.assignments.filter((a) => a.processId === bp.processId).length;
          dayCov += Math.min(evalOp.minStaffing, actual);
        }

        totalReq += dayReq;
        totalCov += dayCov;
        const status =
          dayReq === 0
            ? 'OFF'
            : dayCov >= dayReq
            ? 'COVERED'
            : dayCov > 0
            ? 'PARTIAL'
            : 'GAP';

        dayCells.push({
          date: dateKey,
          required: dayReq,
          covered: dayCov,
          status,
        });
      }

      const pct = totalReq > 0 ? Math.round((totalCov / totalReq) * 1000) / 10 : 100;
      brandCoverageData.push({
        brandId: b.id,
        name: b.name,
        code: b.brandCode,
        coveragePercent: pct,
        requiredSlots: totalReq,
        coveredSlots: totalCov,
      });

      coverageHeatmap.push({
        brandId: b.id,
        brandCode: b.brandCode,
        brandName: b.name,
        priority: b.priority,
        coveragePercent: pct,
        days: dayCells,
      });
    }

    const overallCoveragePercent =
      activeRoster?.coveragePercent ??
      (brandCoverageData.length > 0
        ? Math.round(
            (brandCoverageData.reduce((s, b) => s + b.coveragePercent, 0) / brandCoverageData.length) * 10
          ) / 10
        : 100);

    // Chart 4: Process-wise staffing
    const processStaffing = processes.map((proc) => {
      const assignedCount = employees.filter((e) =>
        e.assignments.some((a) => a.processId === proc.id)
      ).length;
      const requiredTotal = brands.reduce(
        (sum, b) =>
          sum +
          b.brandProcesses
            .filter((bp) => bp.processId === proc.id)
            .reduce((s, bp) => s + bp.minStaffing, 0),
        0
      );
      return {
        processId: proc.id,
        code: proc.code,
        name: proc.name,
        assignedStaff: assignedCount,
        requiredStaff: requiredTotal,
      };
    });

    // Chart 5: Weekly employee availability (4-5 weeks of the month)
    const weeklyAvailability = [1, 2, 3, 4, 5]
      .map((weekNum) => {
        const weekDates = dates.filter((d) => Math.ceil(d.getUTCDate() / 7) === weekNum);
        if (weekDates.length === 0) return null;
        const weekKeys = new Set(weekDates.map((d) => formatUtcDate(d)));
        let availableSlots = 0;
        let leaveSlots = 0;
        let offSlots = 0;
        for (const emp of employees) {
          for (const d of weekDates) {
            const dk = formatUtcDate(d);
            const av = availabilityEntries.find((a) => a.employeeId === emp.id && formatUtcDate(a.date) === dk);
            if (av && ['APPROVED_LEAVE', 'PLANNED_LEAVE', 'COMP_OFF'].includes(av.availabilityType)) {
              leaveSlots += 1;
            } else if ((av && av.availabilityType === 'WEEKLY_OFF') || getDayOfWeekUtc(d) === 0) {
              offSlots += 1;
            } else {
              availableSlots += 1;
            }
          }
        }
        return {
          week: `Week ${weekNum}`,
          available: availableSlots,
          onLeave: leaveSlots,
          weeklyOff: offSlots,
          daysCount: weekKeys.size,
        };
      })
      .filter(Boolean);

    // Chart 6: Leave trends (by type & status)
    const leaveTypes = ['ANNUAL', 'SICK', 'CASUAL', 'COMP_OFF', 'EMERGENCY'];
    const leaveTrends = leaveTypes.map((type) => {
      const matching = leavesInMonth.filter((l) => l.leaveType === type);
      return {
        type,
        approved: matching.filter((l) => l.status === 'APPROVED').length,
        pending: matching.filter((l) => l.status === 'PENDING').length,
        rejected: matching.filter((l) => l.status === 'REJECTED').length,
      };
    });

    // Chart 7: Conflict distribution by severity
    const severities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
    const conflictsBySeverity = severities.map((sev) => ({
      severity: sev,
      count: openConflicts.filter((c) => c.severity === sev).length,
    }));

    // Chart 8: Monthly roster completion across months of the year
    const monthlyRosterCompletion = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const monthRosters = rosters.filter((r) => r.month === m);
      const best =
        monthRosters.find((r) => r.status === 'PUBLISHED') ||
        monthRosters.find((r) => r.status === 'APPROVED') ||
        monthRosters[0];
      const label = new Date(Date.UTC(year, idx, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      return {
        month: label,
        monthNumber: m,
        completionPercent: best
          ? best.status === 'PUBLISHED'
            ? 100
            : best.status === 'APPROVED'
            ? 90
            : 60
          : 0,
        coveragePercent: best?.coveragePercent || 0,
      };
    });

    // Chart 9 & 10: Workload distribution + Weekly-off fairness analysis
    const workloadDistribution = employees.map((e) => {
      const empRows = rosterAssignments.filter((ra) => ra.employeeId === e.id);
      const workingDays = new Set(
        empRows.filter((ra) => ra.status === 'WORKING').map((ra) => formatUtcDate(ra.date))
      ).size;
      const weeklyOffs = empRows.filter((ra) => ['WEEKLY_OFF', 'COMP_OFF', 'PUBLIC_HOLIDAY'].includes(ra.status)).length;
      const allocationPercent = e.assignments.reduce((s, a) => s + a.allocationPercent, 0);
      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        fullName: e.fullName,
        pod: e.pod?.code || 'N/A',
        allocationPercent,
        workingDays,
        weeklyOffs,
        indicator:
          allocationPercent > 100 || workingDays > 26
            ? 'OVER_ALLOCATED'
            : allocationPercent === 0 && workingDays === 0
            ? 'UNDER_UTILIZED'
            : 'BALANCED',
      };
    });

    const weeklyOffFairness = workloadDistribution
      .slice(0, 20)
      .map((w) => ({
        employeeCode: w.employeeCode,
        fullName: w.fullName,
        weeklyOffs: w.weeklyOffs,
        workingDays: w.workingDays,
      }));

    return sendSuccess(res, {
      period: { year, month },
      activeRoster: activeRoster
        ? {
            id: activeRoster.id,
            title: activeRoster.title,
            status: activeRoster.status,
            version: activeRoster.currentVersionNumber,
            hardConstraintPassed: activeRoster.hardConstraintPassed,
          }
        : null,
      kpis: {
        totalEmployees,
        activeBrands: activeBrandsCount,
        activeProcesses: activeProcessesCount,
        operationalPods: operationalPodsCount,
        currentRosterCompletion,
        overallCoveragePercent,
        openConflicts: openConflicts.length,
        employeesOnLeave,
        pendingApprovals,
        understaffedProcesses: understaffedProcessesSet.size,
      },
      charts: {
        workforceByPod,
        allocationByBrand,
        brandCoverage: brandCoverageData,
        processStaffing,
        weeklyAvailability,
        leaveTrends,
        conflictsBySeverity,
        monthlyRosterCompletion,
        workloadDistribution,
        weeklyOffFairness,
      },
      coverageHeatmap,
    });
  } catch (error) {
    return next(error);
  }
}
