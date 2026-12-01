import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { NotFoundError } from '../utils/errors.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { sendSuccess } from '../utils/response.js';

const brandIncludeSummary = {
  pod: { select: { id: true, code: true, name: true } },
  brandProcesses: {
    include: {
      process: { select: { id: true, code: true, name: true, defaultCalendarType: true } },
      shift: { select: { id: true, code: true, name: true, startTime: true, endTime: true } },
    },
  },
  assignments: {
    where: { isActive: true },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          availabilityStatus: true,
          employmentStatus: true,
        },
      },
      process: { select: { id: true, code: true, name: true } },
      shift: { select: { id: true, code: true, name: true } },
    },
  },
  coverageRules: { where: { isActive: true } },
};

async function generateNextBrandCode(tx) {
  const existing = await tx.brand.findMany({
    select: { brandCode: true },
    orderBy: { brandCode: 'desc' },
    take: 25,
  });
  let maxNum = 0;
  for (const row of existing) {
    const match = /^BRD-(\d+)$/i.exec(row.brandCode);
    if (match) {
      maxNum = Math.max(maxNum, Number.parseInt(match[1], 10));
    }
  }
  return `BRD-${String(maxNum + 1).padStart(3, '0')}`;
}

export async function listBrands(req, res, next) {
  try {
    const { page, limit, skip, take, search } = parsePagination(req.query);
    const { podId, operationalStatus, priority, calendarRuleType } = req.query;

    const where = {
      ...(podId ? { podId: String(podId) } : {}),
      ...(operationalStatus ? { operationalStatus: String(operationalStatus) } : {}),
      ...(priority ? { priority: String(priority) } : {}),
      ...(calendarRuleType ? { calendarRuleType: String(calendarRuleType) } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { brandCode: { contains: search, mode: 'insensitive' } },
              { clientContactName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.brand.count({ where }),
      prisma.brand.findMany({
        where,
        include: brandIncludeSummary,
        orderBy: { brandCode: 'asc' },
        skip,
        take,
      }),
    ]);

    const enriched = items.map((brand) => {
      const uniqueEmployees = [
        ...new Map(brand.assignments.map((a) => [a.employee.id, a.employee])).values(),
      ];
      const primaryCount = new Set(
        brand.assignments.filter((a) => a.isPrimary).map((a) => a.employeeId)
      ).size;

      return {
        ...brand,
        assignedEmployees: uniqueEmployees,
        assignedEmployeeCount: uniqueEmployees.length,
        primaryEmployeeCount: primaryCount,
      };
    });

    return sendSuccess(res, enriched, 'Brands retrieved', 200, buildPaginationMeta(total, page, limit));
  } catch (error) {
    return next(error);
  }
}

export async function getBrandById(req, res, next) {
  try {
    const { id } = req.params;
    const brand = await prisma.brand.findUnique({
      where: { id },
      include: {
        ...brandIncludeSummary,
        holidays: { orderBy: { date: 'asc' } },
        weeklyOffRules: { where: { isActive: true } },
        rosterAssignments: {
          include: {
            employee: { select: { id: true, employeeCode: true, fullName: true } },
            process: { select: { id: true, code: true, name: true } },
            shift: { select: { id: true, code: true, name: true, startTime: true, endTime: true } },
            roster: { select: { id: true, title: true, month: true, year: true, status: true } },
          },
          orderBy: { date: 'desc' },
          take: 120,
        },
        conflicts: {
          where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
    });

    if (!brand) throw new NotFoundError('Brand');
    return sendSuccess(res, brand);
  } catch (error) {
    return next(error);
  }
}

export async function createBrand(req, res, next) {
  try {
    const { processes: brandProcesses, ...data } = req.body;

    const created = await prisma.$transaction(async (tx) => {
      const brandCode = data.brandCode || (await generateNextBrandCode(tx));
      const brand = await tx.brand.create({
        data: {
          brandCode,
          name: data.name,
          description: data.description || null,
          clientContactName: data.clientContactName || null,
          clientContactEmail: data.clientContactEmail || null,
          clientContactPhone: data.clientContactPhone || null,
          operationalStatus: data.operationalStatus,
          podId: data.podId || null,
          calendarRuleType: data.calendarRuleType,
          operatingDays: data.operatingDays,
          priority: data.priority,
          minStaffingTotal: data.minStaffingTotal,
          isSingleResource: data.isSingleResource,
          rulesSummary: data.rulesSummary || null,
        },
      });

      if (brandProcesses?.length > 0) {
        await tx.brandProcess.createMany({
          data: brandProcesses.map((bp) => ({
            brandId: brand.id,
            processId: bp.processId,
            calendarRuleType: bp.calendarRuleType,
            operatingDays: bp.operatingDays,
            minStaffing: bp.minStaffing,
            shiftId: bp.shiftId || null,
            respectPublicHolidays: bp.respectPublicHolidays,
            isActive: bp.isActive ?? true,
            notes: bp.notes || null,
          })),
        });
      }

      return tx.brand.findUnique({ where: { id: brand.id }, include: brandIncludeSummary });
    });

    await recordAudit({
      req,
      action: 'BRAND_CREATED',
      entityType: 'Brand',
      entityId: created.id,
      afterValue: { brandCode: created.brandCode, name: created.name, priority: created.priority },
    });

    return sendSuccess(res, created, 'Brand created successfully', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateBrand(req, res, next) {
  try {
    const { id } = req.params;
    const { processes: brandProcesses, ...data } = req.body;

    const existing = await prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Brand');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.brand.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.clientContactName !== undefined ? { clientContactName: data.clientContactName } : {}),
          ...(data.clientContactEmail !== undefined ? { clientContactEmail: data.clientContactEmail || null } : {}),
          ...(data.clientContactPhone !== undefined ? { clientContactPhone: data.clientContactPhone } : {}),
          ...(data.operationalStatus !== undefined ? { operationalStatus: data.operationalStatus } : {}),
          ...(data.podId !== undefined ? { podId: data.podId } : {}),
          ...(data.calendarRuleType !== undefined ? { calendarRuleType: data.calendarRuleType } : {}),
          ...(data.operatingDays !== undefined ? { operatingDays: data.operatingDays } : {}),
          ...(data.priority !== undefined ? { priority: data.priority } : {}),
          ...(data.minStaffingTotal !== undefined ? { minStaffingTotal: data.minStaffingTotal } : {}),
          ...(data.isSingleResource !== undefined ? { isSingleResource: data.isSingleResource } : {}),
          ...(data.rulesSummary !== undefined ? { rulesSummary: data.rulesSummary } : {}),
        },
      });

      if (brandProcesses) {
        await tx.brandProcess.deleteMany({ where: { brandId: id } });
        if (brandProcesses.length > 0) {
          await tx.brandProcess.createMany({
            data: brandProcesses.map((bp) => ({
              brandId: id,
              processId: bp.processId,
              calendarRuleType: bp.calendarRuleType,
              operatingDays: bp.operatingDays,
              minStaffing: bp.minStaffing,
              shiftId: bp.shiftId || null,
              respectPublicHolidays: bp.respectPublicHolidays,
              isActive: bp.isActive ?? true,
              notes: bp.notes || null,
            })),
          });
        }
      }

      return tx.brand.findUnique({ where: { id }, include: brandIncludeSummary });
    });

    await recordAudit({
      req,
      action: 'BRAND_UPDATED',
      entityType: 'Brand',
      entityId: id,
      beforeValue: {
        operationalStatus: existing.operationalStatus,
        calendarRuleType: existing.calendarRuleType,
        minStaffingTotal: existing.minStaffingTotal,
      },
      afterValue: {
        operationalStatus: updated.operationalStatus,
        calendarRuleType: updated.calendarRuleType,
        minStaffingTotal: updated.minStaffingTotal,
      },
    });

    return sendSuccess(res, updated, 'Brand updated successfully');
  } catch (error) {
    return next(error);
  }
}

export async function updateBrandProcesses(req, res, next) {
  try {
    const { id } = req.params;
    const { processes: brandProcesses } = req.body;
    const existing = await prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Brand');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.brandProcess.deleteMany({ where: { brandId: id } });
      if (brandProcesses.length > 0) {
        await tx.brandProcess.createMany({
          data: brandProcesses.map((bp) => ({
            brandId: id,
            processId: bp.processId,
            calendarRuleType: bp.calendarRuleType,
            operatingDays: bp.operatingDays,
            minStaffing: bp.minStaffing,
            shiftId: bp.shiftId || null,
            respectPublicHolidays: bp.respectPublicHolidays,
            isActive: bp.isActive ?? true,
            notes: bp.notes || null,
          })),
        });
      }
      return tx.brand.findUnique({ where: { id }, include: brandIncludeSummary });
    });

    await recordAudit({
      req,
      action: 'BRAND_PROCESS_CALENDARS_UPDATED',
      entityType: 'Brand',
      entityId: id,
      afterValue: { processCount: brandProcesses.length },
    });

    return sendSuccess(res, updated, 'Brand process calendars updated');
  } catch (error) {
    return next(error);
  }
}

export async function deactivateBrand(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Brand');

    const updated = await prisma.brand.update({
      where: { id },
      data: { operationalStatus: 'INACTIVE' },
      include: brandIncludeSummary,
    });

    await recordAudit({
      req,
      action: 'BRAND_DEACTIVATED',
      entityType: 'Brand',
      entityId: id,
      beforeValue: { operationalStatus: existing.operationalStatus },
      afterValue: { operationalStatus: 'INACTIVE' },
    });

    return sendSuccess(res, updated, 'Brand deactivated');
  } catch (error) {
    return next(error);
  }
}
