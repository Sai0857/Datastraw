import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { evaluateEmployeeDayCalendar, evaluateLeaveCoverageImpact } from '../services/calendarService.js';
import { notifyRoles, createNotification } from '../services/notificationService.js';
import { diffDaysInclusive, enumerateDateRange, getMonthDates, parseUtcDateString } from '../utils/dateUtils.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function getMonthlyAvailability(req, res, next) {
  try {
    const year = Number(req.query.year || 2026);
    const month = Number(req.query.month || 12);
    const podId = req.query.podId ? String(req.query.podId) : null;
    const employeeIdFilter =
      req.user.role === 'EMPLOYEE'
        ? req.user.employeeId
        : req.query.employeeId
        ? String(req.query.employeeId)
        : null;

    const dates = getMonthDates(year, month);
    const start = dates[0];
    const end = dates[dates.length - 1];

    const [employees, holidays, availabilityEntries, approvedLeaves, weeklyOffRules] = await Promise.all([
      prisma.employee.findMany({
        where: {
          employmentStatus: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE'] },
          ...(podId ? { podId } : {}),
          ...(employeeIdFilter ? { id: employeeIdFilter } : {}),
        },
        include: {
          pod: { select: { id: true, code: true, name: true } },
          preference: true,
        },
        orderBy: { employeeCode: 'asc' },
      }),
      prisma.holiday.findMany({ where: { date: { gte: start, lte: end } } }),
      prisma.employeeAvailability.findMany({
        where: {
          date: { gte: start, lte: end },
          ...(employeeIdFilter ? { employeeId: employeeIdFilter } : {}),
        },
      }),
      prisma.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: end },
          endDate: { gte: start },
        },
      }),
      prisma.weeklyOffRule.findMany({ where: { isActive: true } }),
    ]);

    const rows = employees.map((emp) => {
      const days = dates.map((d) => {
        const evalDay = evaluateEmployeeDayCalendar({
          employee: emp,
          date: d,
          holidays,
          availabilityEntries,
          approvedLeaves,
          weeklyOffRules,
        });
        return {
          date: d.toISOString().slice(0, 10),
          ...evalDay,
        };
      });

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        pod: emp.pod,
        weeklyOffPattern: emp.weeklyOffPattern,
        calendarRuleType: emp.calendarRuleType,
        days,
      };
    });

    return sendSuccess(res, {
      year,
      month,
      dates: dates.map((d) => d.toISOString().slice(0, 10)),
      holidays,
      employees: rows,
    });
  } catch (error) {
    return next(error);
  }
}

export async function upsertAvailability(req, res, next) {
  try {
    const data = req.body;
    const targetEmployeeId =
      req.user.role === 'EMPLOYEE' ? req.user.employeeId : data.employeeId || req.user.employeeId;

    if (!targetEmployeeId) {
      throw new ValidationError('Employee ID is required');
    }

    const employee = await prisma.employee.findUnique({ where: { id: targetEmployeeId } });
    if (!employee) throw new NotFoundError('Employee');

    const date = parseUtcDateString(data.date);
    const source = req.user.role === 'EMPLOYEE' ? 'EMPLOYEE_SUBMITTED' : 'MANAGER_OVERRIDE';

    const entry = await prisma.employeeAvailability.upsert({
      where: { employeeId_date: { employeeId: targetEmployeeId, date } },
      update: {
        availabilityType: data.availabilityType,
        shiftId: data.shiftId || null,
        reason: data.reason || null,
        source,
        createdById: req.user.id,
      },
      create: {
        employeeId: targetEmployeeId,
        date,
        availabilityType: data.availabilityType,
        shiftId: data.shiftId || null,
        reason: data.reason || null,
        source,
        createdById: req.user.id,
      },
    });

    // Evaluate coverage impact if employee became unavailable
    let impact = null;
    if (['UNAVAILABLE', 'EMERGENCY_ABSENCE', 'PLANNED_LEAVE', 'APPROVED_LEAVE', 'COMP_OFF', 'WEEKLY_OFF'].includes(data.availabilityType)) {
      impact = await evaluateLeaveCoverageImpact({
        employeeId: targetEmployeeId,
        startDate: date,
        endDate: date,
      });

      if (impact.impactWarning) {
        await notifyRoles({
          roles: ['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'],
          podId: employee.podId,
          title: `Availability Impact Alert: ${employee.employeeCode}`,
          message: `${employee.fullName} marked ${data.availabilityType} on ${data.date}. ${impact.message}`,
          type: 'AVAILABILITY_CHANGED',
          relatedEntityType: 'Employee',
          relatedEntityId: employee.id,
        });
      }
    }

    await recordAudit({
      req,
      action: 'AVAILABILITY_UPDATED',
      entityType: 'EmployeeAvailability',
      entityId: entry.id,
      afterValue: {
        employeeCode: employee.employeeCode,
        date: data.date,
        availabilityType: data.availabilityType,
        impactWarning: impact?.impactWarning || false,
      },
    });

    return sendSuccess(res, { entry, impact }, 'Availability updated');
  } catch (error) {
    return next(error);
  }
}

export async function bulkUpsertAvailability(req, res, next) {
  try {
    const data = req.body;
    const targetEmployeeId =
      req.user.role === 'EMPLOYEE' ? req.user.employeeId : data.employeeId || req.user.employeeId;

    if (!targetEmployeeId) throw new ValidationError('Employee ID is required');
    const employee = await prisma.employee.findUnique({ where: { id: targetEmployeeId } });
    if (!employee) throw new NotFoundError('Employee');

    const start = parseUtcDateString(data.startDate);
    const end = parseUtcDateString(data.endDate);
    if (end < start) throw new ValidationError('End date must be on or after start date');

    const dates = enumerateDateRange(start, end);
    const source = req.user.role === 'EMPLOYEE' ? 'EMPLOYEE_SUBMITTED' : 'MANAGER_OVERRIDE';

    const entries = await prisma.$transaction(
      dates.map((date) =>
        prisma.employeeAvailability.upsert({
          where: { employeeId_date: { employeeId: targetEmployeeId, date } },
          update: {
            availabilityType: data.availabilityType,
            shiftId: data.shiftId || null,
            reason: data.reason || null,
            source,
            createdById: req.user.id,
          },
          create: {
            employeeId: targetEmployeeId,
            date,
            availabilityType: data.availabilityType,
            shiftId: data.shiftId || null,
            reason: data.reason || null,
            source,
            createdById: req.user.id,
          },
        })
      )
    );

    const impact = await evaluateLeaveCoverageImpact({
      employeeId: targetEmployeeId,
      startDate: start,
      endDate: end,
    });

    await recordAudit({
      req,
      action: 'AVAILABILITY_BULK_UPDATED',
      entityType: 'EmployeeAvailability',
      entityId: targetEmployeeId,
      afterValue: { startDate: data.startDate, endDate: data.endDate, availabilityType: data.availabilityType, count: entries.length },
    });

    return sendSuccess(res, { count: entries.length, entries, impact }, 'Bulk availability updated');
  } catch (error) {
    return next(error);
  }
}

export async function updateMyPreferences(req, res, next) {
  try {
    const employeeId = req.params.employeeId || req.user.employeeId;
    if (!employeeId) throw new ValidationError('Employee record not associated with user');
    if (req.user.role === 'EMPLOYEE' && req.user.employeeId !== employeeId) {
      throw new ForbiddenError('Cannot edit another employee preferences');
    }

    const pref = await prisma.employeePreference.upsert({
      where: { employeeId },
      update: req.body,
      create: { employeeId, ...req.body },
    });

    await recordAudit({
      req,
      action: 'PREFERENCES_UPDATED',
      entityType: 'EmployeePreference',
      entityId: pref.id,
      afterValue: pref,
    });

    return sendSuccess(res, pref, 'Employee preferences updated');
  } catch (error) {
    return next(error);
  }
}

// LEAVE MANAGEMENT
export async function listLeaveRequests(req, res, next) {
  try {
    const { status, podId, employeeId } = req.query;

    const effectiveEmployeeId =
      req.user.role === 'EMPLOYEE' ? req.user.employeeId : employeeId ? String(employeeId) : undefined;

    const leaves = await prisma.leaveRequest.findMany({
      where: {
        ...(status ? { status: String(status) } : {}),
        ...(effectiveEmployeeId ? { employeeId: effectiveEmployeeId } : {}),
        ...(podId ? { employee: { podId: String(podId) } } : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            podId: true,
            leaveBalanceAnnual: true,
            leaveBalanceSick: true,
            leaveBalanceCompOff: true,
            pod: { select: { id: true, code: true, name: true } },
          },
        },
        reviewer: { select: { id: true, fullName: true, role: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });

    return sendSuccess(res, leaves);
  } catch (error) {
    return next(error);
  }
}

export async function previewLeaveImpact(req, res, next) {
  try {
    const employeeId = req.query.employeeId ? String(req.query.employeeId) : req.user.employeeId;
    const { startDate, endDate } = req.query;
    if (!employeeId || !startDate || !endDate) {
      throw new ValidationError('employeeId, startDate, and endDate are required');
    }
    const impact = await evaluateLeaveCoverageImpact({ employeeId, startDate: String(startDate), endDate: String(endDate) });
    return sendSuccess(res, impact);
  } catch (error) {
    return next(error);
  }
}

export async function submitLeaveRequest(req, res, next) {
  try {
    const data = req.body;
    const targetEmployeeId =
      req.user.role === 'EMPLOYEE' ? req.user.employeeId : data.employeeId || req.user.employeeId;

    if (!targetEmployeeId) {
      throw new ValidationError('Employee ID is required to submit a leave request');
    }

    const employee = await prisma.employee.findUnique({ where: { id: targetEmployeeId } });
    if (!employee) throw new NotFoundError('Employee');

    const start = parseUtcDateString(data.startDate);
    const end = parseUtcDateString(data.endDate);
    if (end < start) {
      throw new ValidationError('End date must be on or after start date');
    }

    const totalDays = diffDaysInclusive(start, end);

    // Check overlapping pending/approved leave
    const overlapping = await prisma.leaveRequest.findFirst({
      where: {
        employeeId: targetEmployeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
    });
    if (overlapping) {
      throw new ConflictError('An overlapping pending or approved leave request already exists for these dates');
    }

    const impact = await evaluateLeaveCoverageImpact({
      employeeId: targetEmployeeId,
      startDate: start,
      endDate: end,
    });

    const leave = await prisma.leaveRequest.create({
      data: {
        employeeId: targetEmployeeId,
        leaveType: data.leaveType,
        startDate: start,
        endDate: end,
        totalDays,
        reason: data.reason,
        status: 'PENDING',
        impactWarning: impact.impactWarning,
        impactDetails: impact,
      },
      include: {
        employee: { select: { id: true, employeeCode: true, fullName: true, podId: true } },
      },
    });

    await notifyRoles({
      roles: ['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'],
      podId: employee.podId,
      title: impact.impactWarning
        ? `Leave Impact Flagged: ${employee.employeeCode}`
        : `New Leave Request: ${employee.employeeCode}`,
      message: `${employee.fullName} requested ${data.leaveType} leave (${data.startDate} to ${data.endDate}). ${impact.message}`,
      type: 'LEAVE_SUBMITTED',
      relatedEntityType: 'LeaveRequest',
      relatedEntityId: leave.id,
      sendEmail: true,
    });

    await recordAudit({
      req,
      action: 'LEAVE_REQUEST_SUBMITTED',
      entityType: 'LeaveRequest',
      entityId: leave.id,
      afterValue: {
        employeeCode: employee.employeeCode,
        leaveType: data.leaveType,
        startDate: data.startDate,
        endDate: data.endDate,
        impactWarning: impact.impactWarning,
      },
    });

    return sendSuccess(res, leave, 'Leave request submitted for review', 201);
  } catch (error) {
    return next(error);
  }
}

export async function decideLeaveRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { decision, reviewerComment, confirmImpactOverride } = req.body;

    const existing = await prisma.leaveRequest.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!existing) throw new NotFoundError('LeaveRequest');

    if (existing.status !== 'PENDING') {
      throw new ValidationError(`Leave request has already been ${existing.status.toLowerCase()}`);
    }

    if (req.user.role === 'POD_LEAD' && existing.employee.podId !== req.user.podId) {
      throw new ForbiddenError('Pod Leads can only review leave requests for employees in their own pod');
    }

    // Re-evaluate live coverage impact at decision time
    const liveImpact = await evaluateLeaveCoverageImpact({
      employeeId: existing.employeeId,
      startDate: existing.startDate,
      endDate: existing.endDate,
    });

    if (decision === 'APPROVED' && liveImpact.impactWarning && !confirmImpactOverride) {
      return res.status(409).json({
        success: false,
        message:
          'Leave approval blocked pending review: approving this leave creates an operational coverage gap or conflicts with scheduled shifts.',
        error: {
          code: 'COVERAGE_IMPACT_WARNING',
          details: liveImpact,
        },
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const leave = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: decision,
          impactWarning: liveImpact.impactWarning,
          impactDetails: liveImpact,
          reviewerId: req.user.id,
          reviewerComment: reviewerComment || null,
          reviewedAt: new Date(),
        },
        include: {
          employee: { select: { id: true, employeeCode: true, fullName: true, userId: true } },
          reviewer: { select: { id: true, fullName: true, role: true } },
        },
      });

      if (decision === 'APPROVED') {
        const dates = enumerateDateRange(existing.startDate, existing.endDate);
        const availType = existing.leaveType === 'COMP_OFF' ? 'COMP_OFF' : 'APPROVED_LEAVE';

        for (const d of dates) {
          await tx.employeeAvailability.upsert({
            where: { employeeId_date: { employeeId: existing.employeeId, date: d } },
            update: {
              availabilityType: availType,
              reason: `Approved ${existing.leaveType}: ${existing.reason}`,
              source: 'LEAVE_APPROVED',
              createdById: req.user.id,
            },
            create: {
              employeeId: existing.employeeId,
              date: d,
              availabilityType: availType,
              reason: `Approved ${existing.leaveType}: ${existing.reason}`,
              source: 'LEAVE_APPROVED',
              createdById: req.user.id,
            },
          });
        }

        // Update employee leave balances
        if (existing.leaveType === 'ANNUAL') {
          await tx.employee.update({
            where: { id: existing.employeeId },
            data: { leaveBalanceAnnual: { decrement: existing.totalDays } },
          });
        } else if (existing.leaveType === 'SICK') {
          await tx.employee.update({
            where: { id: existing.employeeId },
            data: { leaveBalanceSick: { decrement: existing.totalDays } },
          });
        } else if (existing.leaveType === 'COMP_OFF') {
          await tx.employee.update({
            where: { id: existing.employeeId },
            data: { leaveBalanceCompOff: { decrement: existing.totalDays } },
          });
        }
      }

      return leave;
    });

    // Notify employee
    if (existing.employee.userId) {
      await createNotification({
        userId: existing.employee.userId,
        title: `Leave Request ${decision}`,
        message: `Your ${existing.leaveType} leave (${existing.startDate.toISOString().slice(0, 10)} to ${existing.endDate.toISOString().slice(0, 10)}) was ${decision.toLowerCase()}.${reviewerComment ? ` Comment: ${reviewerComment}` : ''}`,
        type: 'LEAVE_DECISION',
        relatedEntityType: 'LeaveRequest',
        relatedEntityId: updated.id,
        sendEmail: true,
      });
    }

    await recordAudit({
      req,
      action: `LEAVE_REQUEST_${decision}`,
      entityType: 'LeaveRequest',
      entityId: id,
      beforeValue: { status: existing.status },
      afterValue: { status: decision, reviewerComment, impactWarning: liveImpact.impactWarning },
    });

    return sendSuccess(
      res,
      { leave: updated, impact: liveImpact },
      `Leave request ${decision.toLowerCase()}`
    );
  } catch (error) {
    return next(error);
  }
}
