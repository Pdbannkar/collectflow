/** India time helpers. Dates of dues are stored as the instant of IST midnight. */
export const IST_OFFSET_MS = 5.5 * 3600_000;

/** yyyy-mm-dd of an instant, in IST. */
export const istDate = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** The instant of IST midnight for yyyy-mm-dd. */
export const istMidnight = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`);

/** The instant of `hour`:00 IST, `dayOffset` days after yyyy-mm-dd. */
export const istAt = (ymd: string, dayOffset: number, hour: number) =>
  new Date(istMidnight(ymd).getTime() + dayOffset * 86_400_000 + hour * 3600_000);

/** Minutes since IST midnight. */
export const istMinutes = (d: Date) => {
  const t = new Date(d.getTime() + IST_OFFSET_MS);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
};

export type Freq = 'DAILY' | 'WEEKLY' | 'FORTNIGHTLY' | 'MONTHLY' | 'QUARTERLY';

/** yyyy-mm-dd plus n periods (month arithmetic like the dashboard's addPeriods). */
export function addPeriodsYmd(start: string, freq: Freq, n: number): string {
  const [y, m, d] = start.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (freq === 'DAILY') dt.setUTCDate(dt.getUTCDate() + n);
  if (freq === 'WEEKLY') dt.setUTCDate(dt.getUTCDate() + 7 * n);
  if (freq === 'FORTNIGHTLY') dt.setUTCDate(dt.getUTCDate() + 14 * n);
  if (freq === 'MONTHLY') dt.setUTCMonth(dt.getUTCMonth() + n);
  if (freq === 'QUARTERLY') dt.setUTCMonth(dt.getUTCMonth() + 3 * n);
  return dt.toISOString().slice(0, 10);
}

/** NPCI non-peak windows for mandate debits: before 10:00, 13:00–17:00, after 21:30 IST. */
export function isNonPeak(d: Date) {
  const m = istMinutes(d);
  return m < 10 * 60 || (m >= 13 * 60 && m < 17 * 60) || m >= 21 * 60 + 30;
}

/** Debit windows (same as the dashboard): due day 7 AM and 2 PM, next day 7 AM, day after 10 PM IST. */
export const attemptSlots = (dueYmd: string) => [istAt(dueYmd, 0, 7), istAt(dueYmd, 0, 14), istAt(dueYmd, 1, 7), istAt(dueYmd, 2, 22)];

export const MAX_ATTEMPTS = 4;

/** 1% of the amount (gateway fee comes out of it) plus 18% GST on that 1%. */
export const platformFee = (amount: number) => Math.round(amount * 0.01 * 1.18 * 100) / 100;

export const money = (n: number) => n.toFixed(2);
