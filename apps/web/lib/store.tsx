'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  Data, Customer, Plan, Due, OneTime, Settings, PayMode, Frequency, PaymentRail, Scorecard, Alert, DueStatus, Behaviour,
  WalletTransaction, CreditReport, StaffMember, KycDocItem, SettlementItem, BankAccountSummary, CREDIT_REPORT_COST, isEnachAllowed,
  buildDues, runAutopay, dueStatus, outstanding, scorecard, alerts as buildAlerts, toISODate, startOfToday,
  addPeriods, daysBetween, simulateDebit, nextAttemptAt, paidAmount, MAX_ATTEMPTS, canDebit, isNonPeak,
} from './engine';
import { INDUSTRIES, IndustryConfig, Industry, SAMPLE } from './industry';
import { newStatusToken } from './status-view';
import { api } from './auth';
import { useSession } from '@/components/auth-gate';
import type { NotifyEvent, SentMessage } from './engine';

export * from './engine';
export { INDUSTRIES } from './industry';
export type { Industry } from './industry';

// ─── Ledger rows (what the Payments page lists) ─────────────────────────
export type PayStatus = 'SUCCESS' | 'PENDING' | 'FAILED';
export type PayMethod = 'UPI AutoPay' | 'eNACH' | PayMode;

export interface Payment {
  id: string;
  customerId: string;
  planId?: string;
  dueId?: string;
  amount: number;
  method: PayMethod;
  status: PayStatus;
  date: string; // ISO collected date
  dueDate?: string; // yyyy-mm-dd scheduled date
  reason?: string;
  ref?: string;
  by?: string;
}

export type Sheet =
  | { type: 'customer' }
  | { type: 'plan'; customerId?: string }
  | { type: 'collect'; customerId?: string; dueId?: string }
  | { type: 'promise'; dueId: string }
  /** 3-Step Create Mandate Link Wizard */
  | { type: 'mandate'; phone?: string; name?: string }
  /** The AutoPay approval link, with a QR code and a WhatsApp button */
  | { type: 'link'; url: string; who: string; phone?: string }
  | { type: 'wallet' }
  | { type: 'calendar' }
  | { type: 'help' }
  | { type: 'credit-report'; phone?: string; name?: string }
  | null;

const uid = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ─── Sample data ────────────────────────────────────────────────────────
const NAMES = ['Aarav Sharma', 'Kavita Deshmukh', 'Sunil Verma', 'Pooja Iyer', 'Nitin Kulkarni', 'Mohit Rao'];
const PHONES = ['9811122233', '9822334455', '9833445566', '9844556677', '9855667788', '9866778899'];

export const DEFAULT_SETTINGS: Settings = {
  industry: 'EDUCATION',
  businessName: '',
  graceDays: 3,
  lateFee: { enabled: true, afterDays: 5, amount: 100 },
  reminders: true,
  receipts: true,
};

export function seed(industry: Industry, now = new Date()): Data {
  const cfg = INDUSTRIES[industry];
  const sample = SAMPLE[industry];
  const today = startOfToday(now);

  // start date so that, after `paid` instalments, the next one falls `offset` days from today
  const startFor = (paid: number, offset: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    d.setMonth(d.getMonth() - paid);
    return toISODate(d);
  };

  const behaviours: Behaviour[] = ['GOOD', 'SALARY', 'GOOD', 'GOOD', 'RISKY', 'GOOD'];
  const customers: Customer[] = NAMES.map((name, i) => ({
    id: `C${i + 1}`,
    name,
    phone: PHONES[i],
    refId: sample.refs[i],
    behaviour: behaviours[i],
    ...(i === 0 ? { pan: 'ABCPS1234A', panVerified: true } : {}),
  }));

  // [history paid, next due offset in days, autopay?]
  const shape: [number, number, boolean][] = [
    [7, 13, true], // C1 always pays on first try
    [8, 0, true], // C2 due today, bounces until salary arrives
    [5, -2, false], // C3 pays by hand, 2 days late now
    [4, 5, true], // C4 good
    [3, -10, true], // C5 AutoPay keeps bouncing → overdue
    [6, 6, true], // C6 paused AutoPay (or locked mandate for lending)
  ];

  const plans: Plan[] = shape.map(([paid, offset, autopay], i) => {
    const start = startFor(paid, offset);
    const createdAt = new Date(start + 'T09:00:00');
    createdAt.setDate(createdAt.getDate() - 2);
    return {
      id: `P${i + 1}`,
      customerId: `C${i + 1}`,
      name: sample.plans[i].name,
      amount: sample.plans[i].amount,
      frequency: 'MONTHLY' as Frequency,
      count: cfg.defaultOpenEnded ? null : paid + 6,
      startDate: start,
      status: 'ACTIVE' as const,
      mandate: autopay
        ? {
            status: 'ACTIVE' as const,
            locked: cfg.lockedMandate,
            umrn: `PAYU${(100000 + i * 7919).toString()}`,
            createdAt: createdAt.toISOString(),
            activeSince: createdAt.toISOString(),
          }
        : null,
      statusToken: newStatusToken(),
    };
  });

  let data: Data = {
    settings: { ...DEFAULT_SETTINGS, industry, businessName: sample.business, businessPhone: '9820011223' },
    customers,
    plans,
    dues: plans.flatMap((p) => buildDues(p, [], now)),
    oneTimes: [],
    walletBalance: 0,
    walletTxns: [],
    creditReports: [],
    staffMembers: [
      { id: 'S1', name: 'Rajesh Kumar (Owner)', phone: '9820011223', role: 'ADMIN', isActive: true, createdAt: today.toISOString() },
      { id: 'S2', name: 'Priya Nair', phone: '9820044556', role: 'AGENT', isActive: true, createdAt: today.toISOString() },
    ],
    kycDocuments: [
      { id: 'KD1', docType: 'PAN', fileName: 'business_pan_card.pdf', fileUrl: '#pan-doc', status: 'APPROVED', uploadedAt: new Date(today.getTime() - 15 * 86_400_000).toISOString() },
      { id: 'KD2', docType: 'UDYAM', fileName: 'udyam_certificate.pdf', fileUrl: '#udyam-doc', status: 'APPROVED', uploadedAt: new Date(today.getTime() - 14 * 86_400_000).toISOString() },
      { id: 'KD3', docType: 'GSTIN', fileName: 'gst_registration.pdf', fileUrl: '#gst-doc', status: 'PENDING', uploadedAt: new Date(today.getTime() - 2 * 86_400_000).toISOString() },
    ],
    bankAccount: {
      holderName: sample.business,
      maskedAccount: '************4821',
      ifsc: 'HDFC0001234',
      verified: true,
    },
    settlements: [
      {
        id: 'STL01',
        grossAmount: 18500,
        platformFee: 218.3,
        netAmount: 18281.7,
        utrNumber: 'HDFCR52026121400918231',
        status: 'SETTLED',
        settledAt: new Date(today.getTime() - 2 * 86_400_000).toISOString(),
      },
      {
        id: 'STL02',
        grossAmount: 24000,
        platformFee: 283.2,
        netAmount: 23716.8,
        utrNumber: 'HDFCR52026120900447110',
        status: 'SETTLED',
        settledAt: new Date(today.getTime() - 7 * 86_400_000).toISOString(),
      },
    ],
  };
  data = runAutopay(data, now);
  // Ensure successful AutoPay attempts carry realistic UTR numbers for display
  data.dues = data.dues.map((d) => ({
    ...d,
    attempts: d.attempts.map((a, idx) => (a.ok && !a.ref ? { ...a, ref: `UTR${d.seq}0${idx}${Math.abs(d.id.charCodeAt(1) * 7919) % 900000 + 100000}` } : a)),
  }));

  // History: anything older than 20 days that AutoPay did not clear was collected by hand.
  const h = (s: string) => {
    let x = 0;
    for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 1000;
    return x / 1000;
  };
  data.dues = data.dues.map((d) => {
    if (daysBetween(d.dueDate, now) <= 20 || paidAmount(d) >= d.amount) return d;
    const c = customers.find((x) => x.id === d.customerId)!;
    const r = h(d.id);
    const delay = c.behaviour === 'RISKY' ? 4 + Math.round(r * 8) : r < 0.5 ? 0 : 2 + Math.round(r * 7);
    const paidDate = new Date(d.dueDate + 'T00:00:00');
    paidDate.setDate(paidDate.getDate() + delay);
    const mode: PayMode = r < 0.6 ? 'Cash' : 'UPI';
    const fee = DEFAULT_SETTINGS.lateFee.enabled && delay >= DEFAULT_SETTINGS.lateFee.afterDays ? DEFAULT_SETTINGS.lateFee.amount : 0;
    return {
      ...d,
      collections: [{
        id: `${d.id}-c1`, amount: d.amount + fee - paidAmount(d), date: toISODate(paidDate),
        recordedAt: paidDate.toISOString(), mode, by: 'Owner', ref: mode === 'UPI' ? `UTR${Math.round(r * 1e9)}` : undefined,
      }],
    };
  });

  // C5 promised to pay in 2 days
  const promiseDate = new Date(today);
  promiseDate.setDate(promiseDate.getDate() + 2);
  const c5Due = data.dues.filter((d) => d.customerId === 'C5' && d.dueDate <= toISODate(today)).pop();
  if (c5Due) {
    c5Due.promise = { date: toISODate(promiseDate), note: 'Will pay after getting salary', madeOn: toISODate(new Date(today.getTime() - 86_400_000)) };
  }

  // C6 paused AutoPay yesterday (customers can't do this on locked lending mandates)
  if (!cfg.lockedMandate) {
    const p6 = data.plans.find((p) => p.id === 'P6')!;
    const yesterday = new Date(now.getTime() - 86_400_000);
    p6.mandate = { ...p6.mandate!, status: 'PAUSED', createdAt: yesterday.toISOString() };
  }

  // A one-time payment
  const ot = new Date(today);
  ot.setDate(ot.getDate() - 5);
  data.oneTimes = [{
    id: 'O1', customerId: 'C3', amount: cfg.due === 'Rent' ? 10000 : 1500,
    date: toISODate(ot), recordedAt: ot.toISOString(), mode: 'Cash',
    note: cfg.due === 'Rent' ? 'Security deposit' : 'Registration charge', by: 'Owner',
  }];

  return data;
}

// ─── Store ──────────────────────────────────────────────────────────────
interface StoreValue extends Data {
  now: Date;
  cfg: IndustryConfig;
  payments: Payment[];
  alerts: Alert[];
  customerById: (id: string) => Customer | undefined;
  planById: (id: string) => Plan | undefined;
  dueById: (id: string) => Due | undefined;
  statusOf: (due: Due) => DueStatus;
  outstandingOf: (due: Due) => number;
  scoreOf: (customerId: string) => Scorecard;
  /** Unpaid dues of a customer, oldest first (excluding future dues) */
  openDues: (customerId?: string) => Due[];

  /** true for a signed-in business (data lives on the server); false for the sample-data demo */
  live: boolean;
  /** true until the first server load finishes (live only) */
  loading: boolean;
  addCustomer: (c: Omit<Customer, 'id'> & { panProof?: string }) => Promise<Customer | null>;
  /** 'link' when the AutoPay link sheet was opened (keep it on screen), 'done' when finished, false on error. */
  addPlan: (p: {
    customerId: string; name: string; amount: number; frequency: Frequency; count: number | null; startDate: string; autopay: boolean;
    method?: PaymentRail; notes?: string; penalty?: boolean;
    /** Name and mobile for the link sheet, when the customer was only just added (the list may not have it yet). */
    contact?: { name: string; phone: string };
  }) => Promise<'done' | 'link' | false>;
  /** Creates a mandate link directly (used by the 3-step Create Mandate Link wizard) and returns its link details without closing the wizard. */
  createMandateLink: (p: {
    customerId: string; name: string; amount: number; frequency: Frequency; count: number | null; startDate: string;
    method: PaymentRail; notes?: string; penalty?: boolean;
  }) => Promise<{ id: string; approvalUrl: string; statusToken?: string; whatsappSent?: boolean } | null>;
  /** Live: a fresh (or the pending) PayU AutoPay approval link for the plan */
  requestMandate: (planId: string) => Promise<string | null>;
  /** Live: business cancels AutoPay at PayU */
  cancelMandate: (planId: string) => Promise<void>;
  togglePlan: (id: string) => void;
  approveMandate: (planId: string) => void;
  setMandateStatus: (planId: string, status: 'PAUSED' | 'REVOKED' | 'ACTIVE') => void;
  rehit: (dueId: string) => void;
  /** False when the server did not save it. */
  collect: (p: { customerId: string; dueId?: string; amount: number; date: string; mode: PayMode; ref?: string; by?: string; note?: string }) => Promise<boolean>;
  setPromise: (dueId: string, date: string, note?: string) => void;
  clearPromise: (dueId: string) => void;
  waiveLateFee: (dueId: string) => void;
  sendPaymentLink: (dueId: string) => void;
  remind: (customerId: string) => void;
  /** Stops the old status link working and makes a new one */
  rotateStatusLink: (planId: string) => void;
  logMessage: (m: { customerId: string; planId?: string; event: NotifyEvent; via: SentMessage['via'] }) => void;
  updateSettings: (s: Partial<Settings>) => void;
  addWalletMoney: (amount: number, mode?: string) => Promise<boolean>;
  requestCreditReport: (phone: string, customerName?: string) => Promise<CreditReport | null>;
  completeCreditReport: (reportId: string) => Promise<CreditReport | null>;
  addStaffMember: (m: { name: string; phone: string; role: 'ADMIN' | 'AGENT' }) => Promise<boolean>;
  removeStaffMember: (id: string) => Promise<void>;
  uploadKycDocument: (d: { docType: KycDocItem['docType']; fileName: string; fileUrl: string }) => Promise<boolean>;
  requestBankChange: (note: string) => Promise<void>;
  loadSample: (industry: Industry) => void;
  resetDemo: () => void;

  sheet: Sheet;
  openSheet: (s: Sheet) => void;
  closeSheet: () => void;
  toast: string;
  showToast: (msg: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);
export const STORAGE_KEY = 'collectflow_demo_v4';

/** Data saved before status links existed gets a token for every plan. */
export function migrate(d: Data): Data {
  const base = d.plans.every((p) => p.statusToken) && d.messages ? d : { ...d, messages: d.messages ?? [], plans: d.plans.map((p) => (p.statusToken ? p : { ...p, statusToken: newStatusToken() })) };
  return {
    ...base,
    walletBalance: base.walletBalance ?? 0,
    walletTxns: base.walletTxns ?? [],
    creditReports: base.creditReports ?? [],
    staffMembers: base.staffMembers ?? [],
    kycDocuments: base.kycDocuments ?? [],
    settlements: base.settlements ?? [],
  };
}

function initialIndustry(): Industry {
  return 'EDUCATION';
}

const EMPTY: Data = {
  settings: DEFAULT_SETTINGS, customers: [], plans: [], dues: [], oneTimes: [], messages: [],
  walletBalance: 0, walletTxns: [], creditReports: [], staffMembers: [], kycDocuments: [], settlements: [],
};

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { demo } = useSession();
  const live = !demo;
  const [data, setData] = useState<Data>(() => (live ? EMPTY : seed(initialIndustry())));
  const [now, setNow] = useState(() => new Date());
  const [loaded, setLoaded] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState('');

  /** Live: reload everything from the server (after every change, and every minute). */
  const reload = useCallback(async () => {
    const d = await api<Data>('/workspace');
    setData({ ...d, messages: d.messages ?? [] });
    setNow(new Date());
  }, []);

  // Live: load from the server and refresh every minute (AutoPay runs on the server).
  useEffect(() => {
    if (!live) return;
    let stop = false;
    const load = () => reload().catch((e) => !stop && setToast(e?.message || 'Could not load your data.')).finally(() => !stop && setLoaded(true));
    load();
    const id = window.setInterval(load, 60_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [live, reload]);

  // Demo: load saved sample data, then keep the simulated AutoPay engine ticking every minute.
  useEffect(() => {
    if (live) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setData(migrate(JSON.parse(raw)));
      else setData((d) => migrate(d));
    } catch {}
    setLoaded(true);
  }, [live]);

  useEffect(() => {
    if (!loaded || live) return;
    const tick = () => {
      const t = new Date();
      setNow(t);
      setData((d) => {
        const extra = d.plans.filter((p) => p.status === 'ACTIVE').flatMap((p) => buildDues(p, d.dues, t));
        const next = extra.length ? { ...d, dues: [...d.dues, ...extra] } : d;
        return runAutopay(next, t);
      });
    };
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [loaded, live]);

  useEffect(() => {
    if (loaded && !live) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data, loaded, live]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? '' : t)), 3500);
  }, []);

  const value = useMemo<StoreValue>(() => {
    const s = data.settings;
    const cfg = INDUSTRIES[s.industry];
    const customerById = (id: string) => data.customers.find((c) => c.id === id);
    const planById = (id: string) => data.plans.find((p) => p.id === id);
    const dueById = (id: string) => data.dues.find((d) => d.id === id);
    const statusOf = (due: Due) => dueStatus(due, s, now);
    const outstandingOf = (due: Due) => outstanding(due, s, now);
    const scores = new Map<string, Scorecard>();
    const scoreOf = (id: string) => {
      if (!scores.has(id)) scores.set(id, scorecard(id, data, now));
      return scores.get(id)!;
    };
    const openDues = (customerId?: string) =>
      data.dues
        .filter((d) => (!customerId || d.customerId === customerId) && statusOf(d) !== 'PAID' && statusOf(d) !== 'UPCOMING')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    // Ledger
    const payments: Payment[] = [
      ...data.dues.flatMap((d) => {
        const plan = planById(d.planId);
        const railMethod: PayMethod = plan?.method === 'ENACH' ? 'eNACH' : 'UPI AutoPay';
        return [
          ...d.attempts.map<Payment>((a) => ({
            id: a.id, customerId: d.customerId, planId: d.planId, dueId: d.id, amount: a.amount,
            method: railMethod, status: a.ok ? 'SUCCESS' : 'FAILED', date: a.at, dueDate: d.dueDate, reason: a.reason, ref: a.ref,
          })),
          ...d.collections.map<Payment>((c) => ({
            id: c.id, customerId: d.customerId, planId: d.planId, dueId: d.id, amount: c.amount,
            method: c.mode, status: 'SUCCESS', date: c.recordedAt.slice(0, 10) === c.date ? c.recordedAt : new Date(c.date + 'T12:00:00').toISOString(),
            dueDate: d.dueDate, ref: c.ref, by: c.by,
          })),
        ];
      }),
      ...data.oneTimes.map<Payment>((o) => ({
        id: o.id, customerId: o.customerId, amount: o.amount, method: o.mode, status: 'SUCCESS',
        date: o.recordedAt.slice(0, 10) === o.date ? o.recordedAt : new Date(o.date + 'T12:00:00').toISOString(), ref: o.ref, by: o.by,
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    const name = (id: string) => customerById(id)?.name ?? 'customer';

    /** Live: run an API call, reload the data, and toast the result or the server's error. */
    const call = async <T,>(fn: () => Promise<T>, ok?: string | ((r: T) => string)): Promise<T | null> => {
      try {
        const r = await fn();
        await reload().catch(() => undefined);
        if (ok) showToast(typeof ok === 'function' ? ok(r) : ok);
        return r;
      } catch (e: any) {
        showToast(e?.message || 'Something went wrong. Please try again.');
        return null;
      }
    };

    // Show the approval link with a QR code and a WhatsApp button (it used to be copied silently).
    const showLink = (url: string, customerId: string, contact?: { name: string; phone: string }) => {
      const c = contact ?? data.customers.find((x) => x.id === customerId);
      setSheet({ type: 'link', url, who: c?.name ?? 'your customer', phone: c?.phone });
    };

    return {
      ...data,
      now,
      cfg,
      live,
      loading: live && !loaded,
      payments,
      alerts: buildAlerts(data, now),
      customerById, planById, dueById, statusOf, outstandingOf, scoreOf, openDues,

      addCustomer: async (c) => {
        if (live) return call(() => api<Customer>('/workspace/customers', { method: 'POST', json: c }));
        // Demo data only: no real check ran, so nothing is marked verified.
        const { panProof: _proof, ...rest } = c;
        const created = { ...rest, panVerified: false, id: uid('C') };
        setData((d) => ({ ...d, customers: [created, ...d.customers] }));
        return created;
      },

      requestMandate: async (planId) => {
        if (!live) return null;
        const plan = planById(planId);
        const r = await call(() => api<{ url: string }>(`/workspace/plans/${planId}/mandate`, { method: 'POST', json: { locked: cfg.lockedMandate } }));
        if (r?.url) showLink(r.url, plan?.customerId ?? '');
        return r?.url ?? null;
      },

      cancelMandate: async (planId) => {
        if (!live) return;
        await call(() => api(`/workspace/plans/${planId}/mandate`, { method: 'DELETE' }), 'AutoPay cancelled. Collect future payments manually.');
      },

      addPlan: async ({ autopay, contact, ...p }) => {
        if (live) {
          const r = await call(
            () => api<{ id: string; approvalUrl?: string }>('/workspace/plans', { method: 'POST', json: { ...p, autopay, locked: cfg.lockedMandate } }),
            autopay ? undefined : `Plan created for ${name(p.customerId)}.`,
          );
          if (!r) return false;
          if (r.approvalUrl) {
            showLink(r.approvalUrl, p.customerId, contact);
            return 'link';
          }
          return 'done';
        }
        const created: Plan = {
          ...p,
          id: uid('P'),
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
          statusToken: newStatusToken(),
          mandate: autopay
            ? { status: 'PENDING', locked: cfg.lockedMandate, method: p.method ?? 'UPI_AUTOPAY', umrn: `PAYU${Date.now().toString().slice(-8)}`, createdAt: new Date().toISOString() }
            : null,
        };
        setData((d) => ({ ...d, plans: [created, ...d.plans], dues: [...d.dues, ...buildDues(created, [], new Date())] }));
        showToast(autopay ? `Plan created. Mandate approval link sent to ${name(p.customerId)} on WhatsApp.` : `Plan created for ${name(p.customerId)}.`);
        return 'done';
      },

      createMandateLink: async (p) => {
        if (p.method === 'ENACH' && !isEnachAllowed(p.frequency)) {
          showToast('eNACH is only available for Monthly and Quarterly frequencies.');
          return null;
        }
        if (live) {
          const r = await call(
            () => api<{ id: string; approvalUrl?: string; statusToken?: string; whatsappSent?: boolean }>('/workspace/plans', {
              method: 'POST',
              json: { ...p, autopay: true, locked: cfg.lockedMandate },
            }),
          );
          if (!r) return null;
          const fallbackUrl = typeof window !== 'undefined' ? `${window.location.origin}/s/${r.statusToken || r.id}` : `/s/${r.id}`;
          return { id: r.id, approvalUrl: r.approvalUrl || fallbackUrl, statusToken: r.statusToken, whatsappSent: r.whatsappSent };
        }
        const token = newStatusToken();
        const created: Plan = {
          ...p,
          id: uid('P'),
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
          statusToken: token,
          mandate: {
            status: 'PENDING',
            locked: cfg.lockedMandate,
            method: p.method,
            umrn: `${p.method === 'ENACH' ? 'ENACH' : 'PAYU'}${Date.now().toString().slice(-8)}`,
            createdAt: new Date().toISOString(),
          },
        };
        setData((d) => ({ ...d, plans: [created, ...d.plans], dues: [...d.dues, ...buildDues(created, [], new Date())] }));
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://collectflow.in';
        return { id: created.id, approvalUrl: `${origin}/s/${token}`, statusToken: token };
      },

      togglePlan: (id) => {
        if (live) {
          void call(() => api(`/workspace/plans/${id}/toggle`, { method: 'POST' }));
          return;
        }
        setData((d) => ({ ...d, plans: d.plans.map((p) => (p.id === id ? { ...p, status: p.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' } : p)) }));
      },

      approveMandate: (planId) => {
        if (live) return;
        const t = new Date().toISOString();
        setData((d) => runAutopay({
          ...d,
          plans: d.plans.map((p) => (p.id === planId && p.mandate ? { ...p, mandate: { ...p.mandate, status: 'ACTIVE', activeSince: t, createdAt: t } } : p)),
        }, new Date()));
        showToast('AutoPay approved. Future payments will be collected automatically.');
      },

      setMandateStatus: (planId, status) => {
        const plan = planById(planId);
        if (live || !plan?.mandate) return;
        if (plan.mandate.locked && status !== 'ACTIVE') {
          showToast('This is a locked (irrevocable) mandate. The customer cannot pause or cancel it.');
          return;
        }
        const t = new Date().toISOString();
        setData((d) => ({
          ...d,
          plans: d.plans.map((p) => (p.id === planId && p.mandate ? { ...p, mandate: { ...p.mandate, status, createdAt: t, ...(status === 'ACTIVE' ? { activeSince: t } : {}) } } : p)),
        }));
        showToast(status === 'ACTIVE' ? 'AutoPay is back on.' : `${name(plan.customerId)} ${status === 'PAUSED' ? 'paused' : 'cancelled'} AutoPay. You'll need to collect manually.`);
      },

      rehit: (dueId) => {
        const due = dueById(dueId);
        const plan = due && planById(due.planId);
        if (!due || !plan) return;
        if (live) {
          void call(
            () => api<{ status: string; reason?: string }>(`/workspace/dues/${dueId}/rehit`, { method: 'POST' }),
            (r) => r.status === 'SUCCESS' ? `₹${due.amount.toLocaleString('en-IN')} collected from ${name(due.customerId)} by AutoPay.`
              : r.status === 'FAILED' ? `Bounced again: ${r.reason ?? 'declined by the bank'}.`
              : 'Debit sent to the bank. The result usually comes back within 10 minutes.',
          );
          return;
        }
        if (!canDebit(plan)) return showToast('AutoPay is not active for this plan.');
        if (due.attempts.length >= MAX_ATTEMPTS) return showToast('All 4 AutoPay attempts are used for this payment. Send a payment link or collect manually.');
        const t = new Date();
        const res = simulateDebit(customerById(due.customerId), due, due.attempts.length);
        setData((d) => ({
          ...d,
          dues: d.dues.map((x) =>
            x.id === dueId
              ? { ...x, attempts: [...x.attempts, { id: `${x.id}-a${x.attempts.length + 1}`, at: t.toISOString(), ok: res.ok, amount: Math.max(0, x.amount - paidAmount(x)), reason: res.reason, manual: true }] }
              : x,
          ),
        }));
        const peakNote = isNonPeak(t) ? '' : ' (sent now; PayU will process it in the next non-peak window)';
        showToast(res.ok ? `₹${due.amount.toLocaleString('en-IN')} collected from ${name(due.customerId)} by AutoPay${peakNote}.` : `Bounced again: ${res.reason}. ${MAX_ATTEMPTS - due.attempts.length - 1} tries left.`);
      },

      collect: async ({ customerId, dueId, amount, date, mode, ref, by, note }) => {
        if (live) {
          // Same allocation as the demo: the chosen due first, then later unpaid dues of that plan.
          const allocations: { dueId: string; amount: number }[] = [];
          if (dueId) {
            const first = dueById(dueId);
            let left = amount;
            const order = data.dues
              .filter((x) => first && x.planId === first.planId && (x.id === dueId || x.dueDate > first.dueDate))
              .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
            for (const x of order) {
              if (left <= 0) break;
              const need = outstanding(x, data.settings, new Date());
              if (need <= 0) continue;
              const pay = Math.min(need, left);
              left -= pay;
              allocations.push({ dueId: x.id, amount: pay });
            }
          }
          const saved = await call(
            async () => {
              await api('/workspace/collections', { method: 'POST', json: { customerId, amount, date, mode, ref, by, note, allocations } });
              return true;
            },
            `₹${amount.toLocaleString('en-IN')} received from ${name(customerId)} (${mode}).`,
          );
          return !!saved;
        }
        const recordedAt = new Date().toISOString();
        setData((d) => {
          if (!dueId) {
            return { ...d, oneTimes: [{ id: uid('O'), customerId, amount, date, recordedAt, mode, ref, by, note }, ...d.oneTimes] };
          }
          const first = d.dues.find((x) => x.id === dueId)!;
          // Pay the chosen due first, then any later unpaid dues of the same plan.
          const order = d.dues
            .filter((x) => x.planId === first.planId && (x.id === dueId || x.dueDate > first.dueDate))
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
          let left = amount;
          const updates = new Map<string, Due>();
          for (const x of order) {
            if (left <= 0) break;
            const need = outstanding(x, d.settings, new Date());
            if (need <= 0) continue;
            const pay = Math.min(need, left);
            left -= pay;
            updates.set(x.id, { ...x, collections: [...x.collections, { id: uid('K'), amount: pay, date, recordedAt, mode, ref, by, note }] });
          }
          const oneTimes = left > 0
            ? [{ id: uid('O'), customerId, amount: left, date, recordedAt, mode, ref, by, note: 'Advance / extra amount' }, ...d.oneTimes]
            : d.oneTimes;
          return { ...d, dues: d.dues.map((x) => updates.get(x.id) ?? x), oneTimes };
        });
        showToast(`₹${amount.toLocaleString('en-IN')} received from ${name(customerId)} (${mode}). Receipt sent.`);
        return true;
      },

      setPromise: (dueId, date, note) => {
        if (live) {
          void call(() => api(`/workspace/dues/${dueId}/promise`, { method: 'PUT', json: { date, note } }), 'Promise saved.');
          return;
        }
        setData((d) => ({ ...d, dues: d.dues.map((x) => (x.id === dueId ? { ...x, promise: { date, note, madeOn: toISODate(new Date()) } } : x)) }));
        showToast(`Promise saved. We'll remind you on ${new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`);
      },

      clearPromise: (dueId) => {
        if (live) {
          void call(() => api(`/workspace/dues/${dueId}/promise`, { method: 'DELETE' }));
          return;
        }
        setData((d) => ({ ...d, dues: d.dues.map((x) => (x.id === dueId ? { ...x, promise: undefined } : x)) }));
      },

      waiveLateFee: (dueId) => {
        if (live) {
          void call(() => api(`/workspace/dues/${dueId}/waive`, { method: 'POST' }), 'Late fee waived.');
          return;
        }
        setData((d) => ({ ...d, dues: d.dues.map((x) => (x.id === dueId ? { ...x, lateFeeWaived: true } : x)) }));
        showToast('Late fee waived.');
      },

      sendPaymentLink: (dueId) => {
        const due = dueById(dueId);
        if (live) return showToast('PayU payment links are coming soon. For now, collect this payment manually.');
        if (due) showToast(`PayU payment link for ₹${outstanding(due, s, new Date()).toLocaleString('en-IN')} sent to ${name(due.customerId)} on WhatsApp.`);
      },

      remind: (customerId) =>
        showToast(live ? 'Automatic WhatsApp reminders start once WhatsApp is approved. Use "Send status on WhatsApp" for now.' : `Reminder sent to ${name(customerId)} on WhatsApp.`),

      rotateStatusLink: (planId) => {
        if (live) {
          void call(() => api(`/notifications/plans/${planId}/status-link/rotate`, { method: 'POST' }), 'New status link created. The old link no longer works.');
          return;
        }
        setData((d) => ({ ...d, plans: d.plans.map((p) => (p.id === planId ? { ...p, statusToken: newStatusToken() } : p)) }));
        showToast('New status link created. The old link no longer works.');
      },

      logMessage: (m) => {
        setData((d) => ({ ...d, messages: [{ ...m, id: uid('M'), at: new Date().toISOString() }, ...(d.messages ?? [])] }));
        if (live) void api('/workspace/messages', { method: 'POST', json: m }).catch(() => undefined);
      },

      updateSettings: (patch) => {
        setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
        if (live) void call(() => api('/workspace/settings', { method: 'PUT', json: patch }));
      },

      addWalletMoney: async (amount, mode = 'UPI') => {
        if (amount <= 0) return false;
        if (live) {
          const r = await call(() => api<{ balance: number }>('/workspace/wallet/topup', { method: 'POST', json: { amount, mode } }), `₹${amount.toLocaleString('en-IN')} added to your wallet.`);
          return !!r;
        }
        const txn: WalletTransaction = {
          id: uid('WT'),
          type: 'CREDIT',
          amount,
          reason: `Wallet top-up via ${mode}`,
          referenceId: `TOP${Date.now().toString().slice(-6)}`,
          createdAt: new Date().toISOString(),
        };
        setData((d) => ({
          ...d,
          walletBalance: Math.round(((d.walletBalance ?? 0) + amount) * 100) / 100,
          walletTxns: [txn, ...(d.walletTxns ?? [])],
        }));
        showToast(`₹${amount.toLocaleString('en-IN')} added to your wallet.`);
        return true;
      },

      requestCreditReport: async (phone, customerName) => {
        const cleanPhone = phone.replace(/\D/g, '').slice(-10);
        if (cleanPhone.length !== 10) return null;
        if ((data.walletBalance ?? 0) < CREDIT_REPORT_COST) {
          showToast(`Insufficient wallet balance. Need ₹${CREDIT_REPORT_COST} to check credit score.`);
          return null;
        }
        if (live) {
          return call(
            () => api<CreditReport>('/workspace/credit-reports', { method: 'POST', json: { phone: cleanPhone, customerName } }),
            `WhatsApp consent link sent to +91 ${cleanPhone}. ₹${CREDIT_REPORT_COST} will be deducted once the result arrives.`,
          );
        }
        const rep: CreditReport = {
          id: uid('CR'),
          customerName: customerName?.trim() || undefined,
          customerPhone: cleanPhone,
          consentStatus: 'PENDING_CONSENT',
          score: null,
          feeDeducted: 0,
          createdAt: new Date().toISOString(),
        };
        setData((d) => ({ ...d, creditReports: [rep, ...(d.creditReports ?? [])] }));
        showToast(`WhatsApp consent link sent to +91 ${cleanPhone}. ₹${CREDIT_REPORT_COST} is deducted only once the result is in.`);
        return rep;
      },

      completeCreditReport: async (reportId) => {
        if (live) {
          return call(
            () => api<CreditReport>(`/workspace/credit-reports/${reportId}/complete`, { method: 'POST' }),
            `Credit report retrieved. ₹${CREDIT_REPORT_COST} deducted from wallet.`,
          );
        }
        const cur = (data.creditReports ?? []).find((x) => x.id === reportId);
        if (!cur) return null;
        if (cur.consentStatus === 'COMPLETED') return cur;
        if ((data.walletBalance ?? 0) < CREDIT_REPORT_COST) {
          showToast(`Insufficient wallet balance to unlock result (₹${CREDIT_REPORT_COST} needed).`);
          return null;
        }
        // Deterministic realistic score from phone digits
        const seedNum = cur.customerPhone.split('').reduce((a, ch) => a + Number(ch) * 17, 0);
        const score = 620 + (seedNum % 220); // 620 - 839
        const completed: CreditReport = {
          ...cur,
          consentStatus: 'COMPLETED',
          score,
          feeDeducted: CREDIT_REPORT_COST,
          reportSummary: {
            bureau: 'Experian / CRIF Soft Pull',
            activeLoans: (seedNum % 3) + 1,
            overdueAccounts: score < 690 ? 1 : 0,
            creditUtilizationPct: 18 + (seedNum % 45),
            remarks: score >= 750 ? 'Low risk · Strong repayment history' : score >= 690 ? 'Moderate risk · Regular payments' : 'High caution · Recent DPD detected',
          },
        };
        const txn: WalletTransaction = {
          id: uid('WT'),
          type: 'DEBIT',
          amount: CREDIT_REPORT_COST,
          reason: `Credit report for +91 ${cur.customerPhone}`,
          referenceId: reportId,
          createdAt: new Date().toISOString(),
        };
        setData((d) => ({
          ...d,
          walletBalance: Math.max(0, Math.round(((d.walletBalance ?? 0) - CREDIT_REPORT_COST) * 100) / 100),
          walletTxns: [txn, ...(d.walletTxns ?? [])],
          creditReports: (d.creditReports ?? []).map((x) => (x.id === reportId ? completed : x)),
        }));
        showToast(`Credit score ${score} retrieved. ₹${CREDIT_REPORT_COST} deducted from wallet.`);
        return completed;
      },

      addStaffMember: async (m) => {
        const cleanPhone = m.phone.replace(/\D/g, '').slice(-10);
        if (!m.name.trim() || cleanPhone.length !== 10) return false;
        if (live) {
          const r = await call(() => api<StaffMember>('/workspace/staff', { method: 'POST', json: { ...m, phone: cleanPhone } }), `${m.name} added as ${m.role === 'ADMIN' ? 'Admin' : 'Agent'}.`);
          return !!r;
        }
        const created: StaffMember = { id: uid('ST'), name: m.name.trim(), phone: cleanPhone, role: m.role, isActive: true, createdAt: new Date().toISOString() };
        setData((d) => ({ ...d, staffMembers: [...(d.staffMembers ?? []), created] }));
        showToast(`${m.name} added as ${m.role === 'ADMIN' ? 'Admin' : 'Agent'}.`);
        return true;
      },

      removeStaffMember: async (id) => {
        if (live) {
          await call(() => api(`/workspace/staff/${id}`, { method: 'DELETE' }), 'Staff member removed.');
          return;
        }
        setData((d) => ({ ...d, staffMembers: (d.staffMembers ?? []).filter((x) => x.id !== id) }));
        showToast('Staff member removed.');
      },

      uploadKycDocument: async (doc) => {
        if (live) {
          const r = await call(() => api('/workspace/documents', { method: 'POST', json: doc }), `${doc.docType} uploaded for verification.`);
          return !!r;
        }
        const item: KycDocItem = { id: uid('KD'), ...doc, status: 'PENDING', uploadedAt: new Date().toISOString() };
        setData((d) => ({ ...d, kycDocuments: [item, ...(d.kycDocuments ?? [])] }));
        showToast(`${doc.docType} uploaded.`);
        return true;
      },

      requestBankChange: async (note) => {
        if (live) {
          await call(() => api('/workspace/bank-change-request', { method: 'POST', json: { note } }), 'Bank change request logged.');
          return;
        }
        showToast('Opening WhatsApp support for settlement bank change.');
      },

      loadSample: (industry) => {
        if (live) return;
        setData(seed(industry, new Date()));
        showToast(`Sample ${INDUSTRIES[industry].label} data loaded.`);
      },

      resetDemo: () => {
        if (live) return;
        setData(seed(s.industry, new Date()));
        showToast('Demo data reset.');
      },

      sheet,
      openSheet: setSheet,
      closeSheet: () => setSheet(null),
      toast,
      showToast,
    };
  }, [data, now, sheet, toast, showToast, live, loaded, reload]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>');
  return ctx;
}

// ─── Small display helpers ──────────────────────────────────────────────
export function dueLabel(due: Due, status: DueStatus, now = new Date()) {
  const n = daysBetween(due.dueDate, now);
  if (status === 'PAID') return 'Paid';
  if (n < -1) return `Due in ${-n} days`;
  if (n === -1) return 'Due tomorrow';
  if (n === 0) return 'Due today';
  if (n === 1) return '1 day late';
  return `${n} days late`;
}

export function shortDate(s: string | Date) {
  const d = typeof s === 'string' ? new Date(s.length === 10 ? s + 'T00:00:00' : s) : s;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
