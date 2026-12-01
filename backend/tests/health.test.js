import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { disconnectDatabase } from '../src/config/database.js';

describe('Phase 1: Server and Database Health Check', () => {
  const app = createApp();

  after(async () => {
    await disconnectDatabase();
  });

  it('GET /api returns operational metadata', async () => {
    const res = await request(app).get('/api');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.name, 'DataStraw Workforce API');
  });

  it('GET /api/health confirms PostgreSQL connectivity', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.database.ok, true);
    assert.equal(res.body.database.status, 'connected');
  });
});
