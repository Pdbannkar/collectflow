'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Phone, Plus, Search, Send, ShieldCheck, Users } from 'lucide-react';
import { useStore, dueLabel } from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Avatar, Card, EmptyState, PageHeader, Pills, ScoreBadge } from '@/components/ui';

type Filter = 'ALL' | 'OVERDUE' | 'RISKY' | 'NO_PLAN';
type Sort = 'NAME' | 'SCORE' | 'PENDING';

export default function CustomersPage() {
  const { customers, plans, dues, openSheet, remind, statusOf, outstandingOf, openDues, scoreOf, cfg, now } = useStore();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [sort, setSort] = useState<Sort>('NAME');

  const rows = useMemo(() => {
    return customers.map((c) => {
      const planCount = plans.filter((p) => p.customerId === c.id).length;
      const open = openDues(c.id);
      const pending = open.reduce((s, d) => s + outstandingOf(d), 0);
      const overdue = open.some((d) => statusOf(d) === 'OVERDUE');
      const next =
        open[0] ??
        dues.filter((d) => d.customerId === c.id && statusOf(d) === 'UPCOMING').sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
      return { c, planCount, pending, overdue, next, card: scoreOf(c.id) };
    });
  }, [customers, plans, dues, openDues, outstandingOf, statusOf, scoreOf]);

  const term = q.trim().toLowerCase();
  const shown = rows
    .filter(({ c, overdue, planCount, card }) => {
      if (filter === 'OVERDUE' && !overdue) return false;
      if (filter === 'RISKY' && !(card.grade === 'C' || card.grade === 'D')) return false;
      if (filter === 'NO_PLAN' && planCount > 0) return false;
      if (!term) return true;
      return c.name.toLowerCase().includes(term) || c.phone.includes(term) || (c.refId ?? '').toLowerCase().includes(term);
    })
    .sort((a, b) =>
      sort === 'SCORE' ? (a.card.score ?? 101) - (b.card.score ?? 101) : sort === 'PENDING' ? b.pending - a.pending : a.c.name.localeCompare(b.c.name),
    );

  const count = (f: Filter) =>
    rows.filter((r) => (f === 'OVERDUE' ? r.overdue : f === 'RISKY' ? r.card.grade === 'C' || r.card.grade === 'D' : f === 'NO_PLAN' ? r.planCount === 0 : true)).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title={cfg.customers}
        subtitle={`${customers.length} people`}
        action={
          <button onClick={() => openSheet({ type: 'customer' })} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold shadow-sm">
            <Plus className="w-4 h-4" /> Add
          </button>
        }
      />

      <div className="space-y-3">
        <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-xl px-3.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
          <Search className="w-5 h-5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search name, mobile or ${cfg.ref.toLowerCase()}`} className="w-full py-3 text-base focus:outline-none bg-transparent" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Pills
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'ALL', label: 'All' },
              { value: 'OVERDUE', label: `Overdue (${count('OVERDUE')})` },
              { value: 'RISKY', label: `Low score (${count('RISKY')})` },
              { value: 'NO_PLAN', label: `No plan (${count('NO_PLAN')})` },
            ]}
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 bg-white">
            <option value="NAME">Sort: Name</option>
            <option value="SCORE">Sort: Lowest score</option>
            <option value="PENDING">Sort: Most pending</option>
          </select>
        </div>
      </div>

      <Card className="overflow-hidden">
        {shown.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title={customers.length === 0 ? `No ${cfg.customers.toLowerCase()} yet` : 'No matches'}
            text={customers.length === 0 ? 'Add the people who pay you. You only need a name and mobile number.' : 'Try a different name or number.'}
            action={
              customers.length === 0 && (
                <button onClick={() => openSheet({ type: 'customer' })} className="px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-bold">
                  Add {cfg.customer.toLowerCase()}
                </button>
              )
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map(({ c, planCount, pending, overdue, next, card }) => {
              const st = next ? statusOf(next) : null;
              return (
                <li key={c.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-4 sm:px-5 py-4">
                  <Link href={`/dashboard/customers/${c.id}`} className="flex items-center gap-3 flex-1 min-w-0 group">
                    <Avatar name={c.name} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-base font-semibold text-slate-900 truncate group-hover:underline">{c.name}</span>
                        {c.panVerified && <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" aria-label="PAN verified" />}
                        <ScoreBadge card={card} />
                      </div>
                      <div className="text-sm text-slate-500">
                        +91 {c.phone}
                        {c.refId && <span className="text-slate-400"> · {c.refId}</span>}
                      </div>
                    </div>
                    <div className="text-right min-w-[7rem] hidden sm:block">
                      {planCount === 0 ? (
                        <span className="text-sm text-slate-400">No plan yet</span>
                      ) : pending > 0 ? (
                        <>
                          <div className="text-sm font-bold text-slate-900">{formatCurrency(pending)} pending</div>
                          <div className={`text-xs font-medium ${overdue ? 'text-rose-600' : 'text-amber-600'}`}>{next && st ? dueLabel(next, st, now) : ''}</div>
                        </>
                      ) : (
                        <>
                          <div className="text-sm font-semibold text-emerald-700">All paid</div>
                          <div className="text-xs text-slate-500">{next && st ? dueLabel(next, st, now) : ''}</div>
                        </>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 hidden sm:block" />
                  </Link>

                  <div className="flex items-center gap-2 w-full sm:w-auto pl-[3.25rem] sm:pl-0">
                    {planCount > 0 && (
                      <span className={`sm:hidden text-xs font-medium mr-auto ${overdue ? 'text-rose-600' : 'text-slate-500'}`}>
                        {pending > 0 ? `${formatCurrency(pending)} pending` : 'All paid'}
                      </span>
                    )}
                    <a href={`tel:+91${c.phone}`} title="Call" className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
                      <Phone className="w-4 h-4" />
                    </a>
                    <button onClick={() => remind(c.id)} title="WhatsApp reminder" className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
                      <Send className="w-4 h-4" />
                    </button>
                    {planCount === 0 ? (
                      <button onClick={() => openSheet({ type: 'plan', customerId: c.id })} className="px-3.5 py-2 rounded-xl border border-brand-600 text-brand-700 text-sm font-semibold hover:bg-brand-50">
                        + Plan
                      </button>
                    ) : (
                      <button onClick={() => openSheet({ type: 'collect', customerId: c.id })} className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">
                        Collect
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
