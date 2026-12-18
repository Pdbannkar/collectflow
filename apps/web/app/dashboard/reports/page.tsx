'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2, Clock, Download, Plus, Search, ShieldCheck, X, XCircle,
} from 'lucide-react';
import { useStore, startOfToday, daysBetween, toISODate, daysLate, shortDate, CREDIT_REPORT_COST } from '@/lib/store';
import { formatCurrency, cn } from '@/lib/utils';
import { Card, EmptyState, PageHeader, ScoreBadge } from '@/components/ui';
import { CreditCheckModal } from '@/components/mandate-wizard';

type ReportTab = 'CREDIT' | 'ANALYTICS';
type ConsentFilter = 'ALL' | 'PENDING_CONSENT' | 'COMPLETED' | 'EXPIRED';

export default function ReportsPage() {
  const {
    creditReports, completeCreditReport, payments, dues, customers, plans,
    statusOf, outstandingOf, openDues, scoreOf, customerById, planById, cfg, now, live,
  } = useStore();

  const [tab, setTab] = useState<ReportTab>('CREDIT');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<ConsentFilter>('ALL');

  // + Request modal state
  const [askOpen, setAskOpen] = useState(false);
  const [reqPhone, setReqPhone] = useState('');
  const [reqName, setReqName] = useState('');
  const [creditModalTarget, setCreditModalTarget] = useState<{ phone: string; name?: string } | null>(null);

  const term = q.trim().toLowerCase();
  const filteredReports = useMemo(() => {
    return (creditReports ?? []).filter((rep) => {
      if (statusFilter !== 'ALL' && rep.consentStatus !== statusFilter) return false;
      if (!term) return true;
      return (
        (rep.customerName ?? '').toLowerCase().includes(term) ||
        rep.customerPhone.includes(term)
      );
    });
  }, [creditReports, statusFilter, term]);

  // Existing collection analytics calculation
  const r = useMemo(() => {
    const today = startOfToday(now);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const month = payments.filter((p) => new Date(p.date) >= monthStart);
    const ok = month.filter((p) => p.status === 'SUCCESS');
    const byMethod = new Map<string, number>();
    ok.forEach((p) => byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount));
    const total = ok.reduce((s, p) => s + p.amount, 0);

    const autoDues = dues.filter((d) => d.attempts.length > 0);
    const firstTry = autoDues.filter((d) => d.attempts[0].ok).length;
    const bounced = autoDues.filter((d) => !d.attempts[0].ok);
    const recovered = bounced.filter((d) => d.attempts.some((a) => a.ok)).length;
    const reasons = new Map<string, number>();
    dues.forEach((d) => d.attempts.filter((a) => !a.ok).forEach((a) => reasons.set(a.reason ?? 'Other', (reasons.get(a.reason ?? 'Other') ?? 0) + 1)));
    const reasonList = Array.from(reasons.entries()).sort((a, b) => b[1] - a[1]);
    const reasonMax = Math.max(1, ...reasonList.map(([, n]) => n));

    const week = dues.filter((d) => {
      const n = daysBetween(d.dueDate, now);
      return statusOf(d) === 'UPCOMING' && n >= -7 && planById(d.planId)?.status === 'ACTIVE';
    });
    const weekAuto = week.filter((d) => planById(d.planId)?.mandate?.status === 'ACTIVE');

    const open = openDues();
    const bucket = (lo: number, hi: number) => open.filter((d) => daysLate(d, now) >= lo && daysLate(d, now) <= hi).reduce((s, d) => s + outstandingOf(d), 0);
    const ageing = [
      { label: '0–3 days', v: bucket(0, 3) },
      { label: '4–15 days', v: bucket(4, 15) },
      { label: '16–30 days', v: bucket(16, 30) },
      { label: '30+ days', v: bucket(31, 100000) },
    ];
    const ageMax = Math.max(1, ...ageing.map((a) => a.v));

    const risky = customers
      .map((c) => ({ c, card: scoreOf(c.id) }))
      .filter((x) => x.card.score !== null)
      .sort((a, b) => a.card.score! - b.card.score!)
      .slice(0, 5);

    return {
      total, byMethod: Array.from(byMethod.entries()).sort((a, b) => b[1] - a[1]),
      firstTryRate: autoDues.length ? Math.round((firstTry / autoDues.length) * 100) : 0,
      bouncedCount: bounced.length,
      recoveryRate: bounced.length ? Math.round((recovered / bounced.length) * 100) : 0,
      reasonList, reasonMax,
      weekTotal: week.reduce((s, d) => s + d.amount, 0),
      weekAuto: weekAuto.reduce((s, d) => s + d.amount, 0),
      weekCount: week.length,
      ageing, ageMax, risky, open,
    };
  }, [payments, dues, customers, statusOf, outstandingOf, openDues, scoreOf, planById, now]);

  const download = (name: string, rows: (string | number)[][]) => {
    const csv = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `${name}-${toISODate(new Date())}.csv`;
    a.click();
  };

  const exportOverdue = () =>
    download('pending-ledger', [
      ['Customer', 'Mobile', cfg.ref, 'Plan', `${cfg.due} #`, 'Due date', 'Days late', 'Pending', 'Status', 'AutoPay tries', 'Last bounce reason', 'Promise date', 'Score'],
      ...r.open.map((d) => {
        const c = customerById(d.customerId);
        const card = scoreOf(d.customerId);
        return [c?.name ?? '', c?.phone ?? '', c?.refId ?? '', planById(d.planId)?.name ?? '', d.seq, d.dueDate, daysLate(d, now), outstandingOf(d), statusOf(d), d.attempts.length, [...d.attempts].reverse().find((a) => !a.ok)?.reason ?? '', d.promise?.date ?? '', card.score ?? 'New'];
      }),
    ]);

  const exportScores = () =>
    download('customer-scorecards', [
      ['Customer', 'Mobile', 'Score', 'Grade', 'On time %', 'AutoPay 1st try', 'Paid on retry', 'Paid late', 'Avg days late', 'Overdue now', 'Bounces', 'Late cash', 'Late online', 'Broken promises'],
      ...customers.map((c) => {
        const s = scoreOf(c.id);
        return [c.name, c.phone, s.score ?? '', s.grade, s.onTimePct, s.autopayFirstTry, s.paidOnRetry, s.paidLate, s.avgDaysLate, s.overdueNow, s.bounces, s.cashLate, s.onlineLate, s.brokenPromises];
      }),
    ]);

  const exportRecon = () =>
    download('autopay-reconciliation', [
      ['Date & time', 'Customer', 'Plan', `${cfg.due} #`, 'Amount', 'Result', 'Reason', 'Re-hit by you'],
      ...dues.flatMap((d) =>
        d.attempts.map((a) => [new Date(a.at).toLocaleString('en-IN'), customerById(d.customerId)?.name ?? '', planById(d.planId)?.name ?? '', d.seq, a.amount, a.ok ? 'SUCCESS' : 'BOUNCED', a.reason ?? '', a.manual ? 'Yes' : '']),
      ),
    ]);

  const cleanReqPhone = reqPhone.replace(/\D/g, '').slice(0, 10);
  const reqPhoneValid = /^[6-9]\d{9}$/.test(cleanReqPhone);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        subtitle="Customer credit bureau checks and collection performance analytics."
        action={
          tab === 'CREDIT' ? (
            <button
              type="button"
              onClick={() => {
                setReqPhone('');
                setReqName('');
                setAskOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" /> Request
            </button>
          ) : undefined
        }
      />

      {/* Segmented Tabs: Credit Reports | Collection Analytics */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 max-w-sm">
        <button
          type="button"
          onClick={() => setTab('CREDIT')}
          className={cn(
            'py-2.5 rounded-xl text-sm font-bold transition-all',
            tab === 'CREDIT' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Credit Reports
        </button>
        <button
          type="button"
          onClick={() => setTab('ANALYTICS')}
          className={cn(
            'py-2.5 rounded-xl text-sm font-bold transition-all',
            tab === 'ANALYTICS' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Collection Analytics
        </button>
      </div>

      {tab === 'CREDIT' ? (
        <div className="space-y-4">
          {/* Search + Status dropdown + + Request */}
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[200px] flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3.5 focus-within:border-[#6C3CE9] focus-within:ring-2 focus-within:ring-brand-100">
              <Search className="w-5 h-5 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Customer name or mobile"
                className="w-full py-3 text-sm sm:text-base focus:outline-none bg-transparent"
              />
            </div>
            <select
              aria-label="Filter by consent status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ConsentFilter)}
              className="px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700"
            >
              <option value="ALL">Status: All</option>
              <option value="PENDING_CONSENT">Pending Consent</option>
              <option value="COMPLETED">Completed</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>

          <Card className="overflow-hidden">
            {filteredReports.length === 0 ? (
              <EmptyState
                icon={<ShieldCheck className="w-6 h-6" />}
                title="No credit report requests yet."
                text={`Check a customer's 300–900 bureau score via WhatsApp consent. ₹${CREDIT_REPORT_COST} is deducted only once the result arrives.`}
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setReqPhone('');
                      setReqName('');
                      setAskOpen(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#6C3CE9] text-white text-sm font-bold"
                  >
                    + Request Credit Report
                  </button>
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredReports.map((rep) => {
                  const completed = rep.consentStatus === 'COMPLETED';
                  const pending = rep.consentStatus === 'PENDING_CONSENT';
                  const score = rep.score ?? 0;
                  const scoreCls =
                    score >= 750
                      ? 'bg-[#E6F9F0] text-[#0F9D58]'
                      : score >= 680
                        ? 'bg-[#FEF3C7] text-[#D97706]'
                        : 'bg-[#FEE2E2] text-[#DC2626]';
                  return (
                    <li key={rep.id} className="px-4 sm:px-5 py-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={cn(
                          'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0',
                          completed ? 'bg-[#E6F9F0] text-[#0F9D58]' : pending ? 'bg-[#FEF3C7] text-[#D97706]' : 'bg-[#FEE2E2] text-[#DC2626]',
                        )}>
                          {completed ? <CheckCircle2 className="w-5 h-5" /> : pending ? <Clock className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                            {rep.customerName || `Customer +91 ${rep.customerPhone}`}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            +91 {rep.customerPhone} · {shortDate(rep.createdAt)}
                            {completed && rep.feeDeducted ? ` · ₹${rep.feeDeducted} deducted` : ''}
                          </div>
                          {rep.reportSummary?.remarks && (
                            <div className="text-xs text-slate-600 mt-0.5">{rep.reportSummary.remarks}</div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 ml-auto">
                        {completed && rep.score != null ? (
                          <div className="text-right">
                            <span className={cn('inline-flex px-3 py-1 rounded-full text-sm font-extrabold tabular-nums', scoreCls)}>
                              Score {rep.score}
                            </span>
                            <div className="text-[11px] text-[#0F9D58] font-bold mt-0.5">Completed</div>
                          </div>
                        ) : pending ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-[#FEF3C7] text-[#D97706]">
                              Pending Consent
                            </span>
                            {!live && (
                              <button
                                type="button"
                                onClick={() => completeCreditReport(rep.id)}
                                className="px-3 py-1.5 rounded-lg bg-[#6C3CE9] text-white text-xs font-bold"
                              >
                                Complete
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-[#FEE2E2] text-[#DC2626]">
                            Expired
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <Tile label="Collected this month" value={formatCurrency(r.total)} />
            <Tile label="AutoPay success on 1st try" value={`${r.firstTryRate}%`} />
            <Tile label="Bounces recovered by retry" value={`${r.recoveryRate}%`} note={`${r.bouncedCount} bounced`} />
            <Tile label="Expected in next 7 days" value={formatCurrency(r.weekTotal)} note={`${formatCurrency(r.weekAuto)} via AutoPay`} />
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <Card className="p-5">
              <h3 className="text-base font-bold text-slate-900 mb-4">This month, by payment mode</h3>
              {r.byMethod.length === 0 ? (
                <p className="text-sm text-slate-500">No payments this month yet.</p>
              ) : (
                <div className="space-y-3">
                  {r.byMethod.map(([m, v]) => (
                    <Bar key={m} label={m} value={formatCurrency(v)} pct={(v / r.total) * 100} cls={m === 'UPI AutoPay' ? 'bg-[#0F9D58]' : 'bg-[#6C3CE9]'} />
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h3 className="text-base font-bold text-slate-900 mb-4">Why AutoPay bounced</h3>
              {r.reasonList.length === 0 ? (
                <p className="text-sm text-slate-500">No bounces.</p>
              ) : (
                <div className="space-y-3">
                  {r.reasonList.map(([reason, n]) => (
                    <Bar key={reason} label={reason} value={`${n}`} pct={(n / r.reasonMax) * 100} cls="bg-[#DC2626]" />
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h3 className="text-base font-bold text-slate-900 mb-4">Pending money by age</h3>
              <div className="space-y-3">
                {r.ageing.map((a) => (
                  <Bar key={a.label} label={a.label} value={formatCurrency(a.v)} pct={(a.v / r.ageMax) * 100} cls="bg-[#D97706]" />
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-base font-bold text-slate-900 mb-4">Lowest payment scores</h3>
              {r.risky.length === 0 ? (
                <p className="text-sm text-slate-500">No scores yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {r.risky.map(({ c, card }) => (
                    <li key={c.id} className="flex items-center justify-between gap-3">
                      <Link href={`/dashboard/customers/${c.id}`} className="text-sm font-semibold text-slate-800 hover:underline truncate">{c.name}</Link>
                      <span className="flex items-center gap-2 text-xs text-slate-500">
                        {card.overdueNow > 0 && <span className="text-[#DC2626]">{card.overdueNow} overdue</span>}
                        <ScoreBadge card={card} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3">Downloads (CSV, opens in Excel)</h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <DownloadBtn onClick={exportOverdue} label="Pending & overdue ledger" />
              <DownloadBtn onClick={exportRecon} label="AutoPay reconciliation" />
              <DownloadBtn onClick={exportScores} label="Customer scorecards" />
            </div>
            <p className="text-xs text-slate-400 mt-3">Report date {shortDate(now)}. For a single customer&apos;s statement, open the customer and press Print.</p>
          </Card>
        </div>
      )}

      {/* + Request Credit Report Prompt Modal */}
      {askOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm" onClick={() => setAskOpen(false)}>
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Request Credit Report</h3>
                <p className="text-xs text-slate-500 mt-0.5">Enter customer mobile number to send WhatsApp consent.</p>
              </div>
              <button type="button" onClick={() => setAskOpen(false)} className="p-2 rounded-full text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block">
              <span className="block text-sm font-semibold text-slate-700 mb-1.5">Customer Name (Optional)</span>
              <input
                className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:border-[#6C3CE9] focus:outline-none"
                value={reqName}
                onChange={(e) => setReqName(e.target.value)}
                placeholder="e.g. Rahul Sharma"
              />
            </label>
            <label className="block">
              <span className="block text-sm font-semibold text-slate-700 mb-1.5">Mobile Number *</span>
              <div className="flex items-stretch rounded-xl border border-slate-300 overflow-hidden focus-within:border-[#6C3CE9]">
                <span className="px-3.5 flex items-center bg-slate-50 text-slate-700 text-sm font-bold border-r border-slate-200">+91</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  className="w-full px-3.5 py-3 text-sm font-semibold tabular-nums focus:outline-none"
                  value={cleanReqPhone}
                  onChange={(e) => setReqPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9876543210"
                />
              </div>
            </label>
            <button
              type="button"
              disabled={!reqPhoneValid}
              onClick={() => {
                setAskOpen(false);
                setCreditModalTarget({ phone: cleanReqPhone, name: reqName.trim() || undefined });
              }}
              className="w-full py-3.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold disabled:opacity-45"
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {creditModalTarget && (
        <CreditCheckModal
          phone={creditModalTarget.phone}
          name={creditModalTarget.name}
          onClose={() => setCreditModalTarget(null)}
        />
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="text-sm font-medium text-slate-500">{label}</div>
      <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{value}</div>
      {note && <div className="text-xs font-semibold text-slate-500 mt-1">{note}</div>}
    </Card>
  );
}

function Bar({ label, value, pct, cls }: { label: string; value: string; pct: number; cls: string }) {
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900 tabular-nums">{value}</span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full ${cls}`} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </div>
  );
}

function DownloadBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className="inline-flex items-center justify-center gap-1.5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-700">
      <Download className="w-4 h-4" /> {label}
    </button>
  );
}
