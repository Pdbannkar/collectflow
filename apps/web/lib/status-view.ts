/**
 * "Track your autopay": the data behind the public status page /s/{token}, and the customer
 * message log shown to the business.
 *
 * StatusView has the same shape as the API's GET /public/status/:token
 * (apps/api/src/public-status/public-status.service.ts). Keep the two in step.
 */
import {
  Data, Due, Plan, NotifyEvent, SentMessage, Settings,
  buildDues, runAutopay, dueStatus, totalDue, paidOn, nextAttemptAt, canDebit, preDebitNoticeAt,
  attemptSlots, parseDate, MAX_ATTEMPTS,
} from './engine';

export type InstalmentState =
  | 'PAID' | 'SCHEDULED' | 'NOTIFIED' | 'DUE' | 'PROCESSING' | 'FAILED' | 'RETRY_SCHEDULED' | 'OVERDUE' | 'PAUSED' | 'CANCELLED';

export interface StatusInstalment {
  no: number;
  dueDate: string; // yyyy-mm-dd
  amount: number;
  state: InstalmentState;
  paidOn: string | null;
  /** "Autopay", or how it was paid by hand: Cash, UPI, Bank Transfer, Cheque, Payment Link */
  method: string | null;
  failureReason: string | null;
  nextRetryAt: string | null; // ISO
  attempts: { at: string; ok: boolean; reason?: string | null }[];
}

export interface StatusView {
  business: { name: string; phone: string | null; verified: boolean };
  customer: { name: string; phone: string; ref?: string | null };
  plan: {
    name: string;
    frequency: string;
    amount: number;
    openEnded: boolean;
    method: string; // UPI_AUTOPAY | MANUAL ...
    status: string; // ACTIVE | PAUSED | ...
    mandateStatus: string | null; // PENDING | ACTIVE | PAUSED | REVOKED/CANCELLED
    startDate: string;
  };
  summary: { total: number | null; paid: number; paidAutopay: number; paidManual: number; scheduled: number; overdue: number; paused: number };
  instalments: StatusInstalment[];
  payLink: string | null;
  generatedAt: string;
  /** true when built from this browser's demo data rather than the server */
  demo?: boolean;
}

/** 128-bit random, URL-safe (22 chars). */
export function newStatusToken() {
  // No Web Crypto (old server runtimes): leave it empty; the browser fills it in on load.
  if (typeof crypto === 'undefined' || !crypto.getRandomValues) return '';
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...Array.from(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const maskPhone = (p: string) => (p.length >= 10 ? `${p.slice(0, 2)}${'X'.repeat(p.length - 5)}${p.slice(-3)}` : p);

export function statusUrl(token: string) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/s/${token}`;
}

function instalmentOf(due: Due, plan: Plan, s: Settings, now: Date): StatusInstalment {
  const st = dueStatus(due, s, now);
  const amount = totalDue(due, s, now);
  const lastFail = [...due.attempts].reverse().find((a) => !a.ok);
  const paidAttempt = due.attempts.find((a) => a.ok);
  const paused = plan.status === 'PAUSED' || plan.mandate?.status === 'PAUSED';
  const next = nextAttemptAt(due, plan);

  let state: InstalmentState;
  if (st === 'PAID') state = 'PAID';
  else if (st === 'OVERDUE') state = 'OVERDUE';
  else if (paused) state = 'PAUSED';
  else if (st === 'UPCOMING') state = canDebit(plan) && now >= preDebitNoticeAt(due.dueDate) ? 'NOTIFIED' : 'SCHEDULED';
  else if (st === 'BOUNCED') state = next ? 'RETRY_SCHEDULED' : 'FAILED';
  else state = 'DUE';

  const lastCollection = due.collections[due.collections.length - 1];
  return {
    no: due.seq,
    dueDate: due.dueDate,
    amount,
    state,
    paidOn: st === 'PAID' ? paidOn(due, s, now) : null,
    method: st === 'PAID' ? (paidAttempt && !due.collections.length ? 'Autopay' : lastCollection?.mode ?? 'Autopay') : null,
    failureReason: st !== 'PAID' ? lastFail?.reason ?? null : null,
    nextRetryAt: st !== 'PAID' && next ? next.toISOString() : null,
    attempts: due.attempts.map((a) => ({ at: a.at, ok: a.ok, reason: a.reason ?? null })),
  };
}

/** Builds the status page from the demo data saved in this browser. */
export function demoStatusView(raw: Data, token: string, now = new Date()): StatusView | null {
  const plan0 = raw.plans.find((p) => p.statusToken === token);
  if (!plan0) return null;
  // Bring dues and AutoPay up to date, exactly as the dashboard does every minute.
  const extra = raw.plans.filter((p) => p.status === 'ACTIVE').flatMap((p) => buildDues(p, raw.dues, now));
  const data = runAutopay(extra.length ? { ...raw, dues: [...raw.dues, ...extra] } : raw, now);
  const plan = data.plans.find((p) => p.id === plan0.id)!;
  const customer = data.customers.find((c) => c.id === plan.customerId);
  const s = data.settings;

  const instalments = data.dues
    .filter((d) => d.planId === plan.id)
    .sort((a, b) => a.seq - b.seq)
    .map((d) => instalmentOf(d, plan, s, now));

  const sum = (f: (i: StatusInstalment) => boolean) => instalments.filter(f).reduce((t, i) => t + i.amount, 0);
  const paid = sum((i) => i.state === 'PAID');
  const paidAutopay = sum((i) => i.state === 'PAID' && i.method === 'Autopay');

  return {
    business: { name: s.businessName || 'Your business', phone: s.businessPhone || null, verified: true },
    customer: { name: customer?.name ?? 'Customer', phone: maskPhone(customer?.phone ?? ''), ref: customer?.refId ?? null },
    plan: {
      name: plan.name,
      frequency: plan.frequency,
      amount: plan.amount,
      openEnded: plan.count === null,
      method: plan.mandate ? 'UPI_AUTOPAY' : 'MANUAL',
      status: plan.status,
      mandateStatus: plan.mandate?.status ?? null,
      startDate: plan.startDate,
    },
    summary: {
      total: plan.count === null ? null : sum((i) => i.state !== 'CANCELLED'),
      paid,
      paidAutopay,
      paidManual: paid - paidAutopay,
      scheduled: sum((i) => !['PAID', 'OVERDUE', 'PAUSED', 'CANCELLED'].includes(i.state)),
      overdue: sum((i) => i.state === 'OVERDUE'),
      paused: sum((i) => i.state === 'PAUSED'),
    },
    instalments,
    payLink: null,
    generatedAt: now.toISOString(),
    demo: true,
  };
}

// ─── Customer message log ───────────────────────────────────────────────
export const EVENT_LABEL: Record<NotifyEvent, string> = {
  PRE_DEBIT_NOTICE: 'Pre-debit notice',
  PAYMENT_SUCCESS: 'Payment received',
  PAYMENT_FAILED: 'Payment failed',
  RETRY_SCHEDULED: 'Retry scheduled',
  PAYMENT_OVERDUE: 'Payment overdue',
  MANDATE_REQUESTED: 'AutoPay link sent',
  MANDATE_ACTIVE: 'AutoPay activated',
  MANDATE_PAUSED: 'AutoPay paused',
  MANDATE_CANCELLED: 'AutoPay cancelled',
  STATUS_LINK: 'Status link shared',
};

export const EVENT_HELP: Record<NotifyEvent, string> = {
  PRE_DEBIT_NOTICE: 'The day before each AutoPay debit',
  PAYMENT_SUCCESS: 'When a payment is received',
  PAYMENT_FAILED: 'When an AutoPay debit fails (once a day)',
  RETRY_SCHEDULED: 'Before a missed payment is retried on a later day',
  PAYMENT_OVERDUE: 'When all AutoPay tries fail',
  MANDATE_REQUESTED: 'When you create a mandate, with the approval link',
  MANDATE_ACTIVE: 'When the customer approves AutoPay',
  MANDATE_PAUSED: 'When the customer pauses AutoPay',
  MANDATE_CANCELLED: 'When the customer cancels AutoPay',
  STATUS_LINK: 'When you press "Send on WhatsApp"',
};

export interface LogEntry {
  id: string;
  event: NotifyEvent;
  at: string; // ISO
  planId?: string;
  detail: string;
  auto: boolean;
  via: string;
}

const fmt = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const day = (iso: string) => iso.slice(0, 10);
const nice = (d: string | Date) => (typeof d === 'string' ? parseDate(d) : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Messages a customer has been sent. Automatic ones are worked out from what happened to their
 * payments (the same rules the API uses); manual ones come from data.messages.
 */
export function messageLog(data: Data, customerId: string, now = new Date()): LogEntry[] {
  const s = data.settings;
  const on = (e: NotifyEvent) => s.notify?.[e] !== false;
  const out: LogEntry[] = [];
  const auto = 'WhatsApp API';

  for (const plan of data.plans.filter((p) => p.customerId === customerId)) {
    const m = plan.mandate;
    if (m?.activeSince && on('MANDATE_ACTIVE')) {
      out.push({ id: `${plan.id}-ma`, event: 'MANDATE_ACTIVE', at: m.activeSince, planId: plan.id, detail: `${plan.name} · ${fmt(plan.amount)}`, auto: true, via: auto });
    }
    if (m && (m.status === 'PAUSED' || m.status === 'REVOKED')) {
      const e: NotifyEvent = m.status === 'PAUSED' ? 'MANDATE_PAUSED' : 'MANDATE_CANCELLED';
      if (on(e)) out.push({ id: `${plan.id}-mp`, event: e, at: m.createdAt, planId: plan.id, detail: plan.name, auto: true, via: auto });
    }

    for (const due of data.dues.filter((d) => d.planId === plan.id)) {
      const amt = fmt(due.amount);
      const notice = preDebitNoticeAt(due.dueDate);
      const since = m?.activeSince ? new Date(m.activeSince) : null;
      if (m && since && notice >= since && notice <= now && on('PRE_DEBIT_NOTICE')) {
        out.push({ id: `${due.id}-pd`, event: 'PRE_DEBIT_NOTICE', at: notice.toISOString(), planId: plan.id, detail: `${amt} on ${nice(due.dueDate)}`, auto: true, via: auto });
      }
      const failDays = new Set<string>();
      due.attempts.forEach((a, i) => {
        if (a.ok) {
          if (on('PAYMENT_SUCCESS')) out.push({ id: `${a.id}-ok`, event: 'PAYMENT_SUCCESS', at: a.at, planId: plan.id, detail: `${fmt(a.amount)} by AutoPay`, auto: true, via: auto });
          return;
        }
        if (!failDays.has(day(a.at)) && on('PAYMENT_FAILED')) {
          failDays.add(day(a.at));
          out.push({ id: `${a.id}-f`, event: 'PAYMENT_FAILED', at: a.at, planId: plan.id, detail: `${amt} · ${a.reason ?? 'Declined'}`, auto: true, via: auto });
        }
        // Retry on a later day → "retry scheduled" the day before at 10 AM
        const slots = attemptSlots(due.dueDate);
        const nextSlot = slots[i + 1];
        if (i + 1 < MAX_ATTEMPTS && nextSlot && day(nextSlot.toISOString()) !== day(a.at) && on('RETRY_SCHEDULED')) {
          const at = new Date(nextSlot);
          at.setDate(at.getDate() - 1);
          at.setHours(10, 0, 0, 0);
          const when = at < new Date(a.at) ? new Date(a.at) : at;
          if (when <= now && !due.attempts.slice(i + 1).some((x) => new Date(x.at) <= when && x.ok)) {
            out.push({ id: `${a.id}-r`, event: 'RETRY_SCHEDULED', at: when.toISOString(), planId: plan.id, detail: `${amt} will be retried on ${nice(nextSlot)}`, auto: true, via: auto });
          }
        }
      });
      for (const k of due.collections) {
        if (on('PAYMENT_SUCCESS')) out.push({ id: `${k.id}-ok`, event: 'PAYMENT_SUCCESS', at: k.recordedAt, planId: plan.id, detail: `${fmt(k.amount)} by ${k.mode}`, auto: true, via: auto });
      }
      const st = dueStatus(due, s, now);
      if (st === 'OVERDUE' && on('PAYMENT_OVERDUE')) {
        const at = parseDate(due.dueDate);
        at.setDate(at.getDate() + s.graceDays);
        at.setHours(10, 0, 0, 0);
        if (at <= now) out.push({ id: `${due.id}-od`, event: 'PAYMENT_OVERDUE', at: at.toISOString(), planId: plan.id, detail: `${fmt(totalDue(due, s, now))} due ${nice(due.dueDate)}`, auto: true, via: auto });
      }
    }
  }

  for (const msg of (data.messages ?? []).filter((x: SentMessage) => x.customerId === customerId)) {
    const plan = data.plans.find((p) => p.id === msg.planId);
    out.push({ id: msg.id, event: msg.event, at: msg.at, planId: msg.planId, detail: plan?.name ?? '', auto: false, via: msg.via });
  }

  return out.sort((a, b) => b.at.localeCompare(a.at));
}
