/**
 * CollectFlow collection engine (pure functions, no React).
 *
 * - Builds the schedule of dues for each plan.
 * - Runs UPI AutoPay within NPCI limits: 1 attempt + 3 retries in non-peak hours,
 *   spread over 3 days, after a pre-debit notice the day before.
 * - Works out each due's status (upcoming, due, bounced, overdue, paid) and late fee.
 * - Scores each customer from how they actually paid.
 */
import type { Industry } from './industry';

// ─── Types ──────────────────────────────────────────────────────────────
export type Frequency = 'DAILY' | 'WEEKLY' | 'FORTNIGHTLY' | 'MONTHLY' | 'QUARTERLY';
export type PaymentRail = 'UPI_AUTOPAY' | 'ENACH';
export type PayMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Payment Link';
export type MandateStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'REVOKED';
/** Demo-only: how this customer's bank account behaves when AutoPay hits it. */
export type Behaviour = 'GOOD' | 'SALARY' | 'RISKY';

export const CREDIT_REPORT_COST = 49;

/** PRD Section 5: 1% base fee + 18% GST on fee (effective 1.18%). */
export function calcFeeBreakdown(instalmentAmount: number, count: number) {
  const grossTotal = Math.round(instalmentAmount * count * 100) / 100;
  const baseFee = Math.round(grossTotal * 0.01 * 100) / 100;
  const gst = Math.round(baseFee * 0.18 * 100) / 100;
  const totalFeeIncGst = Math.round((baseFee + gst) * 100) / 100;
  const netSettlement = Math.round((grossTotal - totalFeeIncGst) * 100) / 100;
  return { grossTotal, baseFee, gst, totalFeeIncGst, netSettlement };
}

/** eNACH is ONLY available for Monthly and Quarterly frequencies. */
export function isEnachAllowed(freq: Frequency) {
  return freq === 'MONTHLY' || freq === 'QUARTERLY';
}

export interface WalletTransaction {
  id: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number;
  reason: string;
  referenceId?: string;
  createdAt: string;
}

export interface CreditReport {
  id: string;
  customerName?: string;
  customerPhone: string;
  consentStatus: 'PENDING_CONSENT' | 'COMPLETED' | 'EXPIRED';
  score?: number | null;
  reportSummary?: {
    activeLoans?: number;
    overdueAccounts?: number;
    creditUtilizationPct?: number;
    bureau?: string;
    remarks?: string;
  };
  feeDeducted: number;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  role: 'ADMIN' | 'AGENT';
  isActive: boolean;
  createdAt?: string;
}

export interface KycDocItem {
  id: string;
  docType: 'PAN' | 'UDYAM' | 'GSTIN' | 'AADHAAR' | 'BANK_STATEMENT' | 'BUSINESS_REGISTRATION' | 'OTHER';
  fileName: string;
  fileUrl: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  uploadedAt: string;
}

export interface SettlementItem {
  id: string;
  grossAmount: number;
  platformFee: number;
  netAmount: number;
  utrNumber: string;
  status: 'SETTLED' | 'PROCESSING';
  settledAt: string;
}

export interface BankAccountSummary {
  holderName: string;
  maskedAccount: string;
  ifsc: string;
  verified: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  refId?: string;
  email?: string;
  pan?: string;
  panVerified?: boolean;
  behaviour?: Behaviour;
}

export interface Mandate {
  status: MandateStatus;
  /** Irrevocable: the customer cannot pause or cancel it from their UPI app (lending only). */
  locked: boolean;
  method?: PaymentRail;
  umrn: string;
  createdAt: string; // ISO
  activeSince?: string; // ISO, set when the customer approves
  /** Live accounts: the PayU approval link to send the customer while the mandate is pending */
  approvalUrl?: string;
}

export interface Plan {
  id: string;
  customerId: string;
  name: string;
  amount: number;
  frequency: Frequency;
  /** null = runs until cancelled (rent, gym, mess) */
  count: number | null;
  startDate: string; // yyyy-mm-dd
  status: 'ACTIVE' | 'PAUSED';
  method?: PaymentRail;
  notes?: string;
  penalty?: boolean;
  createdAt?: string;
  mandate: Mandate | null;
  /** Token for the public "Track your autopay" page /s/{token} */
  statusToken?: string;
}

export interface Attempt {
  id: string;
  at: string; // ISO
  ok: boolean;
  amount: number;
  reason?: string;
  /** true when someone pressed "Re-hit mandate" */
  manual?: boolean;
  ref?: string;
  fee?: number;
  split?: string;
}

export interface Collection {
  id: string;
  amount: number;
  date: string; // yyyy-mm-dd the money was received
  recordedAt: string; // ISO
  mode: PayMode;
  ref?: string;
  by?: string;
  note?: string;
}

export interface Promise2Pay {
  date: string; // yyyy-mm-dd
  note?: string;
  madeOn: string; // yyyy-mm-dd
}

export interface Due {
  id: string;
  planId: string;
  customerId: string;
  seq: number;
  dueDate: string; // yyyy-mm-dd
  amount: number;
  attempts: Attempt[];
  collections: Collection[];
  lateFeeWaived?: boolean;
  promise?: Promise2Pay;
  /** Live accounts: an AutoPay debit is with the bank and the result is not back yet */
  processing?: boolean;
}

export interface OneTime {
  id: string;
  customerId: string;
  amount: number;
  date: string; // yyyy-mm-dd
  recordedAt: string;
  mode: PayMode;
  ref?: string;
  by?: string;
  note?: string;
}

export interface Settings {
  industry: Industry;
  businessName: string;
  /** Days after the due date before it is marked overdue */
  graceDays: number;
  lateFee: { enabled: boolean; afterDays: number; amount: number };
  reminders: boolean;
  receipts: boolean;
  /** Shown on the customer's status page (Call / WhatsApp buttons) */
  businessPhone?: string;
  /** Which automatic WhatsApp messages to send. Missing = on. */
  notify?: Partial<Record<NotifyEvent, boolean>>;
}

/** Customer messages; names match the API's NotificationEvent and the WhatsApp templates. */
export type NotifyEvent =
  | 'PRE_DEBIT_NOTICE' | 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'RETRY_SCHEDULED' | 'PAYMENT_OVERDUE'
  | 'MANDATE_REQUESTED' | 'MANDATE_ACTIVE' | 'MANDATE_PAUSED' | 'MANDATE_CANCELLED' | 'STATUS_LINK';

/** A message the business sent by hand (e.g. "Send status on WhatsApp"). Automatic ones are derived. */
export interface SentMessage {
  id: string;
  customerId: string;
  planId?: string;
  event: NotifyEvent;
  at: string; // ISO
  via: 'WhatsApp (your phone)' | 'WhatsApp API';
}

export interface Data {
  settings: Settings;
  customers: Customer[];
  plans: Plan[];
  dues: Due[];
  oneTimes: OneTime[];
  messages?: SentMessage[];
  walletBalance?: number;
  walletTxns?: WalletTransaction[];
  creditReports?: CreditReport[];
  staffMembers?: StaffMember[];
  kycDocuments?: KycDocItem[];
  settlements?: SettlementItem[];
  bankAccount?: BankAccountSummary;
}

// ─── Dates ──────────────────────────────────────────────────────────────
export function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDate(s: string) {
  return new Date(s + 'T00:00:00');
}

export function startOfToday(now = new Date()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Whole days from date `a` to date `b` (positive when b is later). */
export function daysBetween(a: string, b: string | Date) {
  const bd = typeof b === 'string' ? parseDate(b) : startOfToday(b);
  return Math.round((bd.getTime() - parseDate(a).getTime()) / 86_400_000);
}

export function addPeriods(start: string, freq: Frequency, n: number): Date {
  const d = parseDate(start);
  if (freq === 'DAILY') d.setDate(d.getDate() + n);
  if (freq === 'WEEKLY') d.setDate(d.getDate() + 7 * n);
  if (freq === 'FORTNIGHTLY') d.setDate(d.getDate() + 14 * n);
  if (freq === 'MONTHLY') d.setMonth(d.getMonth() + n);
  if (freq === 'QUARTERLY') d.setMonth(d.getMonth() + 3 * n);
  return d;
}

export const FREQ_LABEL: Record<Frequency, string> = {
  DAILY: 'Daily',
  WEEKLY: 'Weekly',
  FORTNIGHTLY: 'Bi-Weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
};

export const FREQ_UNIT: Record<Frequency, string> = {
  DAILY: 'day',
  WEEKLY: 'week',
  FORTNIGHTLY: '2 weeks',
  MONTHLY: 'month',
  QUARTERLY: '3 months',
};

// ─── Schedule ───────────────────────────────────────────────────────────
/** How far ahead open-ended plans (rent, gym…) get dues generated. */
const OPEN_ENDED_DAYS_AHEAD = 35;

export function buildDues(plan: Plan, existing: Due[], now = new Date()): Due[] {
  const have = new Set(existing.filter((d) => d.planId === plan.id).map((d) => d.seq));
  const limit = new Date(startOfToday(now));
  limit.setDate(limit.getDate() + OPEN_ENDED_DAYS_AHEAD);
  const out: Due[] = [];
  for (let seq = 1; ; seq++) {
    if (plan.count !== null && seq > plan.count) break;
    const date = addPeriods(plan.startDate, plan.frequency, seq - 1);
    if (plan.count === null && date > limit) break;
    if (seq > 5000) break;
    if (have.has(seq)) continue;
    out.push({
      id: `${plan.id}-${seq}`,
      planId: plan.id,
      customerId: plan.customerId,
      seq,
      dueDate: toISODate(date),
      amount: plan.amount,
      attempts: [],
      collections: [],
    });
  }
  return out;
}

// ─── AutoPay rules (NPCI) ───────────────────────────────────────────────
export const MAX_ATTEMPTS = 4; // 1 attempt + 3 retries

/** Debit windows: due day 7 AM, due day 2 PM, next day 7 AM, day after 10 PM (all non-peak). */
export function attemptSlots(dueDate: string): Date[] {
  const at = (dayOffset: number, h: number) => {
    const d = parseDate(dueDate);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(h, 0, 0, 0);
    return d;
  };
  return [at(0, 7), at(0, 14), at(1, 7), at(2, 22)];
}

export function preDebitNoticeAt(dueDate: string) {
  const d = parseDate(dueDate);
  d.setDate(d.getDate() - 1);
  d.setHours(10, 0, 0, 0);
  return d;
}

/** NPCI non-peak windows for mandate debits. */
export function isNonPeak(d: Date) {
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 10 * 60 || (m >= 13 * 60 && m < 17 * 60) || m >= 21 * 60 + 30;
}

const REASONS: [string, number][] = [
  ['Insufficient balance', 0.7],
  ['Payer bank not responding', 0.15],
  ['UPI daily limit reached', 0.1],
  ['Transaction declined by bank', 0.05],
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Demo stand-in for the bank's answer. The real app gets this from PayU's webhook. */
export function simulateDebit(customer: Customer | undefined, due: Due, n: number): { ok: boolean; reason?: string } {
  const r = hash(`${due.id}:${n}`);
  const b = customer?.behaviour ?? (hash(customer?.id ?? '') < 0.7 ? 'GOOD' : 'SALARY');
  let ok: boolean;
  if (b === 'GOOD') ok = n === 0 ? r < 0.92 : r < 0.97;
  else if (b === 'SALARY') ok = n < 2 ? false : r < 0.9;
  else ok = false;
  if (ok) return { ok };
  const pick = hash(`${due.id}:${n}:why`);
  let acc = 0;
  for (const [reason, w] of REASONS) {
    acc += w;
    if (pick < acc) return { ok, reason };
  }
  return { ok, reason: REASONS[0][0] };
}

export function canDebit(plan: Plan | undefined) {
  return !!plan && plan.status === 'ACTIVE' && plan.mandate?.status === 'ACTIVE';
}

/** Next scheduled AutoPay time for a due, or null if none left. */
export function nextAttemptAt(due: Due, plan: Plan | undefined): Date | null {
  if (!canDebit(plan) || due.attempts.length >= MAX_ATTEMPTS || due.attempts.some((a) => a.ok)) return null;
  const last = due.attempts.length ? new Date(due.attempts[due.attempts.length - 1].at) : null;
  const since = plan!.mandate!.activeSince ? new Date(plan!.mandate!.activeSince) : null;
  return attemptSlots(due.dueDate).find((s) => (!last || s > last) && (!since || s >= since)) ?? null;
}

/** Runs every AutoPay attempt that should have happened by `now`. */
export function runAutopay(data: Data, now = new Date()): Data {
  let changed = false;
  const plansById = new Map(data.plans.map((p) => [p.id, p]));
  const custById = new Map(data.customers.map((c) => [c.id, c]));
  const dues = data.dues.map((due) => {
    const plan = plansById.get(due.planId);
    if (!canDebit(plan) || paidAmount(due) >= due.amount) return due;
    let d = due;
    for (;;) {
      const at = nextAttemptAt(d, plan);
      if (!at || at > now) break;
      const res = simulateDebit(custById.get(d.customerId), d, d.attempts.length);
      const attempt: Attempt = {
        id: `${d.id}-a${d.attempts.length + 1}`,
        at: at.toISOString(),
        ok: res.ok,
        amount: Math.max(0, d.amount - paidAmount(d)),
        reason: res.reason,
      };
      d = { ...d, attempts: [...d.attempts, attempt] };
      changed = true;
    }
    return d;
  });
  return changed ? { ...data, dues } : data;
}

// ─── Status of a due ────────────────────────────────────────────────────
export type DueStatus = 'UPCOMING' | 'DUE' | 'BOUNCED' | 'OVERDUE' | 'PAID';

export function paidAmount(due: Due) {
  return (
    due.collections.reduce((s, c) => s + c.amount, 0) +
    due.attempts.filter((a) => a.ok).reduce((s, a) => s + a.amount, 0)
  );
}

interface Payment {
  date: string; // yyyy-mm-dd
  amount: number;
  how: 'AUTOPAY' | PayMode;
  attemptNo?: number;
}

function paymentsOf(due: Due): Payment[] {
  const list: Payment[] = [
    ...due.attempts.map((a, i) => ({ a, i })).filter(({ a }) => a.ok).map(({ a, i }) => ({
      date: toISODate(new Date(a.at)), amount: a.amount, how: 'AUTOPAY' as const, attemptNo: i + 1,
    })),
    ...due.collections.map((c) => ({ date: c.date, amount: c.amount, how: c.mode })),
  ];
  return list.sort((x, y) => x.date.localeCompare(y.date));
}

export function lateFeeFor(due: Due, s: Settings, now = new Date()) {
  if (!s.lateFee.enabled || due.lateFeeWaived) return 0;
  // A due cleared by AutoPay inside the retry window never gets a late fee.
  const settled = settledOn(due, due.amount);
  const end = settled ?? toISODate(now);
  return daysBetween(due.dueDate, end) >= s.lateFee.afterDays ? s.lateFee.amount : 0;
}

export function totalDue(due: Due, s: Settings, now = new Date()) {
  return due.amount + lateFeeFor(due, s, now);
}

/** Date the cumulative payments reached `target`, or null. */
function settledOn(due: Due, target: number): string | null {
  let sum = 0;
  for (const p of paymentsOf(due)) {
    sum += p.amount;
    if (sum >= target) return p.date;
  }
  return null;
}

export function paidOn(due: Due, s: Settings, now = new Date()) {
  return settledOn(due, totalDue(due, s, now));
}

export function outstanding(due: Due, s: Settings, now = new Date()) {
  return Math.max(0, totalDue(due, s, now) - paidAmount(due));
}

export function dueStatus(due: Due, s: Settings, now = new Date()): DueStatus {
  if (outstanding(due, s, now) <= 0) return 'PAID';
  const late = daysBetween(due.dueDate, now);
  if (late < 0) return 'UPCOMING';
  if (late >= s.graceDays) return 'OVERDUE';
  if (due.attempts.some((a) => !a.ok)) return 'BOUNCED';
  return 'DUE';
}

export function daysLate(due: Due, now = new Date()) {
  return Math.max(0, daysBetween(due.dueDate, now));
}

export function lastBounce(due: Due) {
  return [...due.attempts].reverse().find((a) => !a.ok);
}

/** How a paid due was paid, in words. */
export function paidHow(due: Due): string {
  const ps = paymentsOf(due);
  if (!ps.length) return '';
  const last = ps[ps.length - 1];
  if (last.how === 'AUTOPAY') return last.attemptNo === 1 ? 'AutoPay' : `AutoPay (retry ${last.attemptNo! - 1})`;
  return ps.length > 1 ? `${last.how} + more` : last.how;
}

export function promiseBroken(due: Due, s: Settings, now = new Date()) {
  if (!due.promise) return false;
  const paid = paidOn(due, s, now);
  return paid ? paid > due.promise.date : due.promise.date < toISODate(now);
}

// ─── Scorecard ──────────────────────────────────────────────────────────
export interface Scorecard {
  score: number | null; // null = not enough history
  grade: 'A' | 'B' | 'C' | 'D' | 'NEW';
  label: string;
  counted: number;
  onTimePct: number;
  autopayFirstTry: number;
  paidOnRetry: number;
  paidLate: number;
  overdueNow: number;
  avgDaysLate: number;
  bounces: number;
  cashLate: number;
  onlineLate: number;
  brokenPromises: number;
  mandateIssue: string | null;
  tip: string | null;
}

export const GRADE_STYLE: Record<Scorecard['grade'], string> = {
  A: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  B: 'bg-sky-50 text-sky-700 ring-sky-200',
  C: 'bg-amber-50 text-amber-700 ring-amber-200',
  D: 'bg-rose-50 text-rose-700 ring-rose-200',
  NEW: 'bg-slate-100 text-slate-600 ring-slate-200',
};

export function scorecard(customerId: string, data: Data, now = new Date()): Scorecard {
  const s = data.settings;
  const plans = data.plans.filter((p) => p.customerId === customerId);
  const dues = data.dues
    .filter((d) => d.customerId === customerId)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  let total = 0;
  let counted = 0;
  let onTime = 0, first = 0, retry = 0, late = 0, overdue = 0, lateDays = 0;
  let cashLate = 0, onlineLate = 0, broken = 0, bounces = 0;
  const recent: number[] = [];

  for (const due of dues) {
    bounces += due.attempts.filter((a) => !a.ok).length;
    const st = dueStatus(due, s, now);
    if (st !== 'PAID' && st !== 'OVERDUE') continue;
    let pts: number;
    if (st === 'OVERDUE') {
      overdue++;
      pts = Math.max(0, 50 - daysLate(due, now) * 3);
    } else {
      const ps = paymentsOf(due);
      const lastP = ps[ps.length - 1];
      const dl = Math.max(0, daysBetween(due.dueDate, lastP.date));
      if (lastP.how === 'AUTOPAY' && lastP.attemptNo === 1) {
        pts = 100; first++; onTime++;
      } else if (lastP.how === 'AUTOPAY') {
        pts = 88; retry++; onTime++;
      } else if (dl === 0) {
        pts = 95; onTime++;
      } else {
        late++;
        lateDays += dl;
        pts = Math.max(25, 90 - dl * 4);
        if (dl >= s.graceDays) {
          if (lastP.how === 'Cash') { cashLate++; pts -= 4; } else onlineLate++;
        }
      }
    }
    if (promiseBroken(due, s, now)) { broken++; pts -= 10; }
    total += Math.max(0, pts);
    counted++;
    recent.push(pts);
  }

  const mandateIssue = plans.some((p) => p.mandate && !p.mandate.locked && p.mandate.status === 'REVOKED')
    ? 'Cancelled AutoPay'
    : plans.some((p) => p.mandate && !p.mandate.locked && p.mandate.status === 'PAUSED')
      ? 'Paused AutoPay'
      : null;

  // Smart retry tip: if they usually clear on a later retry, suggest moving the due date.
  let tip: string | null = null;
  if (retry >= 2 && retry > first) tip = 'Usually pays on a retry (after salary). Moving the due date 1–2 days later could avoid bounces.';
  else if (cashLate >= 2) tip = 'Often pays in cash after going overdue. Send the payment link early and follow up on the due date.';

  if (counted === 0) {
    return {
      score: null, grade: 'NEW', label: 'New', counted, onTimePct: 0, autopayFirstTry: 0, paidOnRetry: 0,
      paidLate: 0, overdueNow: 0, avgDaysLate: 0, bounces, cashLate, onlineLate, brokenPromises: broken, mandateIssue, tip,
    };
  }

  let score = total / counted;
  if (mandateIssue) score -= 15;
  const last6 = recent.slice(-6);
  if (last6.length === 6 && last6.every((p) => p >= 88)) score += 5;
  score = Math.round(Math.max(0, Math.min(100, score)));

  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';
  const label = { A: 'Excellent', B: 'Good', C: 'Watch', D: 'Risky' }[grade];

  return {
    score, grade, label, counted,
    onTimePct: Math.round((onTime / counted) * 100),
    autopayFirstTry: first, paidOnRetry: retry, paidLate: late, overdueNow: overdue,
    avgDaysLate: late ? Math.round(lateDays / late) : 0,
    bounces, cashLate, onlineLate, brokenPromises: broken, mandateIssue, tip,
  };
}

// ─── Alerts ─────────────────────────────────────────────────────────────
export interface Alert {
  id: string;
  at: string; // ISO
  tone: 'rose' | 'amber' | 'emerald' | 'slate';
  title: string;
  text: string;
  customerId: string;
}

export function alerts(data: Data, now = new Date()): Alert[] {
  const s = data.settings;
  const name = (id: string) => data.customers.find((c) => c.id === id)?.name ?? 'Customer';
  const plansById = new Map(data.plans.map((p) => [p.id, p]));
  const out: Alert[] = [];
  const since = now.getTime() - 3 * 86_400_000;
  const today = toISODate(now);

  for (const due of data.dues) {
    const plan = plansById.get(due.planId);
    due.attempts.forEach((a, i) => {
      if (new Date(a.at).getTime() < since) return;
      if (a.ok) {
        out.push({ id: a.id, at: a.at, tone: 'emerald', customerId: due.customerId, title: `AutoPay received from ${name(due.customerId)}`, text: `₹${a.amount.toLocaleString('en-IN')} · ${plan?.name ?? ''}${i > 0 ? ` · on retry ${i}` : ''}` });
      } else {
        const next = nextAttemptAt(due, plan);
        out.push({
          id: a.id, at: a.at, tone: 'rose', customerId: due.customerId,
          title: `AutoPay bounced for ${name(due.customerId)}`,
          text: `${a.reason}. ${next ? `Next try ${next.toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.` : 'No retries left.'}`,
        });
      }
    });
    const st = dueStatus(due, s, now);
    if (st === 'OVERDUE' && daysLate(due, now) <= s.graceDays + 1) {
      const at = parseDate(due.dueDate);
      at.setDate(at.getDate() + s.graceDays);
      out.push({ id: `${due.id}-od`, at: at.toISOString(), tone: 'rose', customerId: due.customerId, title: `${name(due.customerId)} is now overdue`, text: `${plan?.name ?? ''} of ₹${due.amount.toLocaleString('en-IN')} was due ${due.dueDate}. Collect it manually.` });
    }
    if (due.promise?.date === today && st !== 'PAID') {
      out.push({ id: `${due.id}-pr`, at: startOfToday(now).toISOString(), tone: 'amber', customerId: due.customerId, title: `${name(due.customerId)} promised to pay today`, text: due.promise.note || `₹${outstanding(due, s, now).toLocaleString('en-IN')} pending.` });
    }
  }

  for (const p of data.plans) {
    if (!p.mandate) continue;
    if (p.mandate.status === 'PAUSED' || p.mandate.status === 'REVOKED') {
      out.push({ id: `${p.id}-m`, at: p.mandate.createdAt, tone: 'amber', customerId: p.customerId, title: `${name(p.customerId)} ${p.mandate.status === 'PAUSED' ? 'paused' : 'cancelled'} AutoPay`, text: `${p.name}: collect manually until AutoPay is back on.` });
    }
    if (p.mandate.status === 'PENDING') {
      out.push({ id: `${p.id}-pa`, at: p.mandate.createdAt, tone: 'slate', customerId: p.customerId, title: `Waiting for ${name(p.customerId)} to approve AutoPay`, text: `${p.name}: approval link sent on WhatsApp.` });
    }
  }

  return out.sort((a, b) => b.at.localeCompare(a.at));
}
