import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { parseUtcDateString } from '../utils/dateUtils.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

function parseMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function doShiftsOverlap(shiftA, shiftB) {
  if (!shiftA || !shiftB || shiftA.id === shiftB.id) return false;
  const startA = parseMinutes(shiftA.startTime);
  let endA = parseMinutes(shiftA.endTime);
  if (shiftA.isOvernight || endA <= startA) endA += 1440;

  const startB = parseMinutes(shiftB.startTime);
  let endB = parseMinutes(shiftB.endTime);
  if (shiftB.isOvernight || endB <= startB) endB += 1440;

  return startA < endB && startB < endA;
}

async function validateAssignmentEligibility({ employeeId, brandId, processId, shiftId, allocationPercent, isPrimary, excludeId = null }) {
  const [employee, brand, process] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        qualifiedProcesses: true,
        skills: true,
        assignments: {
          where: { isActive: true, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
          include: { shift: true, brand: true, process: true },
        },
      },
    }),
    prisma.brand.findUnique({
      where: { id: brandId },
      include: { brandProcesses: true },
    }),
    prisma.process.findUnique({
      where: { id: processId },
      include: { requiredSkills: true, defaultShift: true },
    }),
  ]);

  if (!employee) throw new NotFoundError('Employee');
  if (!brand) throw new NotFoundError('Brand');
  if (!process) throw new NotFoundError('Process');

  if (!['ACTIVE', 'PROBATION', 'ON_LEAVE'].includes(employee.employmentStatus)) {
    throw new ValidationError(`Employee ${employee.employeeCode} is ${employee.employmentStatus} and cannot receive assignments`);
  }

  if (brand.operationalStatus === 'INACTIVE') {
    throw new ValidationError(`Brand ${brand.name} is inactive and cannot receive assignments`);
  }

  if (!process.isActive) {
    throw new ValidationError(`Process ${process.name} is inactive`);
  }

  // Check duplicate active assignment
  const duplicate = employee.assignments.find(
    (a) => a.brandId === brandId && a.processId === processId
  );
  if (duplicate) {
    throw new ConflictError(
      `${employee.fullName} already has an active assignment for ${brand.name} — ${process.name}`
    );
  }

  // Skill & process qualification eligibility check
  const hasProcessQualification = employee.qualifiedProcesses.some((qp) => qp.processId === processId);
  const employeeSkillIds = new Set(employee.skills.map((s) => s.skillId));
  const hasAllRequiredSkills =
    process.requiredSkills.length === 0 ||
    process.requiredSkills.every((reqSkill) => employeeSkillIds.has(reqSkill.skillId));

  if (!hasProcessQualification && !hasAllRequiredSkills) {
    throw new ValidationError(
      `${employee.fullName} is not certified for ${process.name} and lacks its required skills`
    );
  }

  // Check incompatible overlapping shifts for primary concurrent allocations
  const resolvedShiftId = shiftId || process.defaultShiftId || employee.shiftPreferenceId;
  const resolvedShift = resolvedShiftId
    ? await prisma.shift.findUnique({ where: { id: resolvedShiftId } })
    : null;

  if (isPrimary && resolvedShift) {
    const incompatible = employee.assignments.find(
      (a) =>
        a.isPrimary &&
        a.brandId !== brandId &&
        a.shift &&
        doShiftsOverlap(a.shift, resolvedShift) &&
        a.allocationPercent + allocationPercent > 100
    );
    if (incompatible) {
      throw new ConflictError(
        `Incompatible overlapping primary shift with ${incompatible.brand.name} (${incompatible.shift.name}) exceeding 100% capacity`
      );
    }
  }

  // Check total allocation % ceiling (max 150% across primary + backup pool; warn if >100)
  const existingPrimaryPct = employee.assignments
    .filter((a) => a.isPrimary)
    .reduce((sum, a) => sum + a.allocationPercent, 0);

  if (isPrimary && existingPrimaryPct + allocationPercent > 120) {
    throw new ValidationError(
      `Primary allocation for ${employee.employeeCode} would reach ${existingPrimaryPct + allocationPercent}% (max 120%). Reduce allocation % or mark as backup.`
    );
  }

  return { employee, brand, process, skillEligible: true };
}

export async function listAssignments(req, res, next) {
  try {
    const { employeeId, brandId, processId, podId, isActive, isPrimary } = req.query;

    const where = {
      ...(employeeId ? { employeeId: String(employeeId) } : {}),
      ...(brandId ? { brandId: String(brandId) } : {}),
      ...(processId ? { processId: String(processId) } : {}),
      ...(isActive !== undefined ? { isActive: isActive === 'true' } : {}),
      ...(isPrimary !== undefined ? { isPrimary: isPrimary === 'true' } : {}),
      ...(podId ? { OR: [{ employee: { podId: String(podId) } }, { brand: { podId: String(podId) } }] } : {}),
    };

    const assignments = await prisma.employeeAssignment.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            employmentStatus: true,
            availabilityStatus: true,
            pod: { select: { id: true, code: true, name: true } },
            qualifiedProcesses: { select: { processId: true } },
          },
        },
        brand: {
          select: {
            id: true,
            brandCode: true,
            name: true,
            priority: true,
            pod: { select: { id: true, code: true, name: true } },
          },
        },
        process: { select: { id: true, code: true, name: true } },
        shift: { select: { id: true, code: true, name: true, startTime: true, endTime: true } },
      },
      orderBy: [{ brand: { brandCode: 'asc' } }, { isPrimary: 'desc' }, { employee: { employeeCode: 'asc' } }],
    });

    const matrix = assignments.map((item) => ({
      ...item,
      skillEligible: item.employee.qualifiedProcesses.some((qp) => qp.processId === item.processId),
    }));

    return sendSuccess(res, matrix);
  } catch (error) {
    return next(error);
  }
}

export async function createAssignment(req, res, next) {
  try {
    const data = req.body;
    const { brand } = await validateAssignmentEligibility({
      employeeId: data.employeeId,
      brandId: data.brandId,
      processId: data.processId,
      shiftId: data.shiftId,
      allocationPercent: data.allocationPercent,
      isPrimary: data.isPrimary,
    });

    if (req.user.role === 'POD_LEAD' && brand.podId && brand.podId !== req.user.podId) {
      throw new ForbiddenError('Pod Leads can only assign resources for brands within their pod');
    }

    // Ensure BrandProcess exists for this brand/process pair
    const existingBrandProcess = await prisma.brandProcess.findUnique({
      where: { brandId_processId: { brandId: data.brandId, processId: data.processId } },
    });

    const created = await prisma.$transaction(async (tx) => {
      if (!existingBrandProcess) {
        const proc = await tx.process.findUnique({ where: { id: data.processId } });
        await tx.brandProcess.create({
          data: {
            brandId: data.brandId,
            processId: data.processId,
            calendarRuleType: proc.defaultCalendarType,
            operatingDays: proc.operatingDays,
            minStaffing: proc.defaultMinStaffing,
            shiftId: data.shiftId || proc.defaultShiftId || null,
          },
        });
      }

      return tx.employeeAssignment.create({
        data: {
          employeeId: data.employeeId,
          brandId: data.brandId,
          processId: data.processId,
          shiftId: data.shiftId || null,
          startDate: data.startDate ? parseUtcDateString(data.startDate) : new Date(),
          endDate: data.endDate ? parseUtcDateString(data.endDate) : null,
          allocationPercent: data.allocationPercent,
          isPrimary: data.isPrimary,
          isActive: data.isActive,
          notes: data.notes || null,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, fullName: true } },
          brand: { select: { id: true, brandCode: true, name: true } },
          process: { select: { id: true, code: true, name: true } },
          shift: true,
        },
      });
    });

    await recordAudit({
      req,
      action: 'RESOURCE_ASSIGNMENT_CREATED',
      entityType: 'EmployeeAssignment',
      entityId: created.id,
      afterValue: {
        employee: created.employee.employeeCode,
        brand: created.brand.name,
        process: created.process.code,
        allocationPercent: created.allocationPercent,
      },
    });

    return sendSuccess(res, created, 'Resource assignment created', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateAssignment(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.employeeAssignment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Assignment');

    const data = req.body;
    const targetEmployeeId = data.employeeId || existing.employeeId;
    const targetBrandId = data.brandId || existing.brandId;
    const targetProcessId = data.processId || existing.processId;

    if (data.isActive !== false) {
      await validateAssignmentEligibility({
        employeeId: targetEmployeeId,
        brandId: targetBrandId,
        processId: targetProcessId,
        shiftId: data.shiftId !== undefined ? data.shiftId : existing.shiftId,
        allocationPercent: data.allocationPercent ?? existing.allocationPercent,
        isPrimary: data.isPrimary ?? existing.isPrimary,
        excludeId: id,
      });
    }

    const updated = await prisma.employeeAssignment.update({
      where: { id },
      data: {
        ...(data.shiftId !== undefined ? { shiftId: data.shiftId } : {}),
        ...(data.startDate ? { startDate: parseUtcDateString(data.startDate) } : {}),
        ...(data.endDate !== undefined ? { endDate: data.endDate ? parseUtcDateString(data.endDate) : null } : {}),
        ...(data.allocationPercent !== undefined ? { allocationPercent: data.allocationPercent } : {}),
        ...(data.isPrimary !== undefined ? { isPrimary: data.isPrimary } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
      },
      include: {
        employee: { select: { id: true, employeeCode: true, fullName: true } },
        brand: { select: { id: true, brandCode: true, name: true } },
        process: { select: { id: true, code: true, name: true } },
        shift: true,
      },
    });

    await recordAudit({
      req,
      action: 'RESOURCE_ASSIGNMENT_UPDATED',
      entityType: 'EmployeeAssignment',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });

    return sendSuccess(res, updated, 'Resource assignment updated');
  } catch (error) {
    return next(error);
  }
}

export async function deleteAssignment(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.employeeAssignment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Assignment');

    await prisma.employeeAssignment.delete({ where: { id } });

    await recordAudit({
      req,
      action: 'RESOURCE_ASSIGNMENT_DELETED',
      entityType: 'EmployeeAssignment',
      entityId: id,
      beforeValue: existing,
    });

    return sendSuccess(res, null, 'Resource assignment removed');
  } catch (error) {
    return next(error);
  }
}
