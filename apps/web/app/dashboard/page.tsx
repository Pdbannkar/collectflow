'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CalendarClock, Check, IndianRupee, UserPlus, CalendarPlus, Zap, Wallet, RotateCw, Clock3, Sparkles, Link2 } from 'lucide-react';
import { useStore, daysBetween, startOfToday, shortDate, dueLabel, paidAmount, toISODate } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Avatar, Card, StatusBadge, DueBadge, IconChip, StatCard } from '@/components/ui';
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
      .filter((d) => statusOf(d) === 'OVERDUE' || (statusOf(d) === 'DUE' && !planById(d.planId)?.mandate) || (d.promise && d.promise.date <= toISODate(now)))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const comingUp = dues
      .filter((d) => {
        const n = daysBetween(d.dueDate, now);
        return statusOf(d) === 'UPCOMING' && n >= -7 && planById(d.planId)?.status === 'ACTIVE';
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const autopayToday = payments.filter((p) => p.method === 'UPI AutoPay' && new Date(p.date) >= today);

    // This month's target: everything due this month, and how much of it is in.
    const monthKey = toISODate(today).slice(0, 7);
    const monthDues = dues.filter((d) => d.dueDate.slice(0, 7) === monthKey);
    const monthTarget = monthDues.reduce((s, d) => s + d.amount, 0);
    const monthIn = monthDues.reduce((s, d) => s + Math.min(d.amount, paidAmount(d)), 0);

    return {
      monthTarget,
      monthIn,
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

  const pct = stats.monthTarget ? Math.min(100, Math.round((stats.monthIn / stats.monthTarget) * 100)) : 0;
  const autoPct = stats.month ? Math.round((stats.monthAuto / stats.month) * 100) : 0;
  const monthName = now.toLocaleDateString('en-IN', { month: 'long' });

  const recentMandates = plans
    .filter((p) => p.mandate)
    .sort((a, b) => (b.createdAt ?? b.mandate!.createdAt).localeCompare(a.createdAt ?? a.mandate!.createdAt))
    .slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-800 to-brand-600 text-white p-6 sm:p-8 shadow-xl shadow-brand-900/20">
        <div className="absolute -top-24 -right-16 w-72 h-72 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="absolute -bottom-28 left-1/3 w-80 h-80 rounded-full bg-sky-400/20 blur-3xl" aria-hidden />
        <div className="relative flex flex-col lg:flex-row lg:items-end gap-6">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white/80">{greeting} 👋</p>
            <p className="mt-3 text-sm text-white/70">Collected in {monthName}</p>
            <div className="text-4xl sm:text-5xl font-extrabold tracking-tight mt-1">{formatCurrency(stats.month)}</div>
            <div className="mt-5 max-w-md">
              <div className="flex justify-between text-xs font-semibold text-white/80 mb-1.5">
                <span>{pct}% of this month&apos;s dues collected</span>
                <span>{formatCurrency(stats.monthTarget)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-white/20 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300" style={{ width: `${pct}%`, transition: 'width .6s ease' }} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur">
                <Zap className="w-3.5 h-3.5" /> {autoPct}% by AutoPay
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur">
                <Sparkles className="w-3.5 h-3.5" />
                {stats.needsAction.length > 0 ? `${stats.needsAction.length} need${stats.needsAction.length === 1 ? 's' : ''} you today` : 'Nothing needs you today'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-3 lg:grid-cols-1 gap-2 lg:w-56">
            {[
              { label: 'New mandate', icon: Link2, onClick: () => openSheet({ type: 'mandate' }) },
              { label: 'Record payment', icon: IndianRupee, onClick: () => openSheet({ type: 'collect' }) },
              { label: `Add ${cfg.customer.toLowerCase()}`, icon: UserPlus, onClick: () => openSheet({ type: 'customer' }) },
            ].map(({ label, icon: Icon, onClick }) => (
              <button
                key={label}
                onClick={onClick}
                className="flex flex-col lg:flex-row items-center gap-1.5 lg:gap-2.5 px-3 py-3 rounded-2xl bg-white/10 hover:bg-white/20 ring-1 ring-white/15 text-xs sm:text-sm font-semibold transition-colors"
              >
                <Icon className="w-5 h-5" /> {label}
              </button>
            ))}
          </div>
        </div>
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
        <StatCard icon={<Wallet className="w-5 h-5" />} tone="emerald" label="Received today" value={formatCurrency(stats.today)} note={`${formatCurrency(stats.todayAuto)} by AutoPay`} />
        <Link href="/dashboard/overdue">
          <StatCard icon={<AlertTriangle className="w-5 h-5" />} tone="rose" label="Overdue" value={formatCurrency(stats.overdueTotal)} note={`${stats.overdue.length} to collect`} />
        </Link>
        <Link href="/dashboard/overdue">
          <StatCard icon={<RotateCw className="w-5 h-5" />} tone="orange" label="Bounced, retrying" value={formatCurrency(stats.bouncedTotal)} note={`${stats.bounced.length} AutoPay retries`} />
        </Link>
        <StatCard icon={<Clock3 className="w-5 h-5" />} tone="violet" label="Due in 7 days" value={formatCurrency(stats.comingUpTotal)} note={`${stats.comingUp.length} payments`} />
      </div>

      {/* Needs action */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 px-5 pt-5 pb-3">
          <IconChip tone="rose"><AlertTriangle className="w-5 h-5" /></IconChip>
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
          <div className="flex items-center gap-3 px-5 pt-5 pb-3">
            <IconChip tone="emerald"><Zap className="w-5 h-5" /></IconChip>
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
          <div className="flex items-center gap-3 px-5 pt-5 pb-3">
            <IconChip tone="amber"><CalendarClock className="w-5 h-5" /></IconChip>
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

      {/* Recent mandates */}
      {recentMandates.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <h3 className="text-base font-bold text-slate-900">Recent mandates</h3>
            <Link href="/dashboard/plans" className="text-sm font-semibold text-brand-700 inline-flex items-center gap-1">
              View all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {recentMandates.map((p) => {
              const c = customerById(p.customerId);
              const m = p.mandate!;
              const tone = m.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : m.status === 'PENDING' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600';
              const text = m.status === 'ACTIVE' ? 'Active' : m.status === 'PENDING' ? 'Waiting' : m.status === 'PAUSED' ? 'Paused' : 'Cancelled';
              return (
                <li key={p.id}>
                  <Link href={`/dashboard/customers/${p.customerId}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50">
                    <Avatar name={c?.name ?? '?'} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{c?.name ?? 'Unknown'}</div>
                      <div className="text-xs text-slate-500 truncate">{shortDate((p.createdAt ?? m.createdAt).slice(0, 10))} · {c?.phone}</div>
                    </div>
                    <div className="text-right space-y-1">
                      <div className="text-sm font-bold text-slate-900 tabular-nums">{formatCurrency(p.amount)}</div>
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${tone}`}>{text}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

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

