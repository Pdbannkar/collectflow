'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarClock, Download, Link2, Lock, Pause, Play, Plus, Search, Zap,
} from 'lucide-react';
import { useStore, FREQ_LABEL, Plan, dueLabel, shortDate, paidAmount, MAX_ATTEMPTS } from '@/lib/store';
import { formatCurrency, cn } from '@/lib/utils';
import { Card, EmptyState, PageHeader, Pills } from '@/components/ui';

type TopTab = 'CUSTOMERS' | 'INSTALMENTS';
type MandateFilter = 'ALL' | 'ACTIVE' | 'PENDING' | 'COMPLETED' | 'CANCELLED';
type PayFilter = 'ALL' | 'OVERDUE' | 'FULLY_PAID' | 'UPCOMING';

const MANDATE_BADGE: Record<string, { text: string; cls: string }> = {
  ACTIVE: { text: 'Active', cls: 'bg-[#E6F9F0] text-[#0F9D58]' },
  PENDING: { text: 'Pending', cls: 'bg-[#FEF3C7] text-[#D97706]' },
  PAUSED: { text: 'Paused', cls: 'bg-slate-100 text-slate-600' },
  COMPLETED: { text: 'Completed', cls: 'bg-brand-50 text-[#6C3CE9]' },
  CANCELLED: { text: 'Cancelled', cls: 'bg-[#FEE2E2] text-[#DC2626]' },
};

export default function MandatesPage() {
  const { plans, dues, customerById, planById, openSheet, togglePlan, rehit, statusOf, outstandingOf, showToast, now } = useStore();
  const [tab, setTab] = useState<TopTab>('CUSTOMERS');
  const [q, setQ] = useState('');
  const [mandateFilter, setMandateFilter] = useState<MandateFilter>('ALL');
  const [payFilter, setPayFilter] = useState<PayFilter>('ALL');
  const [createdDate, setCreatedDate] = useState('');

  const term = q.trim().toLowerCase();

  const planRows = useMemo(() => {
    return plans.map((plan) => {
      const c = customerById(plan.customerId);
      const own = dues.filter((d) => d.planId === plan.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const paidCount = own.filter((d) => statusOf(d) === 'PAID').length;
      const done = plan.count !== null && paidCount >= plan.count;
      const hasOverdue = own.some((d) => statusOf(d) === 'OVERDUE' || statusOf(d) === 'BOUNCED');
      const fullyPaid = own.length > 0 && own.every((d) => statusOf(d) === 'PAID');
      const mandateStatus: 'ACTIVE' | 'PENDING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED' = done
        ? 'COMPLETED'
        : plan.mandate?.status === 'REVOKED'
          ? 'CANCELLED'
          : plan.status === 'PAUSED' || plan.mandate?.status === 'PAUSED'
            ? 'PAUSED'
            : plan.mandate?.status === 'PENDING'
              ? 'PENDING'
              : 'ACTIVE';
      const payStatus: 'OVERDUE' | 'FULLY_PAID' | 'UPCOMING' = hasOverdue ? 'OVERDUE' : fullyPaid ? 'FULLY_PAID' : 'UPCOMING';
      const createdYmd = (plan.mandate?.createdAt ?? plan.createdAt ?? plan.startDate).slice(0, 10);
      const totalValue = plan.count ? plan.amount * plan.count : plan.amount;
      const rail = plan.method === 'ENACH' || plan.mandate?.method === 'ENACH' ? 'eNACH' : 'UPI';
      const next = own.find((d) => statusOf(d) !== 'PAID');
      return { plan, c, own, paidCount, done, mandateStatus, payStatus, createdYmd, totalValue, rail, next };
    });
  }, [plans, dues, customerById, statusOf]);

  const filteredPlans = useMemo(() => {
    return planRows.filter((row) => {
      if (mandateFilter !== 'ALL' && row.mandateStatus !== mandateFilter) return false;
      if (payFilter !== 'ALL' && row.payStatus !== payFilter) return false;
      if (createdDate && row.createdYmd !== createdDate) return false;
      if (!term) return true;
      return (row.c?.name ?? '').toLowerCase().includes(term) || (row.c?.phone ?? '').includes(term);
    });
  }, [planRows, mandateFilter, payFilter, createdDate, term]);

  const filteredInstalments = useMemo(() => {
    return dues
      .map((d) => {
        const c = customerById(d.customerId);
        const plan = planById(d.planId);
        const st = statusOf(d);
        const payStat: 'OVERDUE' | 'FULLY_PAID' | 'UPCOMING' =
          st === 'PAID' ? 'FULLY_PAID' : st === 'OVERDUE' || st === 'BOUNCED' ? 'OVERDUE' : 'UPCOMING';
        return { d, c, plan, st, payStat };
      })
      .filter(({ d, c, plan, payStat }) => {
        if (!plan) return false;
        if (payFilter !== 'ALL' && payStat !== payFilter) return false;
        if (createdDate && d.dueDate !== createdDate) return false;
        if (!term) return true;
        return (c?.name ?? '').toLowerCase().includes(term) || (c?.phone ?? '').includes(term);
      })
      .sort((a, b) => a.d.dueDate.localeCompare(b.d.dueDate));
  }, [dues, customerById, planById, statusOf, payFilter, createdDate, term]);

  const exportCsv = () => {
    if (tab === 'CUSTOMERS') {
      const rows = [['Customer', 'Mobile', 'Plan', 'Rail', 'Frequency', 'Total Value', 'Mandate Status', 'Payment Status', 'Created Date']];
      filteredPlans.forEach(({ plan, c, totalValue, rail, mandateStatus, payStatus, createdYmd }) => {
        rows.push([c?.name ?? '', c?.phone ?? '', plan.name, rail, FREQ_LABEL[plan.frequency], String(totalValue), mandateStatus, payStatus, createdYmd]);
      });
      triggerDownload(`mandates-customers-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    } else {
      const rows = [['Due Date', 'Customer', 'Mobile', 'Plan', 'Instalment #', 'Amount', 'Status']];
      filteredInstalments.forEach(({ d, c, plan, st }) => {
        rows.push([d.dueDate, c?.name ?? '', c?.phone ?? '', plan?.name ?? '', String(d.seq), String(d.amount), st]);
      });
      triggerDownload(`mandates-instalments-${new Date().toISOString().slice(0, 10)}.csv`, rows);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Mandates"
        subtitle="Customer-wise mandate tracker and scheduled instalment debits."
        action={
          <button
            onClick={() => openSheet({ type: 'mandate' })}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-sm"
          >
            <Plus className="w-4 h-4" /> Create mandate
          </button>
        }
      />

      {/* Top Segmented Tabs: Customers | Instalments */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 max-w-sm">
        <button
          type="button"
          onClick={() => setTab('CUSTOMERS')}
          className={cn(
            'py-2.5 rounded-xl text-sm font-bold transition-all',
            tab === 'CUSTOMERS' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Customers
        </button>
        <button
          type="button"
          onClick={() => setTab('INSTALMENTS')}
          className={cn(
            'py-2.5 rounded-xl text-sm font-bold transition-all',
            tab === 'INSTALMENTS' ? 'bg-white text-[#6C3CE9] shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Instalments
        </button>
      </div>

      {/* Search & Export Bar */}
      <div className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3.5 focus-within:border-[#6C3CE9] focus-within:ring-2 focus-within:ring-brand-100">
          <Search className="w-5 h-5 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Customer name or mobile"
            className="w-full py-3 text-sm sm:text-base focus:outline-none bg-transparent"
          />
        </div>
        <button
          type="button"
          onClick={exportCsv}
          title="Download CSV"
          className="px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center"
        >
          <Download className="w-5 h-5" />
        </button>
      </div>

      {/* Filter Pills */}
      <div className="space-y-2.5">
        {tab === 'CUSTOMERS' && (
          <Pills
            value={mandateFilter}
            onChange={setMandateFilter}
            options={[
              { value: 'ALL', label: 'All mandates' },
              { value: 'ACTIVE', label: 'Active' },
              { value: 'PENDING', label: 'Pending' },
              { value: 'COMPLETED', label: 'Completed' },
              { value: 'CANCELLED', label: 'Cancelled' },
            ]}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Pills
            value={payFilter}
            onChange={setPayFilter}
            options={[
              { value: 'ALL', label: 'All payment states' },
              { value: 'OVERDUE', label: 'Overdue' },
              { value: 'FULLY_PAID', label: 'Fully paid' },
              { value: 'UPCOMING', label: 'Upcoming' },
            ]}
          />
          <input
            type="date"
            aria-label={tab === 'CUSTOMERS' ? 'Created date' : 'Due date'}
            value={createdDate}
            onChange={(e) => setCreatedDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
          />
        </div>
      </div>

      {tab === 'CUSTOMERS' ? (
        filteredPlans.length === 0 ? (
          <Card>
            <EmptyState
              icon={<CalendarClock className="w-6 h-6" />}
              title="No matching mandates"
              text="Create a UPI AutoPay or eNACH mandate link to start automated collections."
              action={
                <button onClick={() => openSheet({ type: 'mandate' })} className="px-4 py-2.5 rounded-xl bg-[#6C3CE9] text-white text-sm font-bold">
                  Create mandate
                </button>
              }
            />
          </Card>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredPlans.map(({ plan, c, paidCount, done, mandateStatus, payStatus, createdYmd, totalValue, rail, next }) => {
              const pct = plan.count ? Math.min(100, Math.round((paidCount / plan.count) * 100)) : 0;
              const badge = MANDATE_BADGE[mandateStatus] ?? MANDATE_BADGE.ACTIVE;
              const initials = (c?.name ?? '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
              return (
                <Card key={plan.id} className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative flex-shrink-0">
                        <div className="w-10 h-10 rounded-full bg-brand-100 text-[#6C3CE9] font-extrabold text-sm flex items-center justify-center">
                          {initials}
                        </div>
                        <span className={cn(
                          'absolute -bottom-1 -right-1 px-1 py-0.5 rounded text-[9px] font-extrabold text-white',
                          rail === 'eNACH' ? 'bg-slate-800' : 'bg-[#6C3CE9]',
                        )}>
                          {rail}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <Link href={`/dashboard/customers/${plan.customerId}`} className="text-base font-bold text-slate-900 truncate hover:underline block">
                          {c?.name ?? 'Unknown'}
                        </Link>
                        <div className="text-xs text-slate-500 tabular-nums">
                          +91 {c?.phone ?? ''} · {shortDate(createdYmd)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0 space-y-1">
                      <div className="text-base font-extrabold text-slate-900 tabular-nums">{formatCurrency(totalValue)}</div>
                      <span className={cn('inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold', badge.cls)}>
                        {badge.text}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-600">
                        {formatCurrency(plan.amount)} · {FREQ_LABEL[plan.frequency]} ·{' '}
                        {plan.count === null ? `${paidCount} paid` : `${paidCount}/${plan.count} paid`}
                      </span>
                      <span className={cn(
                        'font-bold',
                        payStatus === 'OVERDUE' ? 'text-[#DC2626]' : payStatus === 'FULLY_PAID' ? 'text-[#0F9D58]' : 'text-slate-500',
                      )}>
                        {payStatus === 'OVERDUE' ? 'Overdue' : payStatus === 'FULLY_PAID' ? 'Fully paid' : next ? dueLabel(next, statusOf(next), now) : 'Upcoming'}
                      </span>
                    </div>
                    {plan.count !== null && (
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className={cn('h-full rounded-full', done ? 'bg-[#0F9D58]' : 'bg-[#6C3CE9]')} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 mr-auto">
                      <Zap className="w-3.5 h-3.5 text-[#6C3CE9]" />
                      {plan.mandate?.locked ? <><Lock className="w-3 h-3" /> Locked</> : plan.notes || plan.name}
                    </span>
                    {plan.statusToken && (
                      <Link
                        href={`/s/${plan.statusToken}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <Link2 className="w-3.5 h-3.5" /> Status
                      </Link>
                    )}
                    {!done && (
                      <button
                        type="button"
                        onClick={() => {
                          togglePlan(plan.id);
                          showToast(plan.status === 'ACTIVE' ? 'Mandate paused.' : 'Mandate resumed.');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        {plan.status === 'ACTIVE' ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> Resume</>}
                      </button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        <Card className="overflow-hidden">
          {filteredInstalments.length === 0 ? (
            <EmptyState icon={<CalendarClock className="w-6 h-6" />} title="No instalments found" text="Scheduled debits will appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredInstalments.map(({ d, c, plan, st }) => {
                const badge =
                  st === 'PAID'
                    ? { label: 'Success', cls: 'bg-[#E6F9F0] text-[#0F9D58]' }
                    : st === 'BOUNCED'
                      ? { label: 'Retry Scheduled', cls: 'bg-[#FEF3C7] text-[#D97706]' }
                      : st === 'OVERDUE'
                        ? { label: 'Failed / Overdue', cls: 'bg-[#FEE2E2] text-[#DC2626]' }
                        : { label: 'Upcoming', cls: 'bg-slate-100 text-slate-600' };
                const canRetry = plan?.mandate?.status === 'ACTIVE' && st !== 'PAID' && d.attempts.length < MAX_ATTEMPTS;
                const remaining = st === 'PAID' ? d.amount : Math.max(d.amount, outstandingOf(d));
                return (
                  <li key={d.id} className="px-4 sm:px-5 py-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Link href={`/dashboard/customers/${d.customerId}`} className="text-sm sm:text-base font-bold text-slate-900 hover:underline truncate">
                          {c?.name ?? 'Customer'}
                        </Link>
                        <span className="text-xs font-semibold text-slate-400">#{d.seq}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Due {shortDate(d.dueDate)} · +91 {c?.phone ?? ''} · {plan?.method === 'ENACH' ? 'eNACH' : 'UPI AutoPay'}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 ml-auto">
                      <div className="text-right">
                        <div className="text-sm font-extrabold text-slate-900 tabular-nums">{formatCurrency(remaining)}</div>
                        <span className={cn('inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold', badge.cls)}>
                          {badge.label}
                        </span>
                      </div>

                      {st !== 'PAID' && (
                        <div className="flex gap-1.5">
                          {canRetry && (
                            <button
                              type="button"
                              onClick={() => rehit(d.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-[#6C3CE9] text-xs font-bold"
                            >
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openSheet({ type: 'collect', customerId: d.customerId, dueId: d.id })}
                            className="px-2.5 py-1.5 rounded-lg bg-[#6C3CE9] text-white text-xs font-bold"
                          >
                            Collect
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function triggerDownload(filename: string, rows: string[][]) {
  const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
}
