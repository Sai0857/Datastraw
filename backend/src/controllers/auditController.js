import { prisma } from '../config/database.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { sendSuccess } from '../utils/response.js';

export async function listAuditLogs(req, res, next) {
  try {
    const { page, limit, skip, take, search } = parsePagination(req.query);
    const { entityType, action } = req.query;

    const where = {
      ...(entityType ? { entityType: String(entityType) } : {}),
      ...(action ? { action: { contains: String(action), mode: 'insensitive' } } : {}),
      ...(search
        ? {
            OR: [
              { action: { contains: search, mode: 'insensitive' } },
              { entityType: { contains: search, mode: 'insensitive' } },
              { actorEmail: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, fullName: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
    ]);

    return sendSuccess(res, logs, 'Audit logs retrieved', 200, buildPaginationMeta(total, page, limit));
  } catch (error) {
    return next(error);
  }
}
