import { prisma } from '../config/database.js';
import { recordAudit } from '../services/auditService.js';
import { validateRosterSchedule } from '../services/conflictDetectionService.js';
import { createNotification, notifyRoles } from '../services/notificationService.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function listApprovals(req, res, next) {
  try {
    const { rosterId } = req.query;

    const [rostersNeedingAction, history] = await Promise.all([
      prisma.roster.findMany({
        where: {
          status: {
            in: ['DRAFT', 'PENDING_POD_LEAD_REVIEW', 'PENDING_OPS_MANAGER_APPROVAL', 'APPROVED', 'REVISED', 'REJECTED'],
          },
          ...(rosterId ? { id: String(rosterId) } : {}),
        },
        include: {
          pod: { select: { id: true, code: true, name: true } },
          createdBy: { select: { id: true, fullName: true, role: true } },
          approvals: {
            orderBy: { createdAt: 'desc' },
            take: 5,
            include: { actor: { select: { id: true, fullName: true, role: true } } },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.rosterApproval.findMany({
        where: rosterId ? { rosterId: String(rosterId) } : {},
        include: {
          roster: { select: { id: true, title: true, month: true, year: true, status: true } },
          actor: { select: { id: true, fullName: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    return sendSuccess(res, { rosters: rostersNeedingAction, history });
  } catch (error) {
    return next(error);
  }
}

export async function processApprovalAction(req, res, next) {
  try {
    const { rosterId } = req.params;
    const { action, comments } = req.body;

    const roster = await prisma.roster.findUnique({ where: { id: rosterId } });
    if (!roster) throw new NotFoundError('Roster');

    // Run live validation before approving or publishing
    const validation = await validateRosterSchedule({
      rosterId,
      year: roster.year,
      month: roster.month,
      podId: roster.podId,
      persist: true,
    });

    let nextStatus = roster.status;
    let stage = 'SUBMITTED_FOR_POD_REVIEW';
    let approvalAction = 'SUBMIT';

    if (action === 'SUBMIT') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'].includes(req.user.role)) {
        throw new ForbiddenError('Not authorized to submit roster for review');
      }
      if (!['DRAFT', 'REVISED', 'REJECTED'].includes(roster.status)) {
        throw new ValidationError(`Roster in status ${roster.status} cannot be submitted for Pod Lead review`);
      }
      nextStatus = 'PENDING_POD_LEAD_REVIEW';
      stage = 'SUBMITTED_FOR_POD_REVIEW';
      approvalAction = 'SUBMIT';
    } else if (action === 'POD_APPROVE') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'].includes(req.user.role)) {
        throw new ForbiddenError('Only Pod Leads or Operations Managers can complete Pod Lead review');
      }
      if (roster.status !== 'PENDING_POD_LEAD_REVIEW') {
        throw new ValidationError('Roster must be in PENDING_POD_LEAD_REVIEW stage');
      }
      nextStatus = 'PENDING_OPS_MANAGER_APPROVAL';
      stage = 'POD_LEAD_REVIEW';
      approvalAction = 'APPROVE';
    } else if (action === 'RECOMMEND_CHANGES') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD', 'TEAM_LEADER'].includes(req.user.role)) {
        throw new ForbiddenError('Not authorized to recommend roster changes');
      }
      if (!comments || comments.trim().length < 3) {
        throw new ValidationError('Please include review comments describing the recommended changes');
      }
      nextStatus = 'REVISED';
      stage = 'REVISION_REQUESTED';
      approvalAction = 'RECOMMEND_CHANGES';
    } else if (action === 'APPROVE') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER'].includes(req.user.role)) {
        throw new ForbiddenError('Only Operations Managers or Super Admins can approve a roster');
      }
      if (!validation.hardConstraintPassed) {
        return res.status(409).json({
          success: false,
          message: `Cannot approve roster: ${validation.hardConflictCount} mandatory hard constraint conflict(s) remain unresolved.`,
          error: { code: 'HARD_CONFLICTS_UNRESOLVED', details: validation },
        });
      }
      nextStatus = 'APPROVED';
      stage = 'OPS_MANAGER_APPROVAL';
      approvalAction = 'APPROVE';
    } else if (action === 'REJECT') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'POD_LEAD'].includes(req.user.role)) {
        throw new ForbiddenError('Not authorized to reject roster');
      }
      if (!comments || comments.trim().length < 3) {
        throw new ValidationError('Rejection reason is required');
      }
      nextStatus = 'REJECTED';
      stage = 'REJECTED';
      approvalAction = 'REJECT';
    } else if (action === 'PUBLISH') {
      if (!['SUPER_ADMIN', 'OPERATIONS_MANAGER'].includes(req.user.role)) {
        throw new ForbiddenError('Only Operations Managers or Super Admins can publish a roster');
      }
      if (roster.status !== 'APPROVED') {
        throw new ValidationError('Roster must be APPROVED before it can be published');
      }
      if (!validation.hardConstraintPassed) {
        return res.status(409).json({
          success: false,
          message: `Cannot publish roster: ${validation.hardConflictCount} hard conflict(s) detected during final check.`,
          error: { code: 'HARD_CONFLICTS_UNRESOLVED', details: validation },
        });
      }
      nextStatus = 'PUBLISHED';
      stage = 'PUBLISHED';
      approvalAction = 'PUBLISH';
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedRoster = await tx.roster.update({
        where: { id: rosterId },
        data: {
          status: nextStatus,
          ...(nextStatus === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
        },
      });

      const approvalRecord = await tx.rosterApproval.create({
        data: {
          rosterId,
          versionNumber: roster.currentVersionNumber,
          stage,
          action: approvalAction,
          actorId: req.user.id,
          comments: comments || null,
        },
        include: { actor: { select: { id: true, fullName: true, role: true } } },
      });

      return { updatedRoster, approvalRecord };
    });

    // Dispatch notifications according to workflow stage
    if (nextStatus === 'PENDING_POD_LEAD_REVIEW') {
      await notifyRoles({
        roles: ['POD_LEAD', 'TEAM_LEADER'],
        podId: roster.podId,
        title: `Pod Review Requested: ${roster.title}`,
        message: `${req.user.fullName} submitted ${roster.title} (v${roster.currentVersionNumber}) for Pod Lead review.`,
        type: 'APPROVAL_REQUEST',
        relatedEntityType: 'Roster',
        relatedEntityId: rosterId,
      });
    } else if (nextStatus === 'PENDING_OPS_MANAGER_APPROVAL') {
      await notifyRoles({
        roles: ['OPERATIONS_MANAGER', 'SUPER_ADMIN'],
        title: `Final Approval Requested: ${roster.title}`,
        message: `Pod Lead review completed by ${req.user.fullName}. Ready for Operations Manager approval.`,
        type: 'APPROVAL_REQUEST',
        relatedEntityType: 'Roster',
        relatedEntityId: rosterId,
      });
    } else if (nextStatus === 'PUBLISHED') {
      // Notify all scheduled employees on this roster
      const scheduledEmpIds = await prisma.rosterAssignment.findMany({
        where: { rosterId },
        distinct: ['employeeId'],
        select: { employee: { select: { userId: true } } },
      });

      await Promise.all(
        scheduledEmpIds
          .map((e) => e.employee?.userId)
          .filter(Boolean)
          .map((uid) =>
            createNotification({
              userId: uid,
              title: `Roster Published: ${roster.title}`,
              message: `Your monthly schedule for ${roster.title} (v${roster.currentVersionNumber}) is now published.`,
              type: 'ROSTER_PUBLISHED',
              relatedEntityType: 'Roster',
              relatedEntityId: rosterId,
            })
          )
      );
    }

    await recordAudit({
      req,
      action: `ROSTER_WORKFLOW_${action}`,
      entityType: 'Roster',
      entityId: rosterId,
      beforeValue: { status: roster.status },
      afterValue: { status: nextStatus, comments, versionNumber: roster.currentVersionNumber },
    });

    return sendSuccess(
      res,
      { roster: updated.updatedRoster, approval: updated.approvalRecord, validation },
      `Roster transitioned to ${nextStatus}`
    );
  } catch (error) {
    return next(error);
  }
}
