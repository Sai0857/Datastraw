import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const isTestEnv = env.nodeEnv === 'test';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 500 : 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
    error: { code: 'RATE_LIMIT_EXCEEDED' },
  },
});

export const apiWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isTestEnv ? 1000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Rate limit exceeded for write operations.',
    error: { code: 'RATE_LIMIT_EXCEEDED' },
  },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isTestEnv ? 500 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many AI assistant requests. Please wait a moment.',
    error: { code: 'AI_RATE_LIMIT_EXCEEDED' },
  },
});
