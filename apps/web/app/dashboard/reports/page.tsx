'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { useStore, startOfToday, daysBetween, toISODate, daysLate, shortDate } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Card, PageHeader, ScoreBadge } from '@/components/ui';

export default function ReportsPage() {
  const { payments, dues, customers, plans, statusOf, outstandingOf, openDues, scoreOf, customerById, planById, cfg, now } = useStore();

  const r = useMemo(() => {
    const today = startOfToday(now);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const month = payments.filter((p) => new Date(p.date) >= monthStart);
    const ok = month.filter((p) => p.status === 'SUCCESS');
    const byMethod = new Map<string, number>();
    ok.forEach((p) => byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount));
    const total = ok.reduce((s, p) => s + p.amount, 0);

    // AutoPay health (all time)
    const autoDues = dues.filter((d) => d.attempts.length > 0);
    const firstTry = autoDues.filter((d) => d.attempts[0].ok).length;
    const bounced = autoDues.filter((d) => !d.attempts[0].ok);
    const recovered = bounced.filter((d) => d.attempts.some((a) => a.ok)).length;
    const reasons = new Map<string, number>();
    dues.forEach((d) => d.attempts.filter((a) => !a.ok).forEach((a) => reasons.set(a.reason ?? 'Other', (reasons.get(a.reason ?? 'Other') ?? 0) + 1)));
    const reasonList = Array.from(reasons.entries()).sort((a, b) => b[1] - a[1]);
    const reasonMax = Math.max(1, ...reasonList.map(([, n]) => n));

    // Expected next 7 days
    const week = dues.filter((d) => {
      const n = daysBetween(d.dueDate, now);
      return statusOf(d) === 'UPCOMING' && n >= -7 && planById(d.planId)?.status === 'ACTIVE';
    });
    const weekAuto = week.filter((d) => planById(d.planId)?.mandate?.status === 'ACTIVE');

    // Ageing of pending money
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

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle={`${plans.length} plans · ${customers.length} ${cfg.customers.toLowerCase()}`} />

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
                <Bar key={m} label={m} value={formatCurrency(v)} pct={(v / r.total) * 100} cls={m === 'UPI AutoPay' ? 'bg-emerald-500' : 'bg-brand-500'} />
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-bold text-slate-900 mb-4">Why AutoPay bounced</h3>
          {r.reasonList.length === 0 ? (
            <p className="text-sm text-slate-500">No bounces. 🎉</p>
          ) : (
            <div className="space-y-3">
              {r.reasonList.map(([reason, n]) => (
                <Bar key={reason} label={reason} value={`${n}`} pct={(n / r.reasonMax) * 100} cls="bg-rose-400" />
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-bold text-slate-900 mb-4">Pending money by age</h3>
          <div className="space-y-3">
            {r.ageing.map((a) => (
              <Bar key={a.label} label={a.label} value={formatCurrency(a.v)} pct={(a.v / r.ageMax) * 100} cls="bg-amber-400" />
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
                    {card.overdueNow > 0 && <span className="text-rose-600">{card.overdueNow} overdue</span>}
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
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="text-sm font-medium text-slate-500">{label}</div>
      <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">{value}</div>
      {note && <div className="text-xs font-semibold text-slate-500 mt-1">{note}</div>}
    </Card>
  );
}

function Bar({ label, value, pct, cls }: { label: string; value: string; pct: number; cls: string }) {
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-slate-700">{label}</span>
        <span className="font-semibold text-slate-900">{value}</span>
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
