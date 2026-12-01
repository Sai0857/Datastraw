import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { NotFoundError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function listProcesses(_req, res, next) {
  try {
    const processes = await prisma.process.findMany({
      include: {
        defaultShift: true,
        requiredSkills: { include: { skill: true } },
        brandProcesses: {
          where: { isActive: true },
          include: { brand: { select: { id: true, brandCode: true, name: true, operationalStatus: true } } },
        },
        qualifiedEmployees: {
          include: { employee: { select: { id: true, employeeCode: true, fullName: true, employmentStatus: true } } },
        },
        _count: {
          select: { assignments: { where: { isActive: true } } },
        },
      },
      orderBy: { code: 'asc' },
    });

    return sendSuccess(res, processes);
  } catch (error) {
    return next(error);
  }
}

export async function getProcessById(req, res, next) {
  try {
    const { id } = req.params;
    const process = await prisma.process.findUnique({
      where: { id },
      include: {
        defaultShift: true,
        requiredSkills: { include: { skill: true } },
        brandProcesses: { include: { brand: true, shift: true } },
        qualifiedEmployees: {
          include: {
            employee: {
              include: { pod: { select: { id: true, name: true, code: true } } },
            },
          },
        },
        assignments: {
          where: { isActive: true },
          include: { employee: true, brand: true, shift: true },
        },
      },
    });
    if (!process) throw new NotFoundError('Process');
    return sendSuccess(res, process);
  } catch (error) {
    return next(error);
  }
}

export async function createProcess(req, res, next) {
  try {
    const { requiredSkillIds, ...data } = req.body;
    const created = await prisma.$transaction(async (tx) => {
      const proc = await tx.process.create({ data });
      if (requiredSkillIds?.length > 0) {
        await tx.processRequiredSkill.createMany({
          data: requiredSkillIds.map((skillId) => ({
            processId: proc.id,
            skillId,
            minimumLevel: 2,
          })),
        });
      }
      return tx.process.findUnique({
        where: { id: proc.id },
        include: { defaultShift: true, requiredSkills: { include: { skill: true } } },
      });
    });

    await recordAudit({
      req,
      action: 'PROCESS_CREATED',
      entityType: 'Process',
      entityId: created.id,
      afterValue: created,
    });

    return sendSuccess(res, created, 'Process created successfully', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateProcess(req, res, next) {
  try {
    const { id } = req.params;
    const { requiredSkillIds, ...data } = req.body;
    const existing = await prisma.process.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Process');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.process.update({ where: { id }, data });
      if (requiredSkillIds) {
        await tx.processRequiredSkill.deleteMany({ where: { processId: id } });
        if (requiredSkillIds.length > 0) {
          await tx.processRequiredSkill.createMany({
            data: requiredSkillIds.map((skillId) => ({
              processId: id,
              skillId,
              minimumLevel: 2,
            })),
          });
        }
      }
      return tx.process.findUnique({
        where: { id },
        include: { defaultShift: true, requiredSkills: { include: { skill: true } } },
      });
    });

    await recordAudit({
      req,
      action: 'PROCESS_UPDATED',
      entityType: 'Process',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });

    return sendSuccess(res, updated, 'Process updated successfully');
  } catch (error) {
    return next(error);
  }
}

export async function listSkills(_req, res, next) {
  try {
    const skills = await prisma.skill.findMany({ orderBy: { name: 'asc' } });
    return sendSuccess(res, skills);
  } catch (error) {
    return next(error);
  }
}
