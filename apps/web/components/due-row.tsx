'use client';

import React from 'react';
import Link from 'next/link';
import { Handshake, Link2, RotateCw, Send } from 'lucide-react';
import {
  useStore, Due, MAX_ATTEMPTS, canDebit, nextAttemptAt, lastBounce, daysLate, promiseBroken, dueLabel, shortDate, lateFeeFor,
} from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Avatar, DueBadge, ScoreBadge } from './ui';

/** One unpaid due with everything needed to act on it. */
export function DueRow({ due, showCustomer = true }: { due: Due; showCustomer?: boolean }) {
  const { customerById, planById, statusOf, outstandingOf, scoreOf, rehit, sendPaymentLink, openSheet, remind, cfg, now, settings } = useStore();
  const c = customerById(due.customerId);
  const plan = planById(due.planId);
  const st = statusOf(due);
  const used = due.attempts.length;
  const live = canDebit(plan);
  const next = nextAttemptAt(due, plan);
  const bounce = lastBounce(due);
  const fee = lateFeeFor(due, settings, now);
  const canRehit = live && used < MAX_ATTEMPTS && st !== 'PAID' && st !== 'UPCOMING';
  const broken = promiseBroken(due, settings, now);

  const lines: { text: string; cls?: string }[] = [];
  if (st === 'BOUNCED' || (st === 'OVERDUE' && bounce)) {
    lines.push({ text: `Bounced: ${bounce?.reason}`, cls: 'text-rose-600' });
  }
  if (plan?.mandate) {
    if (plan.mandate.status === 'PAUSED' || plan.mandate.status === 'REVOKED') {
      lines.push({ text: `AutoPay ${plan.mandate.status === 'PAUSED' ? 'paused' : 'cancelled'} by customer`, cls: 'text-amber-700' });
    } else if (plan.mandate.status === 'PENDING') {
      lines.push({ text: 'AutoPay not approved yet', cls: 'text-slate-500' });
    } else if (st !== 'UPCOMING') {
      lines.push({
        text: `${used} of ${MAX_ATTEMPTS} AutoPay tries used${next ? ` · next ${next.toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}`,
      });
    }
  } else if (st !== 'UPCOMING') {
    lines.push({ text: 'Manual collection (no AutoPay)' });
  }
  if (due.promise && st !== 'PAID') {
    lines.push({ text: `${broken ? 'Promise broken' : 'Promised'}: ${shortDate(due.promise.date)}${due.promise.note ? ` · ${due.promise.note}` : ''}`, cls: broken ? 'text-rose-600 font-semibold' : 'text-indigo-700 font-semibold' });
  }

  return (
    <li className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        {showCustomer && <Avatar name={c?.name ?? '?'} />}
        <div className="min-w-0 flex-1">
          {showCustomer && (
            <div className="flex items-center gap-2 flex-wrap">
              <Link href={`/dashboard/customers/${due.customerId}`} className="text-base font-semibold text-slate-900 hover:underline truncate">
                {c?.name}
              </Link>
              {c && <ScoreBadge card={scoreOf(c.id)} />}
            </div>
          )}
          <div className="text-sm text-slate-600 flex items-center gap-2 flex-wrap">
            <span>
              {plan?.name} · {cfg.due} #{due.seq} · {shortDate(due.dueDate)}
            </span>
            <DueBadge status={st} label={st === 'OVERDUE' ? `Overdue ${daysLate(due, now)}d` : st === 'BOUNCED' ? (next ? 'Bounced · retrying' : 'Bounced · no retries left') : st === 'DUE' ? dueLabel(due, st, now) : undefined} />
          </div>
          {lines.map((l, i) => (
            <div key={i} className={`text-xs mt-0.5 ${l.cls ?? 'text-slate-500'}`}>{l.text}</div>
          ))}
        </div>
        <div className="text-right sm:hidden">
          <div className="text-base font-bold text-slate-900">{formatCurrency(outstandingOf(due))}</div>
          {fee > 0 && <div className="text-[11px] text-rose-600">incl. ₹{fee} late fee</div>}
        </div>
      </div>

      <div className="hidden sm:block text-right w-28 flex-shrink-0">
        <div className="text-base font-bold text-slate-900">{formatCurrency(outstandingOf(due))}</div>
        {fee > 0 && <div className="text-[11px] text-rose-600">incl. ₹{fee} late fee</div>}
      </div>

      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
        {canRehit && (
          <IconBtn title={`Re-hit mandate (${MAX_ATTEMPTS - used} left)`} onClick={() => rehit(due.id)}>
            <RotateCw className="w-4 h-4" /> <span className="sm:hidden lg:inline">Re-hit</span>
          </IconBtn>
        )}
        {!canRehit && st !== 'UPCOMING' && (
          <IconBtn title="Send PayU payment link on WhatsApp" onClick={() => sendPaymentLink(due.id)}>
            <Link2 className="w-4 h-4" /> <span className="sm:hidden lg:inline">Link</span>
          </IconBtn>
        )}
        {st === 'UPCOMING' && c && (
          <IconBtn title="Send reminder" onClick={() => remind(c.id)}>
            <Send className="w-4 h-4" />
          </IconBtn>
        )}
        {st !== 'UPCOMING' && (
          <IconBtn title="Promise to pay" onClick={() => openSheet({ type: 'promise', dueId: due.id })}>
            <Handshake className="w-4 h-4" />
          </IconBtn>
        )}
        <button
          onClick={() => openSheet({ type: 'collect', customerId: due.customerId, dueId: due.id })}
          className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold whitespace-nowrap"
        >
          Collect
        </button>
      </div>
    </li>
  );
}

function IconBtn({ children, title, onClick }: { children: React.ReactNode; title: string; onClick: () => void }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap">
      {children}
    </button>
  );
}
