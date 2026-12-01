import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { evaluateBrandProcessDayOperating } from '../services/calendarService.js';
import { getMonthDates, parseUtcDateString } from '../utils/dateUtils.js';
import { NotFoundError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

// HOLIDAYS
export async function listHolidays(req, res, next) {
  try {
    const { year, month, holidayType, brandId } = req.query;
    let dateFilter;
    if (year && month) {
      const y = Number(year);
      const m = Number(month);
      const dates = getMonthDates(y, m);
      dateFilter = { gte: dates[0], lte: dates[dates.length - 1] };
    } else if (year) {
      const y = Number(year);
      dateFilter = {
        gte: new Date(Date.UTC(y, 0, 1)),
        lte: new Date(Date.UTC(y, 11, 31)),
      };
    }

    const holidays = await prisma.holiday.findMany({
      where: {
        ...(dateFilter ? { date: dateFilter } : {}),
        ...(holidayType ? { holidayType: String(holidayType) } : {}),
        ...(brandId ? { brandId: String(brandId) } : {}),
      },
      include: { brand: { select: { id: true, brandCode: true, name: true } } },
      orderBy: { date: 'asc' },
    });

    return sendSuccess(res, holidays);
  } catch (error) {
    return next(error);
  }
}

export async function createHoliday(req, res, next) {
  try {
    const data = req.body;
    const holiday = await prisma.holiday.create({
      data: {
        ...data,
        date: parseUtcDateString(data.date),
        brandId: data.brandId || null,
      },
      include: { brand: { select: { id: true, brandCode: true, name: true } } },
    });

    await recordAudit({
      req,
      action: 'HOLIDAY_CREATED',
      entityType: 'Holiday',
      entityId: holiday.id,
      afterValue: holiday,
    });

    return sendSuccess(res, holiday, 'Holiday created', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateHoliday(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.holiday.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Holiday');

    const updated = await prisma.holiday.update({
      where: { id },
      data: {
        ...req.body,
        ...(req.body.date ? { date: parseUtcDateString(req.body.date) } : {}),
      },
      include: { brand: { select: { id: true, brandCode: true, name: true } } },
    });

    await recordAudit({
      req,
      action: 'HOLIDAY_UPDATED',
      entityType: 'Holiday',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });

    return sendSuccess(res, updated, 'Holiday updated');
  } catch (error) {
    return next(error);
  }
}

export async function deleteHoliday(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.holiday.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Holiday');
    await prisma.holiday.delete({ where: { id } });
    await recordAudit({ req, action: 'HOLIDAY_DELETED', entityType: 'Holiday', entityId: id, beforeValue: existing });
    return sendSuccess(res, null, 'Holiday deleted');
  } catch (error) {
    return next(error);
  }
}

// WEEKLY OFF RULES
export async function listWeeklyOffRules(req, res, next) {
  try {
    const { employeeId, podId, brandId } = req.query;
    const rules = await prisma.weeklyOffRule.findMany({
      where: {
        ...(employeeId ? { employeeId: String(employeeId) } : {}),
        ...(podId ? { podId: String(podId) } : {}),
        ...(brandId ? { brandId: String(brandId) } : {}),
      },
      include: {
        employee: { select: { id: true, employeeCode: true, fullName: true, podId: true } },
        pod: { select: { id: true, code: true, name: true } },
        brand: { select: { id: true, brandCode: true, name: true } },
      },
      orderBy: [{ employee: { employeeCode: 'asc' } }, { createdAt: 'desc' }],
    });
    return sendSuccess(res, rules);
  } catch (error) {
    return next(error);
  }
}

export async function createWeeklyOffRule(req, res, next) {
  try {
    const data = req.body;
    const rule = await prisma.$transaction(async (tx) => {
      if (data.employeeId) {
        await tx.weeklyOffRule.updateMany({
          where: { employeeId: data.employeeId, isActive: true },
          data: { isActive: false },
        });
        await tx.employee.update({
          where: { id: data.employeeId },
          data: { weeklyOffPattern: data.patternType },
        });
        await tx.employeePreference.upsert({
          where: { employeeId: data.employeeId },
          update: { preferredOffDays: data.offDays },
          create: { employeeId: data.employeeId, preferredOffDays: data.offDays },
        });
      }

      return tx.weeklyOffRule.create({
        data: {
          employeeId: data.employeeId || null,
          podId: data.podId || null,
          brandId: data.brandId || null,
          ruleName: data.ruleName,
          patternType: data.patternType,
          offDays: data.offDays,
          rotationalOffset: data.rotationalOffset,
          maxConsecutiveWorkDays: data.maxConsecutiveWorkDays,
          minWeeklyOffsPerMonth: data.minWeeklyOffsPerMonth,
          effectiveFrom: data.effectiveFrom ? parseUtcDateString(data.effectiveFrom) : new Date(),
          effectiveTo: data.effectiveTo ? parseUtcDateString(data.effectiveTo) : null,
          isActive: data.isActive,
        },
        include: {
          employee: { select: { id: true, employeeCode: true, fullName: true } },
          pod: { select: { id: true, code: true, name: true } },
        },
      });
    });

    await recordAudit({
      req,
      action: 'WEEKLY_OFF_RULE_CREATED',
      entityType: 'WeeklyOffRule',
      entityId: rule.id,
      afterValue: rule,
    });

    return sendSuccess(res, rule, 'Weekly-off rule saved', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateWeeklyOffRule(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.weeklyOffRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('WeeklyOffRule');

    const data = req.body;
    const updated = await prisma.$transaction(async (tx) => {
      const rule = await tx.weeklyOffRule.update({
        where: { id },
        data: {
          ...data,
          ...(data.effectiveFrom ? { effectiveFrom: parseUtcDateString(data.effectiveFrom) } : {}),
          ...(data.effectiveTo !== undefined
            ? { effectiveTo: data.effectiveTo ? parseUtcDateString(data.effectiveTo) : null }
            : {}),
        },
      });

      if (rule.employeeId && (data.offDays || data.patternType)) {
        await tx.employee.update({
          where: { id: rule.employeeId },
          data: { ...(data.patternType ? { weeklyOffPattern: data.patternType } : {}) },
        });
        if (data.offDays) {
          await tx.employeePreference.upsert({
            where: { employeeId: rule.employeeId },
            update: { preferredOffDays: data.offDays },
            create: { employeeId: rule.employeeId, preferredOffDays: data.offDays },
          });
        }
      }

      return rule;
    });

    await recordAudit({
      req,
      action: 'WEEKLY_OFF_RULE_UPDATED',
      entityType: 'WeeklyOffRule',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });

    return sendSuccess(res, updated, 'Weekly-off rule updated');
  } catch (error) {
    return next(error);
  }
}

// COVERAGE RULES & BRAND CALENDAR PREVIEW
export async function listCoverageRules(req, res, next) {
  try {
    const { brandId, processId, isActive } = req.query;
    const rules = await prisma.coverageRule.findMany({
      where: {
        ...(brandId ? { brandId: String(brandId) } : {}),
        ...(processId ? { processId: String(processId) } : {}),
        ...(isActive !== undefined ? { isActive: isActive === 'true' } : {}),
      },
      include: {
        brand: { select: { id: true, brandCode: true, name: true, podId: true } },
        process: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ effectiveDate: 'asc' }, { brand: { brandCode: 'asc' } }],
    });
    return sendSuccess(res, rules);
  } catch (error) {
    return next(error);
  }
}

export async function createCoverageRule(req, res, next) {
  try {
    const data = req.body;
    const rule = await prisma.coverageRule.create({
      data: {
        ...data,
        processId: data.processId || null,
        effectiveDate: data.effectiveDate ? parseUtcDateString(data.effectiveDate) : null,
      },
      include: {
        brand: { select: { id: true, brandCode: true, name: true } },
        process: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAudit({
      req,
      action: 'COVERAGE_RULE_CREATED',
      entityType: 'CoverageRule',
      entityId: rule.id,
      afterValue: rule,
    });

    return sendSuccess(res, rule, 'Coverage rule created', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateCoverageRule(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.coverageRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('CoverageRule');

    const updated = await prisma.coverageRule.update({
      where: { id },
      data: {
        ...req.body,
        ...(req.body.effectiveDate !== undefined
          ? { effectiveDate: req.body.effectiveDate ? parseUtcDateString(req.body.effectiveDate) : null }
          : {}),
      },
      include: {
        brand: { select: { id: true, brandCode: true, name: true } },
        process: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAudit({
      req,
      action: 'COVERAGE_RULE_UPDATED',
      entityType: 'CoverageRule',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });

    return sendSuccess(res, updated, 'Coverage rule updated');
  } catch (error) {
    return next(error);
  }
}

export async function deleteCoverageRule(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.coverageRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('CoverageRule');
    await prisma.coverageRule.delete({ where: { id } });
    await recordAudit({ req, action: 'COVERAGE_RULE_DELETED', entityType: 'CoverageRule', entityId: id, beforeValue: existing });
    return sendSuccess(res, null, 'Coverage rule deleted');
  } catch (error) {
    return next(error);
  }
}

export async function getMonthlyCoveragePreview(req, res, next) {
  try {
    const year = Number(req.query.year || 2026);
    const month = Number(req.query.month || 12);
    const podId = req.query.podId ? String(req.query.podId) : null;

    const dates = getMonthDates(year, month);
    const [brands, holidays] = await Promise.all([
      prisma.brand.findMany({
        where: { operationalStatus: 'ACTIVE', ...(podId ? { podId } : {}) },
        include: {
          pod: { select: { id: true, code: true, name: true } },
          brandProcesses: { where: { isActive: true }, include: { process: true, shift: true } },
          coverageRules: { where: { isActive: true } },
          assignments: { where: { isActive: true }, include: { employee: true } },
        },
        orderBy: { brandCode: 'asc' },
      }),
      prisma.holiday.findMany({
        where: { date: { gte: dates[0], lte: dates[dates.length - 1] } },
      }),
    ]);

    const matrix = brands.map((brand) => {
      const processRows = brand.brandProcesses.map((bp) => {
        const assignedEmployeesCount = brand.assignments.filter((a) => a.processId === bp.processId).length;
        const days = dates.map((d) => {
          const evalDay = evaluateBrandProcessDayOperating({
            brand,
            brandProcess: bp,
            process: bp.process,
            date: d,
            holidays,
            coverageRules: brand.coverageRules,
          });
          return {
            date: d.toISOString().slice(0, 10),
            ...evalDay,
          };
        });
        return {
          processId: bp.processId,
          processCode: bp.process.code,
          processName: bp.process.name,
          calendarRuleType: bp.calendarRuleType,
          minStaffing: bp.minStaffing,
          assignedEmployeesCount,
          days,
        };
      });

      return {
        brandId: brand.id,
        brandCode: brand.brandCode,
        brandName: brand.name,
        pod: brand.pod,
        priority: brand.priority,
        calendarRuleType: brand.calendarRuleType,
        isSingleResource: brand.isSingleResource,
        processes: processRows,
      };
    });

    return sendSuccess(res, {
      year,
      month,
      dates: dates.map((d) => d.toISOString().slice(0, 10)),
      holidays,
      brands: matrix,
    });
  } catch (error) {
    return next(error);
  }
}
