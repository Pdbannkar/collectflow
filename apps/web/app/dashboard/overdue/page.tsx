'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, BellRing, Clock3, Info, RotateCw } from 'lucide-react';
import { useStore, daysLate, MAX_ATTEMPTS } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Card, EmptyState, PageHeader, Pills, StatCard, IconChip } from '@/components/ui';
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
        <StatCard icon={<AlertTriangle className="w-5 h-5" />} tone="rose" label="Overdue" value={formatCurrency(sum(by('OVERDUE')))} note={`${by('OVERDUE').length} pending`} />
        <StatCard icon={<RotateCw className="w-5 h-5" />} tone="orange" label="Bounced" value={formatCurrency(sum(by('BOUNCED')))} note={`${by('BOUNCED').length} retrying`} />
        <StatCard icon={<Clock3 className="w-5 h-5" />} tone="amber" label="Due, unpaid" value={formatCurrency(sum(by('DUE')))} note={`${by('DUE').length} pending`} />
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

      <Card className="p-4 flex gap-3 text-sm text-slate-600 bg-gradient-to-br from-white to-brand-50/60">
        <IconChip tone="brand"><Info className="w-5 h-5" /></IconChip>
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
