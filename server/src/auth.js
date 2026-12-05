import jwt from 'jsonwebtoken';
import { one } from './db/index.js';
import { config } from './config.js';

export const COOKIE_NAME = 'cl_session';
export const STAFF = ['ADMIN', 'DOCTOR', 'NURSE'];
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax', secure: config.isProd, path: '/' });

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '12h' });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: MAX_AGE_MS });
}

export function clearSession(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

export async function userFromToken(token) {
  if (!token) return null;
  try {
    const { sub } = jwt.verify(token, config.jwtSecret);
    const user = await one('SELECT * FROM users WHERE id = $1', [sub]);
    return user && user.status === 'ACTIVE' ? user : null;
  } catch {
    return null;
  }
}

export async function authenticate(req, res, next) {
  const user = await userFromToken(req.cookies?.[COOKIE_NAME]);
  if (!user) return res.status(401).json({ error: 'Please log in' });
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'You do not have access to this' });

export function publicUser(u) {
  if (!u) return null;
  // eslint-disable-next-line no-unused-vars
  const { passwordHash, ...rest } = u;
  return rest;
}
