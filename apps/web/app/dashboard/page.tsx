'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle, BarChart3, Calendar, ChevronRight, HelpCircle, Link2, ShieldCheck, Zap,
} from 'lucide-react';
import { useStore, shortDate } from '@/lib/store';
import { formatCurrency, cn } from '@/lib/utils';
import { Card } from '@/components/ui';

type MandatePill = { label: string; cls: string };

const MANDATE_PILL: Record<'ACTIVE' | 'PENDING' | 'PAUSED' | 'REVOKED' | 'MANUAL', MandatePill> = {
  ACTIVE: { label: 'Active', cls: 'bg-[#E6F9F0] text-[#0F9D58]' },
  PENDING: { label: 'Pending', cls: 'bg-[#FEF3C7] text-[#D97706]' },
  PAUSED: { label: 'Paused', cls: 'bg-slate-100 text-slate-600' },
  REVOKED: { label: 'Cancelled', cls: 'bg-[#FEE2E2] text-[#DC2626]' },
  MANUAL: { label: 'Active', cls: 'bg-[#E6F9F0] text-[#0F9D58]' },
};

export default function HomePage() {
  const { plans, payments, dues, customerById, openSheet, statusOf, outstandingOf, openDues, now } = useStore();

  const metrics = useMemo(() => {
    const collectedTotal = payments
      .filter((p) => p.status === 'SUCCESS')
      .reduce((sum, p) => sum + p.amount, 0);

    const scheduledTotal = dues
      .filter((d) => statusOf(d) === 'UPCOMING' || statusOf(d) === 'DUE')
      .reduce((sum, d) => sum + outstandingOf(d), 0);

    const open = openDues();
    const overdueDues = open.filter((d) => statusOf(d) === 'OVERDUE' || statusOf(d) === 'BOUNCED');
    const overdueTotal = overdueDues.reduce((sum, d) => sum + outstandingOf(d), 0);

    // Latest 4 mandates created (newest first)
    const latest4 = [...plans]
      .sort((a, b) => {
        const at = a.mandate?.createdAt ?? a.createdAt ?? a.startDate;
        const bt = b.mandate?.createdAt ?? b.createdAt ?? b.startDate;
        return bt.localeCompare(at);
      })
      .slice(0, 4)
      .map((plan) => {
        const c = customerById(plan.customerId);
        const ownDues = dues.filter((d) => d.planId === plan.id);
        const hasOverdue = ownDues.some((d) => statusOf(d) === 'OVERDUE' || statusOf(d) === 'BOUNCED');
        const allPaid = ownDues.length > 0 && ownDues.every((d) => statusOf(d) === 'PAID');
        const totalValue = plan.count ? plan.amount * plan.count : plan.amount;
        const createdAt = plan.mandate?.createdAt ?? plan.createdAt ?? plan.startDate;
        const rail = plan.method === 'ENACH' || plan.mandate?.method === 'ENACH' ? 'eNACH' : 'UPI';
        const pillKey = plan.status === 'PAUSED' ? 'PAUSED' : plan.mandate ? plan.mandate.status : 'MANUAL';
        const subStatus = hasOverdue ? 'Overdue' : allPaid ? 'Fully paid' : 'Upcoming';
        return { plan, c, totalValue, createdAt, rail, pill: MANDATE_PILL[pillKey], subStatus, hasOverdue, allPaid };
      });

    return {
      collectedTotal,
      scheduledTotal,
      overdueTotal,
      overdueCount: overdueDues.length,
      latest4,
    };
  }, [plans, payments, dues, openDues, statusOf, outstandingOf, customerById]);

  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-5">
      {/* 1. Hero Card: Branded Visual Banner + Full-Width Primary CTA "Create mandate" */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#6C3CE9] via-[#5B21B6] to-[#3B0764] text-white p-5 sm:p-7 shadow-lg shadow-brand-700/20">
        <div className="absolute -top-16 -right-12 w-48 h-48 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="absolute -bottom-20 left-1/4 w-56 h-56 rounded-full bg-purple-300/15 blur-3xl" aria-hidden />
        <div className="relative space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold tracking-wide uppercase">
                <Zap className="w-3.5 h-3.5" /> Automated Collections
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-2.5">
                {greeting}! Collect on autopilot.
              </h1>
              <p className="text-xs sm:text-sm text-white/80 mt-1 max-w-lg">
                Send UPI AutoPay &amp; eNACH mandate links in 30 seconds. Direct T+1 settlement at 1% + GST.
              </p>
            </div>
            <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-white/15 items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => openSheet({ type: 'mandate' })}
            className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#6C3CE9] text-sm sm:text-base font-extrabold shadow-md transition-colors"
          >
            <Link2 className="w-5 h-5" /> Create mandate
          </button>
        </div>
      </div>

      {/* 2. Collection Summary Card */}
      <Card className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Collected</span>
            <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 mt-1 tracking-tight tabular-nums">
              {formatCurrency(metrics.collectedTotal)}
            </div>
          </div>
          {metrics.overdueCount > 0 && (
            <Link
              href="/dashboard/overdue"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-xs font-bold hover:opacity-90"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {metrics.overdueCount} follow-up{metrics.overdueCount > 1 ? 's' : ''}
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="rounded-xl bg-[#F8F9FB] p-3.5 border border-slate-200/70">
            <span className="block text-xs font-semibold text-slate-500">Scheduled</span>
            <span className="block text-lg font-extrabold text-slate-900 mt-0.5 tabular-nums">
              {formatCurrency(metrics.scheduledTotal)}
            </span>
          </div>
          <Link href="/dashboard/overdue" className="rounded-xl bg-[#FEE2E2]/45 p-3.5 border border-rose-200/70 hover:bg-[#FEE2E2]/70 transition-colors">
            <span className="block text-xs font-semibold text-[#DC2626]">Overdue</span>
            <span className="block text-lg font-extrabold text-[#DC2626] mt-0.5 tabular-nums">
              {formatCurrency(metrics.overdueTotal)}
            </span>
          </Link>
        </div>
      </Card>

      {/* 3. Quick Actions Row (3 Icon Tiles) */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => openSheet({ type: 'calendar' })}
          className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 flex flex-col items-center text-center gap-2 hover:border-[#6C3CE9]/40 hover:shadow-sm transition-all"
        >
          <span className="w-10 h-10 rounded-xl bg-brand-50 text-[#6C3CE9] flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </span>
          <span className="text-xs sm:text-sm font-bold text-slate-800 leading-tight">Settlement Calendar</span>
        </button>

        <Link
          href="/dashboard/reports"
          className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 flex flex-col items-center text-center gap-2 hover:border-[#6C3CE9]/40 hover:shadow-sm transition-all"
        >
          <span className="w-10 h-10 rounded-xl bg-brand-50 text-[#6C3CE9] flex items-center justify-center">
            <BarChart3 className="w-5 h-5" />
          </span>
          <span className="text-xs sm:text-sm font-bold text-slate-800 leading-tight">Reports</span>
        </Link>

        <button
          type="button"
          onClick={() => openSheet({ type: 'help' })}
          className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 flex flex-col items-center text-center gap-2 hover:border-[#6C3CE9]/40 hover:shadow-sm transition-all"
        >
          <span className="w-10 h-10 rounded-xl bg-brand-50 text-[#6C3CE9] flex items-center justify-center">
            <HelpCircle className="w-5 h-5" />
          </span>
          <span className="text-xs sm:text-sm font-bold text-slate-800 leading-tight">Help</span>
        </button>
      </div>

      {/* 4. Recent Mandates List */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100">
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900">Latest 4 mandates created</h2>
          <Link href="/dashboard/plans" className="inline-flex items-center gap-0.5 text-xs sm:text-sm font-bold text-[#6C3CE9] hover:underline">
            View all <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        {metrics.latest4.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-500">No mandates created yet. Tap Create mandate to get started.</p>
            <button
              type="button"
              onClick={() => openSheet({ type: 'mandate' })}
              className="px-4 py-2.5 rounded-xl bg-[#6C3CE9] text-white text-sm font-bold"
            >
              Create mandate
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {metrics.latest4.map(({ plan, c, totalValue, createdAt, rail, pill, subStatus, hasOverdue, allPaid }) => {
              const initials = (c?.name ?? '?')
                .split(' ')
                .map((p) => p[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();
              return (
                <li key={plan.id}>
                  <Link
                    href={`/dashboard/customers/${plan.customerId}`}
                    className="flex items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="relative flex-shrink-0">
                      <div className="w-11 h-11 rounded-full bg-brand-100 text-[#6C3CE9] font-extrabold text-sm flex items-center justify-center">
                        {initials}
                      </div>
                      <span className={cn(
                        'absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold text-white shadow-sm',
                        rail === 'eNACH' ? 'bg-slate-800' : 'bg-[#6C3CE9]',
                      )}>
                        {rail}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 truncate">{c?.name ?? 'Customer'}</div>
                      <div className="text-xs text-slate-500 truncate tabular-nums">
                        {shortDate(createdAt)} · +91 {c?.phone ?? ''}
                      </div>
                      <div className={cn(
                        'text-[11px] font-semibold mt-0.5',
                        hasOverdue ? 'text-[#DC2626]' : allPaid ? 'text-[#0F9D58]' : 'text-slate-500',
                      )}>
                        {subStatus}
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0 space-y-1">
                      <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatCurrency(totalValue)}
                      </div>
                      <span className={cn('inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold', pill.cls)}>
                        {pill.label}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
