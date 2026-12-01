import { prisma } from '../config/database.js';

export async function recordAudit({
  req = null,
  actor = null,
  action,
  entityType,
  entityId = null,
  beforeValue = null,
  afterValue = null,
}) {
  try {
    const resolvedActor = actor || req?.user || null;
    await prisma.auditLog.create({
      data: {
        actorId: resolvedActor?.id || null,
        actorEmail: resolvedActor?.email || null,
        actorRole: resolvedActor?.role || null,
        action,
        entityType,
        entityId: entityId ? String(entityId) : null,
        beforeValue: beforeValue ?? undefined,
        afterValue: afterValue ?? undefined,
        ipAddress: req?.ip || null,
        userAgent: req?.get?.('user-agent')?.slice(0, 240) || null,
      },
    });
  } catch (error) {
    console.error('[audit] Failed to persist audit log:', error?.message || error);
  }
}
