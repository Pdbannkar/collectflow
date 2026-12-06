'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft, ChevronDown, Lock, MessageCircle, Phone, Printer, ShieldCheck, Lightbulb, Zap, Plus,
  Link2, Copy, ExternalLink, RefreshCw, Send,
} from 'lucide-react';
import { messageLog, statusUrl, EVENT_LABEL, LogEntry } from '@/lib/status-view';
import {
  useStore, Plan, Due, FREQ_LABEL, paidHow, paidOn, shortDate, lateFeeFor, daysLate, nextAttemptAt,
} from '@/lib/store';
import { formatCurrency } from '@/lib/utils';
import { Avatar, Card, DueBadge, ScoreBadge } from '@/components/ui';

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { customerById, plans, dues, oneTimes, scoreOf, openSheet, remind, outstandingOf, openDues, cfg, settings, now } = useStore();
  const c = customerById(id);

  if (!c) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Card className="p-8 text-center text-slate-500">This {cfg.customer.toLowerCase()} was not found.</Card>
      </div>
    );
  }

  const card = scoreOf(c.id);
  const myPlans = plans.filter((p) => p.customerId === c.id);
  const myOneTimes = oneTimes.filter((o) => o.customerId === c.id);
  const pending = openDues(c.id).reduce((s, d) => s + outstandingOf(d), 0);
  const received =
    dues.filter((d) => d.customerId === c.id).reduce((s, d) => s + d.collections.reduce((x, k) => x + k.amount, 0) + d.attempts.filter((a) => a.ok).reduce((x, a) => x + a.amount, 0), 0) +
    myOneTimes.reduce((s, o) => s + o.amount, 0);

  const waText = encodeURIComponent(
    `Hello ${c.name}, here is your statement from ${settings.businessName || 'us'}.\nTotal paid: ${formatCurrency(received)}\nPending: ${formatCurrency(pending)}\nThank you!`,
  );

  return (
    <div className="space-y-5">
      <div className="print:hidden"><BackLink /></div>

      {/* Header */}
      <Card className="p-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Avatar name={c.name} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xl font-extrabold text-slate-900 truncate">{c.name}</h2>
                {c.panVerified && <ShieldCheck className="w-4 h-4 text-emerald-500" aria-label="PAN verified" />}
              </div>
              <div className="text-sm text-slate-500">
                +91 {c.phone}
                {c.refId && <> · {cfg.ref} {c.refId}</>}
              </div>
              <div className="text-sm mt-1">
                <span className="text-slate-500">Paid </span>
                <strong className="text-emerald-700">{formatCurrency(received)}</strong>
                <span className="text-slate-500"> · Pending </span>
                <strong className={pending > 0 ? 'text-rose-600' : 'text-slate-700'}>{formatCurrency(pending)}</strong>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap print:hidden">
            <a href={`tel:+91${c.phone}`} title="Call" className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
              <Phone className="w-4 h-4" />
            </a>
            <a href={`https://wa.me/91${c.phone}?text=${waText}`} target="_blank" rel="noreferrer" title="Share statement on WhatsApp" className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
              <MessageCircle className="w-4 h-4" />
            </a>
            <button onClick={() => window.print()} title="Print / save statement as PDF" className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50">
              <Printer className="w-4 h-4" />
            </button>
            <button onClick={() => remind(c.id)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Remind
            </button>
            <button onClick={() => openSheet({ type: 'collect', customerId: c.id })} className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold">
              Collect
            </button>
          </div>
        </div>
      </Card>

      {/* Scorecard */}
      <Card className="p-5">
        <div className="flex items-start gap-4">
          <ScoreBadge card={card} size="lg" />
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-slate-900">Payment score · {card.label}</h3>
            <p className="text-sm text-slate-500">
              {card.score === null
                ? 'Score appears after the first payment is due.'
                : `Based on ${card.counted} ${cfg.dueLower}${card.counted === 1 ? '' : 's'}: AutoPay success, retries, days late, how they paid, and promises kept.`}
            </p>
            {card.mandateIssue && <p className="text-sm text-amber-700 font-semibold mt-1">⚠ {card.mandateIssue} (−15 points)</p>}
          </div>
        </div>
        {card.score !== null && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
            <Stat label="On time" value={`${card.onTimePct}%`} />
            <Stat label="AutoPay 1st try" value={card.autopayFirstTry} />
            <Stat label="Paid on retry" value={card.paidOnRetry} />
            <Stat label="Paid late" value={card.paidLate ? `${card.paidLate} (avg ${card.avgDaysLate}d)` : 0} />
            <Stat label="Overdue now" value={card.overdueNow} warn={card.overdueNow > 0} />
            <Stat label="Bounces" value={card.bounces} warn={card.bounces > 3} />
            <Stat label="Late: cash / online" value={`${card.cashLate} / ${card.onlineLate}`} />
            <Stat label="Broken promises" value={card.brokenPromises} warn={card.brokenPromises > 0} />
          </div>
        )}
        {card.tip && (
          <div className="mt-4 p-3 rounded-xl bg-amber-50 text-amber-900 text-sm flex gap-2">
            <Lightbulb className="w-4 h-4 flex-shrink-0 mt-0.5" /> {card.tip}
          </div>
        )}
      </Card>

      {/* Plans + statement */}
      {myPlans.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-slate-500 mb-3">No payment plan yet.</p>
          <button onClick={() => openSheet({ type: 'plan', customerId: c.id })} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-bold">
            <Plus className="w-4 h-4" /> Set up a plan
          </button>
        </Card>
      ) : (
        myPlans.map((p) => <PlanStatement key={p.id} plan={p} dues={dues.filter((d) => d.planId === p.id)} />)
      )}

      {myPlans.length > 0 && <MessageLog customerId={c.id} />}

      {myOneTimes.length > 0 && (
        <Card className="overflow-hidden">
          <h3 className="px-5 pt-5 pb-3 text-base font-bold text-slate-900">Other payments</h3>
          <ul className="divide-y divide-slate-100">
            {myOneTimes.map((o) => (
              <li key={o.id} className="px-5 py-3 flex items-center justify-between text-sm">
                <span>
                  <span className="font-semibold text-slate-900">{o.note || 'One-time payment'}</span>
                  <span className="text-slate-500"> · {shortDate(o.date)} · {o.mode}{o.ref ? ` · ${o.ref}` : ''}</span>
                </span>
                <span className="font-bold text-slate-900">{formatCurrency(o.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p suppressHydrationWarning className="hidden print:block text-xs text-slate-500">
        Statement generated on {now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} by CollectFlow for {settings.businessName}.
      </p>
    </div>
  );
}

function StatusLinkBar({ plan }: { plan: Plan }) {
  const { customerById, settings, showToast, logMessage, rotateStatusLink } = useStore();
  const c = customerById(plan.customerId);
  if (!plan.statusToken || !c) return null;
  const url = statusUrl(plan.statusToken);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Status link copied.');
    } catch {
      window.prompt('Copy this link', url);
    }
  };
  // Free: opens WhatsApp on your own phone/computer with the message ready to send.
  const text =
    `Hello ${c.name.split(' ')[0]},\n\nHere is the payment status of your plan ${plan.name} with ${settings.businessName || 'us'}. ` +
    `Tap the link to see paid, upcoming and overdue instalments:\n${url}`;
  const send = () => {
    logMessage({ customerId: c.id, planId: plan.id, event: 'STATUS_LINK', via: 'WhatsApp (your phone)' });
    window.open(`https://wa.me/91${c.phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };
  const rotate = () => {
    if (window.confirm('Make a new link? The old link will stop working for the customer.')) rotateStatusLink(plan.id);
  };

  const btn = 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50';
  return (
    <div className="px-5 py-3 border-b border-slate-100 bg-indigo-50/40 flex flex-col sm:flex-row sm:items-center gap-2 print:hidden">
      <div className="flex items-center gap-2 flex-1 min-w-0 text-sm">
        <Link2 className="w-4 h-4 text-indigo-600 flex-shrink-0" />
        <span className="font-semibold text-slate-900 whitespace-nowrap">Customer status page</span>
        <span className="text-xs text-slate-400 truncate hidden md:inline">{url.replace(/^https?:\/\//, '')}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button onClick={copy} className={btn}><Copy className="w-3.5 h-3.5" /> Copy link</button>
        <button onClick={send} className={`${btn} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}><Send className="w-3.5 h-3.5" /> Send on WhatsApp</button>
        <a href={`/s/${plan.statusToken}`} target="_blank" rel="noreferrer" className={btn}><ExternalLink className="w-3.5 h-3.5" /> Open</a>
        <button onClick={rotate} title="Make a new link and stop the old one" className={btn}><RefreshCw className="w-3.5 h-3.5" /> New link</button>
      </div>
    </div>
  );
}

const LOG_TONE: Record<string, string> = {
  PAYMENT_SUCCESS: 'bg-emerald-500', MANDATE_ACTIVE: 'bg-emerald-500',
  PAYMENT_FAILED: 'bg-amber-500', RETRY_SCHEDULED: 'bg-amber-500', MANDATE_PAUSED: 'bg-amber-500',
  PAYMENT_OVERDUE: 'bg-rose-500', MANDATE_CANCELLED: 'bg-rose-500',
  PRE_DEBIT_NOTICE: 'bg-indigo-500', STATUS_LINK: 'bg-indigo-500',
};

function MessageLog({ customerId }: { customerId: string }) {
  const store = useStore();
  const [all, setAll] = useState(false);
  const log: LogEntry[] = messageLog(store, customerId, store.now);
  const shown = all ? log : log.slice(0, 8);

  return (
    <Card className="overflow-hidden print:hidden">
      <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5"><MessageCircle className="w-4 h-4 text-emerald-600" /> Messages to customer</h3>
          <p className="text-xs text-slate-500">
            Automatic WhatsApp messages, each with a Check Payment Status button. Demo: shows what will be sent once WhatsApp is connected.
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">{log.length} total</span>
      </div>
      {log.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-slate-500">No messages yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((m) => (
            <li key={m.id} className="px-5 py-2.5 flex items-center gap-3 text-sm">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${LOG_TONE[m.event] ?? 'bg-slate-400'}`} />
              <span className="flex-1 min-w-0">
                <span className="font-semibold text-slate-900">{EVENT_LABEL[m.event]}</span>
                {m.detail && <span className="text-slate-500"> · {m.detail}</span>}
                <span className="block text-[11px] text-slate-400">{m.auto ? 'Automatic' : 'Sent by you'} · {m.via}</span>
              </span>
              <span className="text-xs text-slate-500 whitespace-nowrap" suppressHydrationWarning>
                {new Date(m.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
              </span>
            </li>
          ))}
        </ul>
      )}
      {log.length > shown.length && (
        <button onClick={() => setAll(true)} className="w-full py-2.5 text-sm font-semibold text-brand-700 border-t border-slate-100 hover:bg-slate-50">
          Show all {log.length}
        </button>
      )}
    </Card>
  );
}

function PlanStatement({ plan, dues }: { plan: Plan; dues: Due[] }) {
  const { statusOf, outstandingOf, cfg, settings, now, approveMandate, setMandateStatus, showToast, waiveLateFee, live, requestMandate, cancelMandate } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const sorted = [...dues].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  // Show history + the next 2 upcoming ones
  const firstUpcoming = sorted.findIndex((d) => statusOf(d) === 'UPCOMING');
  const visible = firstUpcoming === -1 ? sorted : sorted.slice(0, firstUpcoming + 2);
  const paidCount = sorted.filter((d) => statusOf(d) === 'PAID').length;
  const m = plan.mandate;

  return (
    <Card className="overflow-hidden">
      <div className="p-5 flex flex-col sm:flex-row sm:items-start gap-4 border-b border-slate-100">
        <div className="flex-1">
          <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
          <p className="text-sm text-slate-500">
            {formatCurrency(plan.amount)} · {FREQ_LABEL[plan.frequency]} · {plan.count === null ? 'until stopped' : `${paidCount} of ${plan.count} paid`}
            {plan.status === 'PAUSED' && <span className="text-amber-700 font-semibold"> · Plan paused</span>}
          </p>
        </div>

        <div className={`rounded-xl p-3 text-sm sm:w-72 ${m ? (m.status === 'ACTIVE' ? 'bg-emerald-50' : m.status === 'PENDING' ? 'bg-slate-50' : 'bg-amber-50') : 'bg-slate-50'}`}>
          {m ? (
            <>
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Zap className="w-4 h-4" /> UPI AutoPay ·{' '}
                {m.status === 'ACTIVE' ? 'Active' : m.status === 'PENDING' ? 'Waiting for approval' : m.status === 'PAUSED' ? 'Paused by customer' : 'Cancelled by customer'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                PayU · {m.umrn}
                {m.locked && (
                  <span className="inline-flex items-center gap-0.5 ml-1 text-emerald-700 font-semibold">
                    <Lock className="w-3 h-3" /> Locked
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-2 print:hidden">
                {live ? (
                  <>
                    {m.status === 'PENDING' && <SmallBtn onClick={() => requestMandate(plan.id)}>Copy approval link</SmallBtn>}
                    {(m.status === 'PAUSED' || m.status === 'REVOKED') && <SmallBtn onClick={() => requestMandate(plan.id)}>New AutoPay link</SmallBtn>}
                    {(m.status === 'ACTIVE' || m.status === 'PENDING') && !m.locked && (
                      <SmallBtn onClick={() => { if (window.confirm('Cancel AutoPay for this plan? You will need to collect future payments manually.')) void cancelMandate(plan.id); }}>Cancel AutoPay</SmallBtn>
                    )}
                  </>
                ) : (
                  <>
                    {m.status === 'PENDING' && (
                      <>
                        <SmallBtn onClick={() => showToast('AutoPay approval link sent again on WhatsApp.')}>Resend link</SmallBtn>
                        <SmallBtn demo onClick={() => approveMandate(plan.id)}>Customer approved</SmallBtn>
                      </>
                    )}
                    {m.status === 'ACTIVE' && !m.locked && (
                      <SmallBtn demo onClick={() => setMandateStatus(plan.id, 'PAUSED')}>Customer pauses</SmallBtn>
                    )}
                    {(m.status === 'PAUSED' || m.status === 'REVOKED') && (
                      <>
                        <SmallBtn onClick={() => showToast('Request to turn AutoPay back on sent on WhatsApp.')}>Ask to resume</SmallBtn>
                        <SmallBtn demo onClick={() => setMandateStatus(plan.id, 'ACTIVE')}>Customer resumed</SmallBtn>
                      </>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="text-slate-600">Manual collection (no AutoPay)</div>
          )}
        </div>
      </div>

      <StatusLinkBar plan={plan} />

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left font-semibold px-5 py-2.5">#</th>
              <th className="text-left font-semibold px-3 py-2.5">Due date</th>
              <th className="text-right font-semibold px-3 py-2.5">Amount</th>
              <th className="text-left font-semibold px-3 py-2.5">Status</th>
              <th className="text-left font-semibold px-3 py-2.5">How / when paid</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((d) => {
              const st = statusOf(d);
              const fee = lateFeeFor(d, settings, now);
              const pOn = paidOn(d, settings, now);
              const hasDetail = d.attempts.length > 0 || d.collections.length > 0 || !!d.promise;
              const nxt = nextAttemptAt(d, plan);
              return (
                <React.Fragment key={d.id}>
                  <tr className={st === 'OVERDUE' ? 'bg-rose-50/40' : ''}>
                    <td className="px-5 py-3 text-slate-500">{d.seq}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{shortDate(d.dueDate)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{formatCurrency(d.amount + fee)}</span>
                      {fee > 0 && <div className="text-[11px] text-rose-600">+₹{fee} late fee</div>}
                    </td>
                    <td className="px-3 py-3">
                      <DueBadge status={st} label={st === 'OVERDUE' ? `Overdue ${daysLate(d, now)}d` : undefined} />
                      {st !== 'PAID' && st !== 'UPCOMING' && outstandingOf(d) < d.amount + fee && (
                        <div className="text-[11px] text-amber-700 mt-0.5">{formatCurrency(outstandingOf(d))} left</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {st === 'PAID' ? `${paidHow(d)} · ${shortDate(pOn!)}` : st === 'UPCOMING' && m?.status === 'ACTIVE' ? 'AutoPay will collect' : nxt ? `Next try ${nxt.toLocaleString('en-IN', { weekday: 'short', hour: 'numeric' })}` : '—'}
                    </td>
                    <td className="px-3 py-3 text-right print:hidden">
                      {hasDetail && (
                        <button onClick={() => setOpen(open === d.id ? null : d.id)} className="p-1 rounded text-slate-400 hover:bg-slate-100" aria-label="Show details">
                          <ChevronDown className={`w-4 h-4 transition-transform ${open === d.id ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </td>
                  </tr>
                  {open === d.id && (
                    <tr className="bg-slate-50/70">
                      <td />
                      <td colSpan={5} className="px-3 py-3">
                        <ul className="space-y-1 text-xs text-slate-600">
                          {d.attempts.map((a, i) => (
                            <li key={a.id}>
                              <span className={a.ok ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>{a.ok ? '✓' : '✕'} AutoPay {i === 0 ? 'attempt' : `retry ${i}`}</span>{' '}
                              · {new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                              {a.manual && ' · re-hit by you'}
                              {a.reason && ` · ${a.reason}`}
                            </li>
                          ))}
                          {d.processing && <li className="text-amber-700 font-semibold">⏳ AutoPay debit is with the bank · result usually within 10 minutes</li>}
                          {d.collections.map((k) => (
                            <li key={k.id}>
                              <span className="text-emerald-700 font-semibold">✓ {k.mode}</span> · {formatCurrency(k.amount)} received {shortDate(k.date)}
                              {k.ref && ` · Ref ${k.ref}`}
                              {k.by && ` · by ${k.by}`}
                              {k.note && ` · ${k.note}`}
                            </li>
                          ))}
                          {d.promise && (
                            <li className="text-indigo-700">
                              Promise made {shortDate(d.promise.madeOn)} to pay by {shortDate(d.promise.date)}
                              {d.promise.note && ` · ${d.promise.note}`}
                            </li>
                          )}
                          {fee > 0 && st !== 'PAID' && (
                            <li className="print:hidden">
                              <button onClick={() => waiveLateFee(d.id)} className="text-brand-700 font-semibold hover:underline">Waive ₹{fee} late fee</button>
                            </li>
                          )}
                        </ul>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {cfg.due && visible.length < sorted.length && (
        <p className="px-5 py-3 text-xs text-slate-400 border-t border-slate-100">
          + {sorted.length - visible.length} more upcoming {cfg.dueLower}s
        </p>
      )}
    </Card>
  );
}

function SmallBtn({ children, onClick, demo }: { children: React.ReactNode; onClick: () => void; demo?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={demo ? 'Demo only: simulates what the customer does in their UPI app' : undefined}
      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${demo ? 'border-dashed border-slate-300 text-slate-500 hover:bg-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
    >
      {demo && 'Demo: '}
      {children}
    </button>
  );
}

function Stat({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return (
    <div className="p-3 rounded-xl bg-slate-50">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-base font-bold ${warn ? 'text-rose-600' : 'text-slate-900'}`}>{value}</div>
    </div>
  );
}

function BackLink() {
  const { cfg } = useStore();
  return (
    <Link href="/dashboard/customers" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
      <ArrowLeft className="w-4 h-4" /> All {cfg.customers.toLowerCase()}
    </Link>
  );
}
