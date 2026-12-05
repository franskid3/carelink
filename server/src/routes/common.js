import { z } from 'zod';

/** Optional trimmed string: '' and null become null. */
export const optStr = (max = 500) =>
  z.preprocess((v) => (v === null || v === undefined ? undefined : String(v).trim() || null), z.string().max(max).nullable().optional());

export const reqStr = (min = 1, max = 200) => z.string().trim().min(min).max(max);

/** Optional number from a form field ('' -> undefined). */
export const optNum = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  z.number().finite().optional(),
);

export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

export const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
