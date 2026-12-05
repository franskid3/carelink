import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const notFound = (what = 'Record') => new HttpError(404, `${what} not found`);

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    const msg = err.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
    return res.status(400).json({ error: msg });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  // PostgreSQL error codes
  if (err?.code === '23505') return res.status(409).json({ error: 'A record with that value already exists' });
  if (err?.code === '23503') return res.status(409).json({ error: 'This record is linked to other records' });
  if (err?.code === '22P02') return res.status(404).json({ error: 'Not found' });
  if (err?.code === '23514') return res.status(400).json({ error: 'Invalid value' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
}
