import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/appError.js';

export function authenticate(req, res, next) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new AppError(401, 'AUTH_REQUIRED', 'Send an Authorization: Bearer <token> header.'));
  }
  try {
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
    req.user = { id: Number(claims.sub), role: claims.role, departmentId: claims.dept, email: claims.email };
    return next();
  } catch {
    return next(new AppError(401, 'INVALID_TOKEN', 'Access token is invalid or expired.'));
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role)
    ? next()
    : next(new AppError(403, 'FORBIDDEN_ROLE', `This action needs one of: ${roles.join(', ')}.`));

export function requireCsrfHeader(req, res, next) {
  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    return next(new AppError(403, 'CSRF_HEADER_REQUIRED', 'Missing X-Requested-With: XMLHttpRequest header.'));
  }
  return next();
}
