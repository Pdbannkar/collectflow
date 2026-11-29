'use client';

import React, { useMemo, useState } from 'react';
import { BellRing, Info } from 'lucide-react';
import { useStore, daysLate, MAX_ATTEMPTS } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Card, EmptyState, PageHeader, Pills } from '@/components/ui';
import { DueRow } from '@/components/due-row';

type Filter = 'ALL' | 'OVERDUE' | 'BOUNCED' | 'DUE' | 'PROMISED';

export default function FollowUpsPage() {
  const { openDues, statusOf, outstandingOf, now, cfg, settings } = useStore();
  const [filter, setFilter] = useState<Filter>('ALL');

  const all = useMemo(() => openDues().sort((a, b) => daysLate(b, now) - daysLate(a, now)), [openDues, now]);
  const by = (f: Filter) =>
    all.filter((d) => (f === 'ALL' ? true : f === 'PROMISED' ? !!d.promise : statusOf(d) === f));
  const shown = by(filter);
  const sum = (list: typeof all) => list.reduce((s, d) => s + outstandingOf(d), 0);

  return (
    <div className="space-y-5">
      <PageHeader title="Follow-ups" subtitle={`${all.length} ${cfg.dueLower}s pending · ${formatCurrency(sum(all))}`} />

      <div className="grid grid-cols-3 gap-3">
        <Mini label="Overdue" value={sum(by('OVERDUE'))} n={by('OVERDUE').length} cls="text-rose-600" />
        <Mini label="Bounced, retrying" value={sum(by('BOUNCED'))} n={by('BOUNCED').length} cls="text-orange-600" />
        <Mini label="Due, not yet paid" value={sum(by('DUE'))} n={by('DUE').length} cls="text-amber-600" />
      </div>

      <Pills
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'ALL', label: `All (${all.length})` },
          { value: 'OVERDUE', label: `Overdue (${by('OVERDUE').length})` },
          { value: 'BOUNCED', label: `Bounced (${by('BOUNCED').length})` },
          { value: 'DUE', label: `Due (${by('DUE').length})` },
          { value: 'PROMISED', label: `Promised (${by('PROMISED').length})` },
        ]}
      />

      <Card className="overflow-hidden">
        {shown.length === 0 ? (
          <EmptyState icon={<BellRing className="w-6 h-6" />} title="Nothing to follow up" text="All payments in this list are collected." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((d) => (
              <DueRow key={d.id} due={d} />
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-4 flex gap-3 text-sm text-slate-600 bg-slate-50">
        <Info className="w-5 h-5 text-slate-400 flex-shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-800">How AutoPay retries work:</strong> the customer gets a notice the day before. On the due date we try at 7 AM; if it
          bounces we retry at 2 PM, next day 7 AM and the day after at 10 PM ({MAX_ATTEMPTS} tries in total, the most NPCI allows, all in non-peak hours).
          If it still fails it becomes <strong>overdue</strong> after {settings.graceDays} days. You can <strong>re-hit</strong> the mandate any time a try is left,
          send a payment link, or record cash / online payment yourself.
        </p>
      </Card>
    </div>
  );
}

function Mini({ label, value, n, cls }: { label: string; value: number; n: number; cls: string }) {
  return (
    <Card className="p-3 sm:p-4">
      <div className="text-xs sm:text-sm font-medium text-slate-500">{label}</div>
      <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5">{formatCurrency(value)}</div>
      <div className={`text-xs font-semibold ${cls}`}>{n} pending</div>
    </Card>
  );
}
