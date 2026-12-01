import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { NotFoundError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function listPods(_req, res, next) {
  try {
    const pods = await prisma.pod.findMany({
      include: {
        podLead: { select: { id: true, employeeCode: true, fullName: true, email: true } },
        employees: {
          where: { employmentStatus: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE'] } },
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            availabilityStatus: true,
            assignments: { where: { isActive: true }, select: { allocationPercent: true, processId: true } },
          },
        },
        brands: {
          where: { operationalStatus: { not: 'INACTIVE' } },
          include: {
            brandProcesses: { where: { isActive: true }, include: { process: { select: { id: true, code: true, name: true } } } },
          },
        },
        rosters: {
          orderBy: [{ year: 'desc' }, { month: 'desc' }],
          take: 1,
          select: { id: true, title: true, month: true, year: true, status: true, coveragePercent: true, conflictCount: true },
        },
      },
      orderBy: { code: 'asc' },
    });

    const formatted = pods.map((pod) => {
      const avgWorkload =
        pod.employees.length > 0
          ? Math.round(
              pod.employees.reduce(
                (sum, e) => sum + e.assignments.reduce((s, a) => s + a.allocationPercent, 0),
                0
              ) / pod.employees.length
            )
          : 0;

      const availableCount = pod.employees.filter((e) => e.availabilityStatus === 'AVAILABLE').length;
      const processMap = new Map();
      for (const brand of pod.brands) {
        for (const bp of brand.brandProcesses) {
          processMap.set(bp.process.id, bp.process);
        }
      }

      return {
        id: pod.id,
        code: pod.code,
        name: pod.name,
        description: pod.description,
        status: pod.status,
        podLead: pod.podLead,
        employeeCount: pod.employees.length,
        availableEmployeeCount: availableCount,
        brandCount: pod.brands.length,
        assignedProcesses: [...processMap.values()],
        avgWorkloadPercent: avgWorkload,
        latestRoster: pod.rosters[0] || null,
        brands: pod.brands.map((b) => ({
          id: b.id,
          brandCode: b.brandCode,
          name: b.name,
          priority: b.priority,
          isSingleResource: b.isSingleResource,
        })),
      };
    });

    return sendSuccess(res, formatted);
  } catch (error) {
    return next(error);
  }
}

export async function getPodById(req, res, next) {
  try {
    const { id } = req.params;
    const pod = await prisma.pod.findUnique({
      where: { id },
      include: {
        podLead: { select: { id: true, employeeCode: true, fullName: true, email: true, designation: true } },
        employees: {
          include: {
            shiftPreference: true,
            qualifiedProcesses: { include: { process: true } },
            assignments: {
              where: { isActive: true },
              include: { brand: true, process: true },
            },
          },
          orderBy: { employeeCode: 'asc' },
        },
        brands: {
          include: {
            brandProcesses: { include: { process: true, shift: true } },
            assignments: {
              where: { isActive: true },
              include: { employee: { select: { id: true, employeeCode: true, fullName: true } }, process: true },
            },
          },
          orderBy: { brandCode: 'asc' },
        },
        rosters: {
          orderBy: [{ year: 'desc' }, { month: 'desc' }],
          take: 6,
        },
      },
    });

    if (!pod) throw new NotFoundError('Pod');

    const totalRequiredSlots = pod.brands.reduce(
      (sum, b) => sum + b.brandProcesses.reduce((s, bp) => s + bp.minStaffing, 0),
      0
    );
    const totalAssignedPrimary = pod.brands.reduce(
      (sum, b) => sum + b.assignments.filter((a) => a.isPrimary).length,
      0
    );

    return sendSuccess(res, {
      ...pod,
      stats: {
        memberCount: pod.employees.length,
        activeMembers: pod.employees.filter((e) => e.employmentStatus === 'ACTIVE').length,
        brandCount: pod.brands.length,
        totalRequiredSlots,
        totalAssignedPrimary,
        readinessRatio: totalRequiredSlots > 0 ? Math.min(100, Math.round((totalAssignedPrimary / totalRequiredSlots) * 100)) : 100,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createPod(req, res, next) {
  try {
    const { code, name, description, status, podLeadId } = req.body;
    const count = await prisma.pod.count();
    const resolvedCode = code || `POD-${String(count + 1).padStart(2, '0')}`;

    const pod = await prisma.pod.create({
      data: {
        code: resolvedCode.toUpperCase(),
        name,
        description: description || null,
        status,
        podLeadId: podLeadId || null,
      },
      include: { podLead: { select: { id: true, employeeCode: true, fullName: true } } },
    });

    await recordAudit({
      req,
      action: 'POD_CREATED',
      entityType: 'Pod',
      entityId: pod.id,
      afterValue: pod,
    });

    return sendSuccess(res, pod, 'Operational pod created', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updatePod(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.pod.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Pod');

    const updated = await prisma.pod.update({
      where: { id },
      data: req.body,
      include: { podLead: { select: { id: true, employeeCode: true, fullName: true } } },
    });

    await recordAudit({
      req,
      action: 'POD_UPDATED',
      entityType: 'Pod',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });

    return sendSuccess(res, updated, 'Operational pod updated');
  } catch (error) {
    return next(error);
  }
}
