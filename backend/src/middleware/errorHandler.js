import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/response.js';

export function notFoundHandler(req, res) {
  return sendError(res, `Route ${req.method} ${req.originalUrl} not found`, 404, 'ROUTE_NOT_FOUND');
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    const details = err.errors.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return sendError(res, 'Request validation failed', 400, 'VALIDATION_ERROR', details);
  }

  if (err instanceof AppError) {
    return sendError(res, err.message, err.statusCode, err.code, err.details);
  }

  if (err?.code === 'P2002') {
    return sendError(res, 'Duplicate record violates unique constraint', 409, 'UNIQUE_CONSTRAINT', {
      target: err.meta?.target,
    });
  }

  if (err?.code === 'P2025') {
    return sendError(res, 'Requested record does not exist', 404, 'NOT_FOUND');
  }

  if (err?.code === 'P2003') {
    return sendError(res, 'Invalid relational reference', 400, 'FOREIGN_KEY_VIOLATION', {
      field: err.meta?.field_name,
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return sendError(res, 'Invalid or expired authentication token', 401, 'INVALID_TOKEN');
  }

  console.error('[api-error]', {
    method: req.method,
    url: req.originalUrl,
    message: err?.message,
    stack: env.isProduction ? undefined : err?.stack,
  });

  const safeMessage = env.isProduction
    ? 'An unexpected internal error occurred'
    : err?.message || 'Internal server error';

  return sendError(res, safeMessage, 500, 'INTERNAL_ERROR');
}
