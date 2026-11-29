'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CalendarClock, Check, IndianRupee, UserPlus, CalendarPlus, Zap } from 'lucide-react';
import { useStore, daysBetween, startOfToday, shortDate, dueLabel } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Avatar, Card, StatusBadge, DueBadge } from '@/components/ui';
import { DueRow } from '@/components/due-row';

export default function HomePage() {
  const { customers, plans, payments, dues, customerById, planById, openSheet, statusOf, outstandingOf, openDues, cfg, now } = useStore();

  const stats = useMemo(() => {
    const today = startOfToday(now);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const paid = payments.filter((p) => p.status === 'SUCCESS');
    const sum = (list: typeof payments) => list.reduce((s, p) => s + p.amount, 0);
    const todayList = paid.filter((p) => new Date(p.date) >= today);
    const monthList = paid.filter((p) => new Date(p.date) >= monthStart);
    const auto = (list: typeof payments) => sum(list.filter((p) => p.method === 'UPI AutoPay'));

    const open = openDues();
    const overdue = open.filter((d) => statusOf(d) === 'OVERDUE');
    const bounced = open.filter((d) => statusOf(d) === 'BOUNCED');
    const needsAction = open
      .filter((d) => statusOf(d) === 'OVERDUE' || (statusOf(d) === 'DUE' && !planById(d.planId)?.mandate) || (d.promise && d.promise.date <= now.toISOString().slice(0, 10)))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const comingUp = dues
      .filter((d) => {
        const n = daysBetween(d.dueDate, now);
        return statusOf(d) === 'UPCOMING' && n >= -7 && planById(d.planId)?.status === 'ACTIVE';
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const autopayToday = payments.filter((p) => p.method === 'UPI AutoPay' && new Date(p.date) >= today);

    return {
      today: sum(todayList),
      todayAuto: auto(todayList),
      todayCount: todayList.length,
      month: sum(monthList),
      monthAuto: auto(monthList),
      overdue,
      overdueTotal: overdue.reduce((s, d) => s + outstandingOf(d), 0),
      bounced,
      bouncedTotal: bounced.reduce((s, d) => s + outstandingOf(d), 0),
      needsAction,
      comingUp,
      comingUpTotal: comingUp.reduce((s, d) => s + d.amount, 0),
      autopayToday,
    };
  }, [payments, dues, openDues, statusOf, outstandingOf, planById, now]);

  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const isNew = customers.length === 0 || plans.length === 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">{greeting} 👋</h2>
        <p className="text-sm text-slate-500 mt-1">
          {stats.needsAction.length > 0
            ? `${stats.needsAction.length} ${stats.needsAction.length === 1 ? 'payment needs' : 'payments need'} you. AutoPay is handling the rest.`
            : 'Nothing needs you today. AutoPay is handling collections.'}
        </p>
      </div>

      {isNew && (
        <Card className="p-5 space-y-3">
          <h3 className="text-base font-bold text-slate-900">Get started in 3 steps</h3>
          {[
            { done: customers.length > 0, label: `Add your first ${cfg.customer.toLowerCase()}`, onClick: () => openSheet({ type: 'customer' }), icon: UserPlus },
            { done: plans.length > 0, label: 'Set up how much they pay and how often', onClick: () => openSheet({ type: 'plan' }), icon: CalendarPlus },
            { done: payments.length > 0, label: 'Collect your first payment', onClick: () => openSheet({ type: 'collect' }), icon: IndianRupee },
          ].map((s, i) => (
            <button key={i} onClick={s.onClick} disabled={s.done} className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-left disabled:opacity-60">
              <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${s.done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {s.done ? <Check className="w-4 h-4" /> : i + 1}
              </span>
              <span className="flex-1 text-sm font-semibold text-slate-800">{s.label}</span>
              {!s.done && <ArrowRight className="w-4 h-4 text-slate-400" />}
            </button>
          ))}
        </Card>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Stat label="Received today" value={formatCurrency(stats.today)} note={`${formatCurrency(stats.todayAuto)} by AutoPay`} tone="emerald" />
        <Stat label="This month" value={formatCurrency(stats.month)} note={`${stats.month ? Math.round((stats.monthAuto / stats.month) * 100) : 0}% by AutoPay`} tone="brand" />
        <Stat label="Overdue" value={formatCurrency(stats.overdueTotal)} note={`${stats.overdue.length} to collect`} tone="rose" href="/dashboard/overdue" />
        <Stat label="Bounced, retrying" value={formatCurrency(stats.bouncedTotal)} note={`${stats.bounced.length} AutoPay retries`} tone="amber" href="/dashboard/overdue" />
      </div>

      {/* Needs action */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 px-5 pt-5 pb-3">
          <AlertTriangle className="w-5 h-5 text-rose-500" />
          <h3 className="text-base font-bold text-slate-900">Needs your action</h3>
          <Link href="/dashboard/overdue" className="ml-auto text-sm font-semibold text-brand-700 inline-flex items-center gap-1">
            All follow-ups <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        {stats.needsAction.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">Nothing overdue. 🎉</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {stats.needsAction.slice(0, 5).map((d) => (
              <DueRow key={d.id} due={d} />
            ))}
          </ul>
        )}
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* AutoPay today */}
        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 px-5 pt-5 pb-3">
            <Zap className="w-5 h-5 text-emerald-500" />
            <h3 className="text-base font-bold text-slate-900">AutoPay today</h3>
            <span className="ml-auto text-xs font-bold text-slate-500 bg-slate-100 rounded-full px-2 py-0.5">{stats.autopayToday.length}</span>
          </div>
          {stats.autopayToday.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">No AutoPay debits yet today. Debits run at 7 AM, 2 PM and 10 PM.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.autopayToday.map((p) => {
                const c = customerById(p.customerId);
                return (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={c?.name ?? '?'} />
                    <div className="flex-1 min-w-0">
                      <Link href={`/dashboard/customers/${p.customerId}`} className="text-sm font-semibold text-slate-900 truncate hover:underline block">{c?.name}</Link>
                      <div className={`text-xs ${p.status === 'FAILED' ? 'text-rose-600' : 'text-slate-500'}`}>
                        {new Date(p.date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                        {p.reason ? ` · ${p.reason}` : ' · matched automatically'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-900">{formatCurrency(p.amount)}</div>
                      <StatusBadge status={p.status} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Coming up */}
        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 px-5 pt-5 pb-3">
            <CalendarClock className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-slate-900">Coming up this week</h3>
            <span className="ml-auto text-xs font-bold text-slate-500">{formatCurrency(stats.comingUpTotal)}</span>
          </div>
          {stats.comingUp.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">Nothing due in the next 7 days.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.comingUp.map((d) => {
                const c = customerById(d.customerId);
                const plan = planById(d.planId);
                const auto = plan?.mandate?.status === 'ACTIVE';
                return (
                  <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={c?.name ?? '?'} />
                    <div className="flex-1 min-w-0">
                      <Link href={`/dashboard/customers/${d.customerId}`} className="text-sm font-semibold text-slate-900 truncate hover:underline block">{c?.name}</Link>
                      <div className="text-xs text-slate-500 truncate">
                        {plan?.name} · {shortDate(d.dueDate)} · {dueLabel(d, statusOf(d), now)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-900">{formatCurrency(d.amount)}</div>
                      {auto ? (
                        <span className="text-[11px] font-semibold text-emerald-700">AutoPay</span>
                      ) : (
                        <DueBadge status="UPCOMING" label={plan?.mandate ? 'AutoPay off' : 'Manual'} />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Recent */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 className="text-base font-bold text-slate-900">Recent payments</h3>
          <Link href="/dashboard/payments" className="text-sm font-semibold text-brand-700 inline-flex items-center gap-1">
            See all <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <ul className="divide-y divide-slate-100">
          {payments.filter((p) => p.status === 'SUCCESS').slice(0, 5).map((p) => {
            const c = customerById(p.customerId);
            return (
              <li key={p.id} className="flex items-center gap-3 px-5 py-3.5">
                <Avatar name={c?.name ?? '?'} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{c?.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.method} · {shortDate(p.date)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-900">{formatCurrency(p.amount)}</div>
                  <StatusBadge status={p.status} />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

const TONES = {
  emerald: 'text-emerald-600',
  brand: 'text-brand-600',
  rose: 'text-rose-600',
  amber: 'text-amber-600',
};

function Stat({ label, value, note, tone, href }: { label: string; value: string; note: string; tone: keyof typeof TONES; href?: string }) {
  const body = (
    <Card className={`p-4 sm:p-5 h-full ${href ? 'hover:border-slate-300' : ''}`}>
      <div className="text-sm font-medium text-slate-500">{label}</div>
      <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">{value}</div>
      <div className={`text-xs font-semibold mt-1 ${TONES[tone]}`}>{note}</div>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
