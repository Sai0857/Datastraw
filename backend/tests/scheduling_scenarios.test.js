import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { disconnectDatabase, prisma } from '../src/config/database.js';
import { seedDatabase } from '../prisma/seed.js';
import { generateMonthlyRoster } from '../src/services/schedulingEngine.js';

describe('Scheduling Engine, Scenarios 1-7, Dynamic Changes, Approvals, Reports & AI', () => {
  const app = createApp();
  let managerToken = '';
  let podAlphaToken = '';
  let adminToken = '';

  before(async () => {
    await seedDatabase();
    const [mgr, pod, adm] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'ops.manager@datastraw.com', password: 'Manager@123' }),
      request(app).post('/api/auth/login').send({ email: 'pod.alpha@datastraw.com', password: 'PodLead@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin@datastraw.com', password: 'Admin@123' }),
    ]);
    managerToken = mgr.body.data.token;
    podAlphaToken = pod.body.data.token;
    adminToken = adm.body.data.token;
  });

  after(async () => {
    // Re-seed clean state so app opens cleanly after tests
    await seedDatabase();
    await disconnectDatabase();
  });

  it('Scenario 4: respects distinct per-process calendars on the same brand (Sunday CS ON vs NDR OFF)', async () => {
    const decRoster = await prisma.roster.findFirst({
      where: { year: 2026, month: 12 },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(decRoster);

    const apex = await prisma.brand.findUnique({ where: { brandCode: 'BRD-009' } });
    const cs = await prisma.process.findUnique({ where: { code: 'CS' } });
    const ndr = await prisma.process.findUnique({ where: { code: 'NDR' } });

    // Dec 6, 2026 is a Sunday
    const sundayDate = new Date(Date.UTC(2026, 11, 6));
    const sundayCs = await prisma.rosterAssignment.count({
      where: { rosterId: decRoster.id, brandId: apex.id, processId: cs.id, date: sundayDate, status: 'WORKING' },
    });
    const sundayNdr = await prisma.rosterAssignment.count({
      where: { rosterId: decRoster.id, brandId: apex.id, processId: ndr.id, date: sundayDate, status: 'WORKING' },
    });

    assert.ok(sundayCs >= 2, 'Apex CS operates 365 days and must be staffed on Sunday');
    assert.equal(sundayNdr, 0, 'Apex NDR is Sundays-off and must NOT be scheduled on Sunday');
  });

  it('Scenario 1 & 2: detects coverage gap when single-resource employee becomes unavailable and evaluates multi-process brand', async () => {
    const decRoster = await prisma.roster.findFirst({
      where: { year: 2026, month: 12 },
      orderBy: { createdAt: 'desc' },
    });
    const emp005 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP005' } });

    // Check unavailability impact for EMP005 (dedicated Velora Luxe specialist)
    const impactRes = await request(app)
      .post(`/api/rosters/${decRoster.id}/unavailability-impact`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp005.id,
        startDate: '2026-12-08',
        endDate: '2026-12-09',
      });

    assert.equal(impactRes.status, 200);
    assert.ok(impactRes.body.data.affectedShiftCount >= 1);
    assert.ok(impactRes.body.data.affectedBrands.includes('Velora Luxe'));

    // Apply unavailability WITHOUT replacements -> must detect BRAND_COVERAGE_GAP / PROCESS_COVERAGE_GAP
    const applyGapRes = await request(app)
      .post(`/api/rosters/${decRoster.id}/apply-dynamic-reassignment`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp005.id,
        startDate: '2026-12-08',
        endDate: '2026-12-08',
        reason: 'Sudden illness',
        markAvailabilityType: 'EMERGENCY_ABSENCE',
        replacements: [],
      });

    assert.equal(applyGapRes.status, 200);
    assert.equal(applyGapRes.body.data.validation.hardConstraintPassed, false);
    assert.ok(applyGapRes.body.data.validation.hardConflictCount >= 1);

    // Scenario 2: Multi-resource brand Apex Electronics: mark EMP016 unavailable and verify backup recommendation
    const emp016 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP016' } });
    const apexImpact = await request(app)
      .post(`/api/rosters/${decRoster.id}/unavailability-impact`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp016.id,
        startDate: '2026-12-09',
        endDate: '2026-12-09',
      });
    assert.equal(apexImpact.status, 200);
    assert.ok(apexImpact.body.data.slotEvaluations.length >= 1);

    // Now resolve Velora Luxe conflicts using Conflict Center backup assignment!
    const conflictsRes = await request(app)
      .get(`/api/roster-conflicts?rosterId=${decRoster.id}&status=OPEN`)
      .set('Authorization', `Bearer ${managerToken}`);
    assert.equal(conflictsRes.status, 200);
    const gapConflicts = conflictsRes.body.data.filter((c) => c.isHardConstraint);
    assert.ok(gapConflicts.length >= 1);

    // Request suggestions for first conflict and resolve it
    const firstConflict = gapConflicts[0];
    const suggRes = await request(app)
      .get(`/api/roster-conflicts/${firstConflict.id}/suggestions`)
      .set('Authorization', `Bearer ${managerToken}`);
    assert.equal(suggRes.status, 200);
    assert.ok(suggRes.body.data.recommendations.length >= 1);

    const backupId = suggRes.body.data.recommendations[0].employeeId;
    const resolveRes = await request(app)
      .post(`/api/roster-conflicts/${firstConflict.id}/resolve`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        action: 'ASSIGN_BACKUP',
        backupEmployeeId: backupId,
        reason: 'Assigned cross-trained backup via Conflict Center',
      });
    assert.equal(resolveRes.status, 200);
  });

  it('Scenario 5: blocks automatic leave approval when coverage impact exists and detects roster conflict when forced', async () => {
    // Seeded pending leave for EMP005 (Dec 20-22) has impactWarning: true
    const emp005 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP005' } });
    const pendingLeave = await prisma.leaveRequest.findFirst({
      where: { employeeId: emp005.id, status: 'PENDING' },
    });
    assert.ok(pendingLeave);

    // Attempting approval without confirmImpactOverride must return 409 COVERAGE_IMPACT_WARNING
    const blockedApprove = await request(app)
      .patch(`/api/leaves/${pendingLeave.id}/decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ decision: 'APPROVED', reviewerComment: 'Approving without check' });
    assert.equal(blockedApprove.status, 409);
    assert.equal(blockedApprove.body.error.code, 'COVERAGE_IMPACT_WARNING');

    // Approve with explicit override, then revalidate December roster -> must catch LEAVE_SCHEDULE_CONFLICT
    const forcedApprove = await request(app)
      .patch(`/api/leaves/${pendingLeave.id}/decision`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        decision: 'APPROVED',
        reviewerComment: 'Emergency approval; will backfill Velora Luxe',
        confirmImpactOverride: true,
      });
    assert.equal(forcedApprove.status, 200);

    const decRoster = await prisma.roster.findFirst({
      where: { year: 2026, month: 12 },
      orderBy: { createdAt: 'desc' },
    });
    const reval = await request(app)
      .post(`/api/rosters/${decRoster.id}/revalidate`)
      .set('Authorization', `Bearer ${managerToken}`);
    assert.equal(reval.status, 200);
    const leaveConflicts = reval.body.data.conflicts.filter((c) => c.conflictType === 'LEAVE_SCHEDULE_CONFLICT');
    assert.ok(leaveConflicts.length >= 1, 'Expected LEAVE_SCHEDULE_CONFLICT after leave approval');
  });

  it('Scenario 6: manual weekly-off edit triggers full coverage revalidation and versioning', async () => {
    const decRoster = await prisma.roster.findFirst({
      where: { year: 2026, month: 12 },
      orderBy: { createdAt: 'desc' },
    });
    const emp006 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP006' } });

    const editRes = await request(app)
      .put(`/api/rosters/${decRoster.id}/cells`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp006.id,
        date: '2026-12-03',
        status: 'WEEKLY_OFF',
        notes: 'Manual weekly off swap test',
      });
    assert.equal(editRes.status, 200);
    assert.ok(editRes.body.data.versionNumber >= 2);
    // EMP006 is dedicated to Kinetix Gear, so changing Dec 3 to WEEKLY_OFF must flag a gap conflict
    assert.ok(editRes.body.data.validation.hardConflictCount >= 1);

    // Check version history & diff
    const versionsRes = await request(app)
      .get(`/api/rosters/${decRoster.id}/versions?v1=1&v2=${editRes.body.data.versionNumber}`)
      .set('Authorization', `Bearer ${managerToken}`);
    assert.equal(versionsRes.status, 200);
    assert.ok(versionsRes.body.data.versions.length >= 2);
    assert.ok(versionsRes.body.data.comparison);
  });

  it('Scenario 7: reports unresolved hard conflicts when staffing is insufficient and blocks approval/publish', async () => {
    // Boost Velora Luxe CS minStaffing to 25 (impossible with current headcount) and generate Jan 2027 roster
    const velora = await prisma.brand.findUnique({ where: { brandCode: 'BRD-001' } });
    const cs = await prisma.process.findUnique({ where: { code: 'CS' } });

    await prisma.brandProcess.update({
      where: { brandId_processId: { brandId: velora.id, processId: cs.id } },
      data: { minStaffing: 25 },
    });

    try {
      const genRes = await request(app)
        .post('/api/rosters/generate')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ month: 1, year: 2027, title: 'Stress Test Jan 2027 Roster' });

      assert.equal(genRes.status, 201);
      assert.equal(genRes.body.data.validation.hardConstraintPassed, false);
      assert.ok(genRes.body.data.validation.hardConflictCount > 0);

      const stressRosterId = genRes.body.data.roster.id;

      // Approval must be blocked with 409 HARD_CONFLICTS_UNRESOLVED
      const approveBlocked = await request(app)
        .post(`/api/roster-approvals/${stressRosterId}/action`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ action: 'APPROVE' });
      assert.equal(approveBlocked.status, 409);
      assert.equal(approveBlocked.body.error.code, 'HARD_CONFLICTS_UNRESOLVED');
    } finally {
      await prisma.brandProcess.update({
        where: { brandId_processId: { brandId: velora.id, processId: cs.id } },
        data: { minStaffing: 1 },
      });
    }
  });

  it('enforces approval workflow and prevents overwriting published rosters without revision', async () => {
    const novRoster = await prisma.roster.findFirst({ where: { year: 2026, month: 11 } });
    assert.equal(novRoster.status, 'PUBLISHED');

    const emp005 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP005' } });
    // Editing published roster without confirmRevision must fail with 409
    const blockedEdit = await request(app)
      .put(`/api/rosters/${novRoster.id}/cells`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp005.id,
        date: '2026-11-10',
        status: 'WEEKLY_OFF',
      });
    assert.equal(blockedEdit.status, 409);
    assert.equal(blockedEdit.body.error.code, 'PUBLISHED_ROSTER_REVISION_REQUIRED');

    // Clean February 2027 roster approval workflow (Pod Alpha Pod Lead -> Ops Manager -> Publish)
    const podAlpha = await prisma.pod.findUnique({ where: { code: 'POD-ALPHA' } });
    const febGen = await generateMonthlyRoster({
      month: 2,
      year: 2027,
      podId: podAlpha.id,
      title: 'Pod Alpha Feb 2027 Test',
      createdById: (await prisma.user.findUnique({ where: { email: 'ops.manager@datastraw.com' } })).id,
    });
    assert.equal(febGen.validation.hardConstraintPassed, true);
    const febId = febGen.roster.id;

    const submitRes = await request(app)
      .post(`/api/roster-approvals/${febId}/action`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ action: 'SUBMIT', comments: 'Ready for Pod Alpha review' });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.data.roster.status, 'PENDING_POD_LEAD_REVIEW');

    const podApprove = await request(app)
      .post(`/api/roster-approvals/${febId}/action`)
      .set('Authorization', `Bearer ${podAlphaToken}`)
      .send({ action: 'POD_APPROVE', comments: 'Alpha team verified' });
    assert.equal(podApprove.status, 200);
    assert.equal(podApprove.body.data.roster.status, 'PENDING_OPS_MANAGER_APPROVAL');

    const opsApprove = await request(app)
      .post(`/api/roster-approvals/${febId}/action`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ action: 'APPROVE', comments: 'Approved' });
    assert.equal(opsApprove.status, 200);
    assert.equal(opsApprove.body.data.roster.status, 'APPROVED');

    const publishRes = await request(app)
      .post(`/api/roster-approvals/${febId}/action`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ action: 'PUBLISH', comments: 'Published to Pod Alpha' });
    assert.equal(publishRes.status, 200);
    assert.equal(publishRes.body.data.roster.status, 'PUBLISHED');
  });

  it('serves real dashboard analytics, CSV/Excel/PDF exports, notifications, audit logs, and AI assistant', async () => {
    const dashRes = await request(app)
      .get('/api/dashboard/overview?year=2026&month=12')
      .set('Authorization', `Bearer ${managerToken}`);
    assert.equal(dashRes.status, 200);
    assert.ok(dashRes.body.data.kpis.totalEmployees >= 36);
    assert.ok(dashRes.body.data.charts.workforceByPod.length >= 4);
    assert.ok(dashRes.body.data.coverageHeatmap.length >= 10);

    const [csvRes, xlsxRes, pdfRes] = await Promise.all([
      request(app).get('/api/reports?type=brand-coverage&format=csv').set('Authorization', `Bearer ${managerToken}`),
      request(app).get('/api/reports?type=workload-report&format=xlsx').set('Authorization', `Bearer ${managerToken}`),
      request(app).get('/api/reports?type=conflict-report&format=pdf').set('Authorization', `Bearer ${managerToken}`),
    ]);
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.text.includes('Velora Luxe'));
    assert.equal(xlsxRes.status, 200);
    assert.ok(xlsxRes.headers['content-type'].includes('spreadsheetml'));
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers['content-type'].includes('application/pdf'));

    const aiRes = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ question: 'Find backup employees for employee EMP005.', year: 2026, month: 12 });
    assert.equal(aiRes.status, 200);
    assert.equal(aiRes.body.data.isRecommendation, true);
    assert.ok(aiRes.body.data.message.content.includes('EMP005'));

    const auditRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.body.data.length >= 1);
  });
});
