/* ============================================================================
 * Seeded RNG + formatting helpers.
 * ========================================================================== */
export class RNG {
  private state: number;
  constructor(seed: number | string = Date.now()) {
    this.state = typeof seed === 'string' ? hashStr(seed) : seed >>> 0 || 1;
  }
  next(): number {
    // mulberry32
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number { return Math.floor(this.next() * (max - min + 1)) + min; }
  float(min: number, max: number): number { return this.next() * (max - min) + min; }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ------------------------------ Money (£ GBP) ----------------------------- */
export const gbp = (m: number, digits = 1): string => {
  if (!Number.isFinite(m)) return '£0';
  const sign = m < 0 ? '-' : '';
  const v = Math.abs(m);
  if (v >= 1000) return `${sign}£${(v / 1000).toFixed(2)}bn`;
  return `${sign}£${v.toFixed(digits)}m`;
};
export const gbpK = (k: number): string => (k >= 1000 ? `£${(k / 1000).toFixed(2)}m` : `£${Math.round(k)}k`);
export const num = (n: number): string => Math.round(n).toLocaleString('en-GB');

/* ------------------------------- Dates ----------------------------------- */
/** Season starts on July 1 of seasonStartYear. dayIndex 0 = July 1. */
export function dayIndexToDate(seasonStartYear: number, dayIndex: number): Date {
  const d = new Date(Date.UTC(seasonStartYear, 6, 1));
  d.setUTCDate(d.getUTCDate() + dayIndex);
  return d;
}

export function dateToIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isoToDayIndex(seasonStartYear: number, iso: string): number {
  const d = new Date(iso + 'T00:00:00Z');
  const start = new Date(Date.UTC(seasonStartYear, 6, 1));
  return Math.round((d.getTime() - start.getTime()) / 86400000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDate(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function fmtDateShort(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The football season runs Jul 1 -> Jun 30; a season has 365 days (366 for leap span). */
export const SEASON_DAYS = 365;

export function seasonLabel(seasonStartYear: number): string {
  return `${seasonStartYear}-${String((seasonStartYear + 1) % 100).padStart(2, '0')}`;
}

/** Season month index 0..11 where 0 = July ... 11 = June. */
export function seasonMonthOfDay(dayIndex: number): number {
  const d = dayIndexToDate(2002, dayIndex);
  const m = d.getUTCMonth(); // 0 = Jan
  return (m + 6) % 12; // Jul->0 ... Jun->11
}

export function dayOfSeasonMonth(dayIndex: number): number {
  const d = dayIndexToDate(2002, dayIndex);
  return d.getUTCDate();
}

export function clamp(v: number, min: number, max: number): number { return Math.max(min, Math.min(max, v)); }
export function round1(v: number): number { return Math.round(v * 10) / 10; }

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
