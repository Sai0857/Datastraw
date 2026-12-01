import bcrypt from 'bcryptjs';
import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { parseUtcDateString } from '../utils/dateUtils.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { sendSuccess } from '../utils/response.js';

const employeeIncludeSummary = {
  pod: { select: { id: true, code: true, name: true } },
  podLead: { select: { id: true, employeeCode: true, fullName: true } },
  shiftPreference: { select: { id: true, code: true, name: true, startTime: true, endTime: true, colorHex: true } },
  skills: { include: { skill: true } },
  qualifiedProcesses: { include: { process: { select: { id: true, code: true, name: true } } } },
  assignments: {
    where: { isActive: true },
    include: {
      brand: { select: { id: true, brandCode: true, name: true, priority: true } },
      process: { select: { id: true, code: true, name: true } },
      shift: { select: { id: true, code: true, name: true, startTime: true, endTime: true } },
    },
  },
  preference: true,
  user: { select: { id: true, role: true, status: true, lastLoginAt: true } },
};

async function generateNextEmployeeCode(tx) {
  const existing = await tx.employee.findMany({
    select: { employeeCode: true },
    orderBy: { employeeCode: 'desc' },
    take: 25,
  });
  let maxNum = 0;
  for (const row of existing) {
    const match = /^EMP(\d+)$/i.exec(row.employeeCode);
    if (match) {
      maxNum = Math.max(maxNum, Number.parseInt(match[1], 10));
    }
  }
  return `EMP${String(maxNum + 1).padStart(3, '0')}`;
}

export async function listEmployees(req, res, next) {
  try {
    const { page, limit, skip, take, search } = parsePagination(req.query);
    const { podId, brandId, processId, employmentStatus, availabilityStatus } = req.query;

    const effectivePodId =
      podId || (req.user.role === 'POD_LEAD' || req.user.role === 'TEAM_LEADER' ? req.query.scope === 'pod' ? req.user.podId : undefined : undefined);

    const where = {
      ...(effectivePodId ? { podId: String(effectivePodId) } : {}),
      ...(employmentStatus ? { employmentStatus: String(employmentStatus) } : {}),
      ...(availabilityStatus ? { availabilityStatus: String(availabilityStatus) } : {}),
      ...(brandId
        ? {
            assignments: {
              some: { brandId: String(brandId), isActive: true },
            },
          }
        : {}),
      ...(processId
        ? {
            OR: [
              { assignments: { some: { processId: String(processId), isActive: true } } },
              { qualifiedProcesses: { some: { processId: String(processId) } } },
            ],
          }
        : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { employeeCode: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { designation: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.employee.count({ where }),
      prisma.employee.findMany({
        where,
        include: employeeIncludeSummary,
        orderBy: { employeeCode: 'asc' },
        skip,
        take,
      }),
    ]);

    const enriched = items.map((emp) => {
      const totalAllocationPercent = emp.assignments.reduce((sum, a) => sum + a.allocationPercent, 0);
      const uniqueBrands = [...new Map(emp.assignments.map((a) => [a.brand.id, a.brand])).values()];
      return {
        ...emp,
        totalAllocationPercent,
        assignedBrands: uniqueBrands,
      };
    });

    return sendSuccess(res, enriched, 'Employees retrieved', 200, buildPaginationMeta(total, page, limit));
  } catch (error) {
    return next(error);
  }
}

export async function getEmployeeById(req, res, next) {
  try {
    const { id } = req.params;

    if (req.user.role === 'EMPLOYEE' && req.user.employeeId !== id) {
      throw new ForbiddenError('Employees may only view their own full profile');
    }

    const employee = await prisma.employee.findUnique({
      where: { id },
      include: {
        ...employeeIncludeSummary,
        weeklyOffRules: { where: { isActive: true } },
        leaveRequests: { orderBy: { createdAt: 'desc' }, take: 15 },
        availability: { orderBy: { date: 'desc' }, take: 60 },
        rosterAssignments: {
          include: {
            roster: { select: { id: true, title: true, month: true, year: true, status: true } },
            brand: { select: { id: true, brandCode: true, name: true } },
            process: { select: { id: true, code: true, name: true } },
            shift: { select: { id: true, code: true, name: true, startTime: true, endTime: true } },
          },
          orderBy: { date: 'desc' },
          take: 90,
        },
      },
    });

    if (!employee) throw new NotFoundError('Employee');

    const totalAllocationPercent = employee.assignments.reduce((sum, a) => sum + a.allocationPercent, 0);
    const workingDaysCount = employee.rosterAssignments.filter((ra) => ra.status === 'WORKING').length;
    const offDaysCount = employee.rosterAssignments.filter((ra) => ra.status === 'WEEKLY_OFF').length;
    const leaveDaysCount = employee.rosterAssignments.filter((ra) =>
      ['APPROVED_LEAVE', 'PLANNED_LEAVE', 'COMP_OFF'].includes(ra.status)
    ).length;

    return sendSuccess(res, {
      ...employee,
      workloadSummary: {
        totalAllocationPercent,
        activeBrandsCount: new Set(employee.assignments.map((a) => a.brandId)).size,
        activeProcessesCount: new Set(employee.assignments.map((a) => a.processId)).size,
        recentWorkingDays: workingDaysCount,
        recentWeeklyOffs: offDaysCount,
        recentLeaveDays: leaveDaysCount,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createEmployee(req, res, next) {
  try {
    const data = req.body;

    const existingEmail = await prisma.employee.findUnique({ where: { email: data.email } });
    if (existingEmail) {
      throw new ConflictError(`An employee with email ${data.email} already exists`);
    }

    const created = await prisma.$transaction(async (tx) => {
      const employeeCode = data.employeeCode || (await generateNextEmployeeCode(tx));

      let userId = null;
      if (data.createUserAccount) {
        const existingUser = await tx.user.findUnique({ where: { email: data.email } });
        if (existingUser) {
          userId = existingUser.id;
        } else {
          const passwordHash = await bcrypt.hash(data.initialPassword, 10);
          const user = await tx.user.create({
            data: {
              email: data.email,
              passwordHash,
              fullName: data.fullName,
              role: data.userRole,
              status: data.employmentStatus === 'INACTIVE' || data.employmentStatus === 'TERMINATED' ? 'INACTIVE' : 'ACTIVE',
            },
          });
          userId = user.id;
        }
      }

      const employee = await tx.employee.create({
        data: {
          employeeCode,
          userId,
          fullName: data.fullName,
          email: data.email,
          phone: data.phone || null,
          profileImage: data.profileImage || null,
          department: data.department,
          designation: data.designation,
          podId: data.podId || null,
          podLeadId: data.podLeadId || null,
          joiningDate: data.joiningDate ? parseUtcDateString(data.joiningDate) : new Date(),
          employmentStatus: data.employmentStatus,
          workingHoursPerDay: data.workingHoursPerDay,
          maxWeeklyHours: data.maxWeeklyHours,
          shiftPreferenceId: data.shiftPreferenceId || null,
          weeklyOffPattern: data.weeklyOffPattern,
          availabilityStatus: data.availabilityStatus,
          calendarRuleType: data.calendarRuleType,
          operatingDays: data.operatingDays,
        },
      });

      if (data.skillIds.length > 0) {
        await tx.employeeSkill.createMany({
          data: data.skillIds.map((skillId) => ({
            employeeId: employee.id,
            skillId,
            proficiencyLevel: 4,
          })),
        });
      }

      if (data.qualifiedProcessIds.length > 0) {
        await tx.employeeQualifiedProcess.createMany({
          data: data.qualifiedProcessIds.map((processId, idx) => ({
            employeeId: employee.id,
            processId,
            isPrimary: idx === 0,
          })),
        });
      }

      await tx.employeePreference.create({
        data: {
          employeeId: employee.id,
          preferredShiftId: data.shiftPreferenceId || null,
          preferredOffDays: data.preferredOffDays,
        },
      });

      await tx.weeklyOffRule.create({
        data: {
          employeeId: employee.id,
          podId: data.podId || null,
          ruleName: `${employeeCode} Weekly Off Rule`,
          patternType: data.weeklyOffPattern,
          offDays: data.preferredOffDays,
        },
      });

      return tx.employee.findUnique({ where: { id: employee.id }, include: employeeIncludeSummary });
    });

    await recordAudit({
      req,
      action: 'EMPLOYEE_CREATED',
      entityType: 'Employee',
      entityId: created.id,
      afterValue: { employeeCode: created.employeeCode, fullName: created.fullName, email: created.email },
    });

    return sendSuccess(res, created, 'Employee created successfully', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateEmployee(req, res, next) {
  try {
    const { id } = req.params;
    const data = req.body;

    const existing = await prisma.employee.findUnique({
      where: { id },
      include: { skills: true, qualifiedProcesses: true, preference: true },
    });
    if (!existing) throw new NotFoundError('Employee');

    if (req.user.role === 'POD_LEAD' && existing.podId !== req.user.podId) {
      throw new ForbiddenError('Pod Leads can only edit employees within their own pod');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id },
        data: {
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.profileImage !== undefined ? { profileImage: data.profileImage } : {}),
          ...(data.department !== undefined ? { department: data.department } : {}),
          ...(data.designation !== undefined ? { designation: data.designation } : {}),
          ...(data.podId !== undefined ? { podId: data.podId } : {}),
          ...(data.podLeadId !== undefined ? { podLeadId: data.podLeadId } : {}),
          ...(data.joiningDate ? { joiningDate: parseUtcDateString(data.joiningDate) } : {}),
          ...(data.employmentStatus !== undefined ? { employmentStatus: data.employmentStatus } : {}),
          ...(data.workingHoursPerDay !== undefined ? { workingHoursPerDay: data.workingHoursPerDay } : {}),
          ...(data.maxWeeklyHours !== undefined ? { maxWeeklyHours: data.maxWeeklyHours } : {}),
          ...(data.shiftPreferenceId !== undefined ? { shiftPreferenceId: data.shiftPreferenceId } : {}),
          ...(data.weeklyOffPattern !== undefined ? { weeklyOffPattern: data.weeklyOffPattern } : {}),
          ...(data.availabilityStatus !== undefined ? { availabilityStatus: data.availabilityStatus } : {}),
          ...(data.calendarRuleType !== undefined ? { calendarRuleType: data.calendarRuleType } : {}),
          ...(data.operatingDays !== undefined ? { operatingDays: data.operatingDays } : {}),
        },
      });

      if (data.skillIds) {
        await tx.employeeSkill.deleteMany({ where: { employeeId: id } });
        if (data.skillIds.length > 0) {
          await tx.employeeSkill.createMany({
            data: data.skillIds.map((skillId) => ({ employeeId: id, skillId, proficiencyLevel: 4 })),
          });
        }
      }

      if (data.qualifiedProcessIds) {
        await tx.employeeQualifiedProcess.deleteMany({ where: { employeeId: id } });
        if (data.qualifiedProcessIds.length > 0) {
          await tx.employeeQualifiedProcess.createMany({
            data: data.qualifiedProcessIds.map((processId, idx) => ({
              employeeId: id,
              processId,
              isPrimary: idx === 0,
            })),
          });
        }
      }

      if (data.preferredOffDays || data.shiftPreferenceId !== undefined) {
        await tx.employeePreference.upsert({
          where: { employeeId: id },
          update: {
            ...(data.preferredOffDays ? { preferredOffDays: data.preferredOffDays } : {}),
            ...(data.shiftPreferenceId !== undefined ? { preferredShiftId: data.shiftPreferenceId } : {}),
          },
          create: {
            employeeId: id,
            preferredOffDays: data.preferredOffDays || [0],
            preferredShiftId: data.shiftPreferenceId || null,
          },
        });
      }

      if (data.preferredOffDays || data.weeklyOffPattern) {
        const activeRule = await tx.weeklyOffRule.findFirst({ where: { employeeId: id, isActive: true } });
        if (activeRule) {
          await tx.weeklyOffRule.update({
            where: { id: activeRule.id },
            data: {
              ...(data.weeklyOffPattern ? { patternType: data.weeklyOffPattern } : {}),
              ...(data.preferredOffDays ? { offDays: data.preferredOffDays } : {}),
            },
          });
        }
      }

      if (existing.userId && (data.fullName || data.userRole)) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(data.fullName ? { fullName: data.fullName } : {}),
            ...(data.userRole && req.user.role === 'SUPER_ADMIN' ? { role: data.userRole } : {}),
          },
        });
      }

      return tx.employee.findUnique({ where: { id }, include: employeeIncludeSummary });
    });

    await recordAudit({
      req,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'Employee',
      entityId: id,
      beforeValue: {
        fullName: existing.fullName,
        podId: existing.podId,
        employmentStatus: existing.employmentStatus,
        availabilityStatus: existing.availabilityStatus,
      },
      afterValue: {
        fullName: updated.fullName,
        podId: updated.podId,
        employmentStatus: updated.employmentStatus,
        availabilityStatus: updated.availabilityStatus,
      },
    });

    return sendSuccess(res, updated, 'Employee updated successfully');
  } catch (error) {
    return next(error);
  }
}

export async function deactivateEmployee(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Employee');

    const updated = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.update({
        where: { id },
        data: {
          employmentStatus: 'INACTIVE',
          availabilityStatus: 'UNAVAILABLE',
        },
        include: employeeIncludeSummary,
      });

      await tx.employeeAssignment.updateMany({
        where: { employeeId: id, isActive: true },
        data: { isActive: false, endDate: new Date() },
      });

      if (existing.userId) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { status: 'INACTIVE' },
        });
      }

      return emp;
    });

    await recordAudit({
      req,
      action: 'EMPLOYEE_DEACTIVATED',
      entityType: 'Employee',
      entityId: id,
      beforeValue: { employmentStatus: existing.employmentStatus },
      afterValue: { employmentStatus: 'INACTIVE' },
    });

    return sendSuccess(res, updated, 'Employee deactivated and active assignments closed');
  } catch (error) {
    return next(error);
  }
}

export async function deleteEmployee(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Employee');

    const [rosterHistoryCount, leaveHistoryCount, conflictHistoryCount] = await Promise.all([
      prisma.rosterAssignment.count({ where: { employeeId: id } }),
      prisma.leaveRequest.count({ where: { employeeId: id } }),
      prisma.rosterConflict.count({ where: { employeeId: id } }),
    ]);

    if (rosterHistoryCount > 0 || leaveHistoryCount > 0 || conflictHistoryCount > 0) {
      throw new ConflictError(
        'Cannot permanently delete an employee with historical roster, leave, or conflict records. Deactivate the employee instead.',
        { rosterHistoryCount, leaveHistoryCount, conflictHistoryCount }
      );
    }

    await prisma.employee.delete({ where: { id } });

    await recordAudit({
      req,
      action: 'EMPLOYEE_DELETED',
      entityType: 'Employee',
      entityId: id,
      beforeValue: { employeeCode: existing.employeeCode, fullName: existing.fullName },
    });

    return sendSuccess(res, null, 'Employee permanently deleted');
  } catch (error) {
    return next(error);
  }
}

export async function getEmployeeWorkload(req, res, next) {
  try {
    const { id } = req.params;
    const employee = await prisma.employee.findUnique({
      where: { id },
      include: {
        assignments: {
          where: { isActive: true },
          include: { brand: true, process: true, shift: true },
        },
      },
    });
    if (!employee) throw new NotFoundError('Employee');

    const totalAllocationPercent = employee.assignments.reduce((sum, a) => sum + a.allocationPercent, 0);
    const monthlyBreakdown = await prisma.rosterAssignment.groupBy({
      by: ['status'],
      where: { employeeId: id },
      _count: { id: true },
    });

    return sendSuccess(res, {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      totalAllocationPercent,
      isOverAllocated: totalAllocationPercent > 100,
      assignments: employee.assignments,
      rosterStatusBreakdown: monthlyBreakdown,
    });
  } catch (error) {
    return next(error);
  }
}

export async function uploadEmployeePhoto(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Employee');

    if (req.user.role === 'EMPLOYEE' && req.user.employeeId !== id) {
      throw new ForbiddenError('Employees may only update their own profile photo');
    }

    if (!req.file) {
      return next(new ForbiddenError('No valid image file uploaded'));
    }

    const profileImage = `/uploads/${req.file.filename}`;
    const updated = await prisma.employee.update({
      where: { id },
      data: { profileImage },
      select: { id: true, employeeCode: true, profileImage: true },
    });

    await recordAudit({
      req,
      action: 'EMPLOYEE_PHOTO_UPDATED',
      entityType: 'Employee',
      entityId: id,
      afterValue: { profileImage },
    });

    return sendSuccess(res, updated, 'Profile photo uploaded');
  } catch (error) {
    return next(error);
  }
}
