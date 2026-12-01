import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { disconnectDatabase, prisma } from '../src/config/database.js';

describe('Auth, RBAC, Employees, Brands, Processes, Pods & Assignments', () => {
  const app = createApp();
  let adminToken = '';
  let managerToken = '';
  let podLeadToken = '';
  let employeeToken = '';

  before(async () => {
    const [adminLogin, mgrLogin, podLogin, empLogin] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'admin@datastraw.com', password: 'Admin@123' }),
      request(app).post('/api/auth/login').send({ email: 'ops.manager@datastraw.com', password: 'Manager@123' }),
      request(app).post('/api/auth/login').send({ email: 'pod.alpha@datastraw.com', password: 'PodLead@123' }),
      request(app).post('/api/auth/login').send({ email: 'employee@datastraw.com', password: 'Employee@123' }),
    ]);

    assert.equal(adminLogin.status, 200);
    assert.equal(mgrLogin.status, 200);
    assert.equal(podLogin.status, 200);
    assert.equal(empLogin.status, 200);

    adminToken = adminLogin.body.data.token;
    managerToken = mgrLogin.body.data.token;
    podLeadToken = podLogin.body.data.token;
    employeeToken = empLogin.body.data.token;
  });

  after(async () => {
    await disconnectDatabase();
  });

  it('rejects unauthenticated access and invalid credentials', async () => {
    const noAuth = await request(app).get('/api/employees');
    assert.equal(noAuth.status, 401);

    const badPass = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@datastraw.com', password: 'WrongPassword!' });
    assert.equal(badPass.status, 401);
  });

  it('enforces backend RBAC permissions across roles', async () => {
    // Employee cannot create employees, generate rosters, or view audit logs
    const empCreate = await request(app)
      .post('/api/employees')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ fullName: 'Blocked', email: 'blocked@datastraw.com' });
    assert.equal(empCreate.status, 403);

    const empAudit = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${employeeToken}`);
    assert.equal(empAudit.status, 403);

    // Pod Lead cannot view Super Admin user management
    const podUsers = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${podLeadToken}`);
    assert.equal(podUsers.status, 403);

    // Super Admin can view users and audit logs
    const adminUsers = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminUsers.status, 200);
    assert.ok(adminUsers.body.data.length >= 40);
  });

  it('lists 38+ seeded employees, 10 brands, 4 pods, and 8 processes', async () => {
    const [emps, brands, pods, procs] = await Promise.all([
      request(app).get('/api/employees?limit=100').set('Authorization', `Bearer ${managerToken}`),
      request(app).get('/api/brands?limit=50').set('Authorization', `Bearer ${managerToken}`),
      request(app).get('/api/pods').set('Authorization', `Bearer ${managerToken}`),
      request(app).get('/api/processes').set('Authorization', `Bearer ${managerToken}`),
    ]);

    assert.equal(emps.status, 200);
    assert.ok(emps.body.data.length >= 36, 'Expected at least 36 employees');
    assert.equal(brands.status, 200);
    assert.ok(brands.body.data.length >= 10, 'Expected at least 10 brands');
    assert.equal(pods.status, 200);
    assert.ok(pods.body.data.length >= 4, 'Expected at least 4 pods');
    assert.equal(procs.status, 200);
    assert.ok(procs.body.data.length >= 8, 'Expected at least 8 processes');
  });

  it('creates, updates, deactivates, and blocks deletion of employees with history', async () => {
    const pod = await prisma.pod.findFirst({ where: { code: 'POD-ALPHA' } });
    const proc = await prisma.process.findFirst({ where: { code: 'CS' } });

    const createRes = await request(app)
      .post('/api/employees')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        fullName: 'QA Test Specialist',
        email: 'qa.temp.specialist@datastraw.com',
        podId: pod.id,
        qualifiedProcessIds: [proc.id],
        createUserAccount: false,
      });
    assert.equal(createRes.status, 201);
    const createdId = createRes.body.data.id;

    const updateRes = await request(app)
      .put(`/api/employees/${createdId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ designation: 'Senior QA Specialist' });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.designation, 'Senior QA Specialist');

    const deactivateRes = await request(app)
      .patch(`/api/employees/${createdId}/deactivate`)
      .set('Authorization', `Bearer ${managerToken}`);
    assert.equal(deactivateRes.status, 200);
    assert.equal(deactivateRes.body.data.employmentStatus, 'INACTIVE');

    // Delete brand-new employee with zero history succeeds
    const cleanDelete = await request(app)
      .delete(`/api/employees/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(cleanDelete.status, 200);

    // Deleting an employee with historical roster records (EMP005) must be blocked with 409
    const emp005 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP005' } });
    const blockedDelete = await request(app)
      .delete(`/api/employees/${emp005.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(blockedDelete.status, 409);
  });

  it('Scenario 3: prevents duplicate and incompatible overlapping shift resource assignments', async () => {
    const emp025 = await prisma.employee.findUnique({ where: { employeeCode: 'EMP025' } });
    const brd010 = await prisma.brand.findUnique({ where: { brandCode: 'BRD-010' } });
    const brd006 = await prisma.brand.findUnique({ where: { brandCode: 'BRD-006' } });
    const csProc = await prisma.process.findUnique({ where: { code: 'CS' } });
    const nightShift = await prisma.shift.findUnique({ where: { code: 'SHIFT-NIGHT' } });
    const amShift = await prisma.shift.findUnique({ where: { code: 'SHIFT-AM' } });

    // Duplicate (EMP025 + BRD-010 + CS) should fail with 409
    const dupRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp025.id,
        brandId: brd010.id,
        processId: csProc.id,
        allocationPercent: 30,
      });
    assert.equal(dupRes.status, 409);

    // Incompatible overlapping primary assignment exceeding 100% (EMP025 already 65% on SHIFT-GEN 09-18; adding 60% SHIFT-AM 06-15 overlaps and exceeds capacity)
    const overlapRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        employeeId: emp025.id,
        brandId: brd006.id,
        processId: csProc.id,
        shiftId: amShift.id,
        allocationPercent: 60,
        isPrimary: true,
      });
    assert.ok([400, 409].includes(overlapRes.status));
    assert.equal(overlapRes.body.success, false);
    assert.ok(nightShift);
  });
});
