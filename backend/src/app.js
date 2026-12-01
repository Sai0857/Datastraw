import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { checkDatabaseHealth } from './config/database.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiWriteLimiter } from './middleware/rateLimit.js';
import { sendSuccess } from './utils/response.js';

import authRoutes from './routes/authRoutes.js';
import employeeRoutes from './routes/employeeRoutes.js';
import podRoutes from './routes/podRoutes.js';
import processRoutes from './routes/processRoutes.js';
import shiftRoutes from './routes/shiftRoutes.js';
import brandRoutes from './routes/brandRoutes.js';
import assignmentRoutes from './routes/assignmentRoutes.js';
import holidayRoutes from './routes/holidayRoutes.js';
import weeklyOffRoutes from './routes/weeklyOffRoutes.js';
import coverageRoutes from './routes/coverageRoutes.js';
import availabilityRoutes from './routes/availabilityRoutes.js';
import leaveRoutes from './routes/leaveRoutes.js';
import rosterRoutes from './routes/rosterRoutes.js';
import conflictRoutes from './routes/conflictRoutes.js';
import approvalRoutes from './routes/approvalRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import searchRoutes from './routes/searchRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '..', '..', 'uploads');

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));
  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', async (_req, res) => {
    const db = await checkDatabaseHealth();
    const statusCode = db.ok ? 200 : 503;
    return res.status(statusCode).json({
      success: db.ok,
      service: 'datastraw-workforce-api',
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      database: db,
      features: {
        aiConfigured: Boolean(env.geminiApiKey),
        smtpConfigured: Boolean(env.smtp.host && env.smtp.user),
      },
    });
  });

  app.get('/api', (_req, res) => {
    return sendSuccess(
      res,
      {
        name: 'DataStraw Workforce API',
        version: '1.0.0',
        status: 'operational',
      },
      'DataStraw Workforce API is running'
    );
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/search', searchRoutes);

  app.use('/api/employees', apiWriteLimiter, employeeRoutes);
  app.use('/api/brands', apiWriteLimiter, brandRoutes);
  app.use('/api/processes', apiWriteLimiter, processRoutes);
  app.use('/api/pods', apiWriteLimiter, podRoutes);
  app.use('/api/assignments', apiWriteLimiter, assignmentRoutes);
  app.use('/api/availability', apiWriteLimiter, availabilityRoutes);
  app.use('/api/leaves', apiWriteLimiter, leaveRoutes);
  app.use('/api/holidays', apiWriteLimiter, holidayRoutes);
  app.use('/api/weekly-offs', apiWriteLimiter, weeklyOffRoutes);
  app.use('/api/shifts', apiWriteLimiter, shiftRoutes);
  app.use('/api/coverage', apiWriteLimiter, coverageRoutes);
  app.use('/api/rosters', apiWriteLimiter, rosterRoutes);
  app.use('/api/roster-conflicts', apiWriteLimiter, conflictRoutes);
  app.use('/api/roster-approvals', apiWriteLimiter, approvalRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/audit-logs', auditRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
