'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Lock, Pause, Play, Plus, Search, Zap } from 'lucide-react';
import { useStore, FREQ_LABEL, Plan, dueLabel, shortDate } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Avatar, Card, DueBadge, EmptyState, PageHeader, Pills } from '@/components/ui';

type Filter = 'ACTIVE' | 'WAITING' | 'PAUSED' | 'DONE';
type DueFilter = 'OPEN' | 'OVERDUE' | 'BOUNCED' | 'PAID';

const MANDATE_LABEL = {
  ACTIVE: { text: 'AutoPay on', cls: 'text-emerald-700' },
  PENDING: { text: 'Waiting for approval', cls: 'text-slate-500' },
  PAUSED: { text: 'AutoPay paused by customer', cls: 'text-amber-700' },
  REVOKED: { text: 'AutoPay cancelled', cls: 'text-rose-600' },
};

export default function PlansPage() {
  const { plans, dues, customerById, openSheet, togglePlan, showToast, statusOf, cfg, now } = useStore();
  const [filter, setFilter] = useState<Filter>('ACTIVE');
  const [view, setView] = useState<'plans' | 'dues'>('plans');
  const [dueFilter, setDueFilter] = useState<DueFilter>('OPEN');
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const matches = (customerId: string, extra = '') => {
    if (!term) return true;
    const c = customerById(customerId);
    return `${c?.name ?? ''} ${c?.phone ?? ''} ${extra}`.toLowerCase().includes(term);
  };

  const info = (p: Plan) => {
    const own = dues.filter((d) => d.planId === p.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const paid = own.filter((d) => statusOf(d) === 'PAID').length;
    const next = own.find((d) => statusOf(d) !== 'PAID');
    const done = p.count !== null && paid >= p.count;
    return { paid, next, done };
  };
  const bucket = (p: Plan): Filter => (info(p).done ? 'DONE' : p.status === 'PAUSED' ? 'PAUSED' : p.mandate?.status === 'PENDING' ? 'WAITING' : 'ACTIVE');
  const shown = plans.filter((p) => bucket(p) === filter && matches(p.customerId, `${p.name} ${p.notes ?? ''}`));
  const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? '';
  const dueRows = dues
    .filter((d) => {
      const st = statusOf(d);
      if (dueFilter === 'OPEN' ? st === 'PAID' : dueFilter === 'OVERDUE' ? st !== 'OVERDUE' && st !== 'DUE' : st !== dueFilter) return false;
      return matches(d.customerId, planName(d.planId));
    })
    .sort((a, b) => (dueFilter === 'PAID' ? b.dueDate.localeCompare(a.dueDate) : a.dueDate.localeCompare(b.dueDate)))
    .slice(0, 200);
  const dueCount = (f: DueFilter) => dues.filter((d) => { const st = statusOf(d); return f === 'OPEN' ? st !== 'PAID' : f === 'OVERDUE' ? st === 'OVERDUE' || st === 'DUE' : st === f; }).length;
  const count = (f: Filter) => plans.filter((p) => bucket(p) === f).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment plans"
        subtitle="Who pays how much, and how often."
        action={
          <button onClick={() => openSheet({ type: 'plan' })} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold shadow-sm">
            <Plus className="w-4 h-4" /> New plan
          </button>
        }
      />

      <div className="inline-flex p-1 rounded-xl bg-slate-100">
        {([['plans', 'Plans'], ['dues', 'Instalments']] as const).map(([v, label]) => (
          <button key={v} onClick={() => setView(v)} className={`px-4 py-2 rounded-lg text-sm font-semibold ${view === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
        <Search className="w-5 h-5 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, mobile or plan" className="w-full py-3 text-base focus:outline-none bg-transparent" />
      </div>

      {view === 'dues' ? (
        <>
          <Pills
            value={dueFilter}
            onChange={setDueFilter}
            options={[
              { value: 'OPEN', label: `Not paid yet (${dueCount('OPEN')})` },
              { value: 'OVERDUE', label: `Due / overdue (${dueCount('OVERDUE')})` },
              { value: 'BOUNCED', label: `Retrying (${dueCount('BOUNCED')})` },
              { value: 'PAID', label: `Paid (${dueCount('PAID')})` },
            ]}
          />
          <Card className="overflow-hidden">
            {dueRows.length === 0 ? (
              <EmptyState icon={<CalendarClock className="w-6 h-6" />} title="Nothing here" text="No instalments in this list." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {dueRows.map((d) => {
                  const c = customerById(d.customerId);
                  const st = statusOf(d);
                  return (
                    <li key={d.id}>
                      <Link href={`/dashboard/customers/${d.customerId}`} className="flex items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50">
                        <Avatar name={c?.name ?? '?'} />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">{c?.name ?? 'Unknown'}</div>
                          <div className="text-xs text-slate-500 truncate">{planName(d.planId)} · #{d.seq} · {shortDate(d.dueDate)}</div>
                        </div>
                        <div className="text-right space-y-1">
                          <div className="text-sm font-bold text-slate-900 tabular-nums">{formatCurrency(d.amount)}</div>
                          <DueBadge status={st} label={dueLabel(d, st, now)} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : (
      <>
      <Pills
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'ACTIVE', label: `Running (${count('ACTIVE')})` },
          { value: 'WAITING', label: `Waiting for approval (${count('WAITING')})` },
          { value: 'PAUSED', label: `Paused (${count('PAUSED')})` },
          { value: 'DONE', label: `Completed (${count('DONE')})` },
        ]}
      />

      {shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarClock className="w-6 h-6" />}
            title="Nothing here"
            text={filter === 'ACTIVE' ? 'Create a plan to start collecting regularly.' : 'No plans in this list.'}
            action={
              filter === 'ACTIVE' && (
                <button onClick={() => openSheet({ type: 'plan' })} className="px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-bold">
                  New plan
                </button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {shown.map((plan) => {
            const c = customerById(plan.customerId);
            const { paid, next, done } = info(plan);
            const st = next ? statusOf(next) : null;
            const late = st === 'OVERDUE' || st === 'BOUNCED';
            const pct = plan.count ? Math.round((paid / plan.count) * 100) : 0;
            const m = plan.mandate ? MANDATE_LABEL[plan.mandate.status] : null;
            return (
              <Card key={plan.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/dashboard/customers/${plan.customerId}`} className="text-base font-bold text-slate-900 truncate hover:underline block">
                      {c?.name ?? 'Unknown'}
                    </Link>
                    <div className="text-sm text-slate-500">{plan.name}{plan.notes ? ` · ${plan.notes}` : ''}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-extrabold text-slate-900">{formatCurrency(plan.amount)}</div>
                    <div className="text-xs text-slate-500">{FREQ_LABEL[plan.frequency]}</div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="font-semibold text-slate-700">
                      {plan.count === null ? `${paid} ${cfg.dueLower}s paid · runs until stopped` : `${paid} of ${plan.count} paid`}
                    </span>
                    <span className={`font-medium ${done ? 'text-emerald-600' : late ? 'text-rose-600' : 'text-slate-500'}`}>
                      {done ? 'Completed' : plan.status === 'PAUSED' ? 'Paused' : next && st ? dueLabel(next, st, now) : ''}
                    </span>
                  </div>
                  {plan.count !== null && (
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className={`h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <span className={`inline-flex items-center gap-1 text-xs font-semibold mr-auto ${m ? m.cls : 'text-slate-500'}`}>
                    <Zap className="w-3.5 h-3.5" />
                    {m ? m.text : 'Manual'}
                    {plan.mandate?.locked && <Lock className="w-3 h-3" aria-label="Locked mandate" />}
                  </span>
                  {!done && (
                    <>
                      <button
                        onClick={() => {
                          togglePlan(plan.id);
                          showToast(plan.status === 'ACTIVE' ? 'Plan paused. No AutoPay debits until you resume.' : 'Plan resumed.');
                        }}
                        title={plan.status === 'ACTIVE' ? 'Pause plan' : 'Resume plan'}
                        className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        {plan.status === 'ACTIVE' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                      <Link
                        href={`/dashboard/customers/${plan.customerId}`}
                        className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Statement
                      </Link>
                      <button
                        onClick={() => openSheet({ type: 'collect', customerId: plan.customerId, dueId: next?.id })}
                        className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
                      >
                        Collect
                      </button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      </>
      )}
    </div>
  );
}
