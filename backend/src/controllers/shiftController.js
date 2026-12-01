import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { NotFoundError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function listShifts(_req, res, next) {
  try {
    const shifts = await prisma.shift.findMany({ orderBy: { startTime: 'asc' } });
    return sendSuccess(res, shifts);
  } catch (error) {
    return next(error);
  }
}

export async function createShift(req, res, next) {
  try {
    const shift = await prisma.shift.create({ data: req.body });
    await recordAudit({ req, action: 'SHIFT_CREATED', entityType: 'Shift', entityId: shift.id, afterValue: shift });
    return sendSuccess(res, shift, 'Shift created', 201);
  } catch (error) {
    return next(error);
  }
}

export async function updateShift(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.shift.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Shift');
    const updated = await prisma.shift.update({ where: { id }, data: req.body });
    await recordAudit({
      req,
      action: 'SHIFT_UPDATED',
      entityType: 'Shift',
      entityId: id,
      beforeValue: existing,
      afterValue: updated,
    });
    return sendSuccess(res, updated, 'Shift updated');
  } catch (error) {
    return next(error);
  }
}
