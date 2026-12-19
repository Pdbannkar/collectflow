'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PayStatus, DueStatus, Scorecard } from '@/lib/store';
import { GRADE_STYLE } from '@/lib/engine';

/** Modal that slides up as a bottom sheet on phones and centers on desktop. */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="sticky top-0 bg-white px-5 pt-5 pb-3 flex items-start justify-between border-b border-slate-100 z-10">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 -m-1 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-slate-700 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:ring-2 focus:ring-brand-100 focus:outline-none bg-white';

export function Pills<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: NoInfer<T>; label: string }[];
  value: T;
  onChange: (v: NoInfer<T>) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'px-4 py-2 rounded-full text-sm font-semibold border transition-colors',
            value === o.value
              ? 'bg-brand-600 border-brand-600 text-white'
              : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PrimaryButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        'w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl text-base font-bold text-white bg-gradient-to-r from-brand-700 to-brand-600 hover:from-brand-800 hover:to-brand-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-brand-600/20 transition-colors',
        className,
      )}
    />
  );
}

const STATUS: Record<PayStatus, { label: string; cls: string }> = {
  SUCCESS: { label: 'Paid', cls: 'bg-[#E6F9F0] text-[#0F9D58] ring-[#0F9D58]/20' },
  PENDING: { label: 'Waiting', cls: 'bg-[#FEF3C7] text-[#D97706] ring-[#D97706]/20' },
  FAILED: { label: 'Failed', cls: 'bg-[#FEE2E2] text-[#DC2626] ring-[#DC2626]/20' },
};

export function StatusBadge({ status }: { status: PayStatus }) {
  const s = STATUS[status];
  return <span className={cn('inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1', s.cls)}>{s.label}</span>;
}

const DUE_STATUS: Record<DueStatus, { label: string; cls: string }> = {
  PAID: { label: 'Paid', cls: 'bg-[#E6F9F0] text-[#0F9D58] ring-[#0F9D58]/20' },
  UPCOMING: { label: 'Upcoming', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  DUE: { label: 'Due', cls: 'bg-[#FEF3C7] text-[#D97706] ring-[#D97706]/20' },
  BOUNCED: { label: 'Bounced · retrying', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
  OVERDUE: { label: 'Overdue', cls: 'bg-[#FEE2E2] text-[#DC2626] ring-[#DC2626]/20' },
};

export function DueBadge({ status, label }: { status: DueStatus; label?: string }) {
  const s = DUE_STATUS[status];
  return <span className={cn('inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1 whitespace-nowrap', s.cls)}>{label ?? s.label}</span>;
}

const RING_COLOR: Record<Scorecard['grade'], string> = {
  A: '#10b981',
  B: '#0ea5e9',
  C: '#f59e0b',
  D: '#f43f5e',
  NEW: '#94a3b8',
};

export function ScoreBadge({ card, size = 'sm' }: { card: Scorecard; size?: 'sm' | 'lg' }) {
  if (size === 'lg') {
    const r = 40;
    const len = 2 * Math.PI * r;
    const pct = (card.score ?? 0) / 100;
    return (
      <div className="relative w-24 h-24 flex-shrink-0" role="img" aria-label={card.score === null ? 'No score yet' : `Score ${card.score} out of 100, grade ${card.grade}`}>
        <svg viewBox="0 0 100 100" className="w-24 h-24 -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#eef2f7" strokeWidth="9" />
          <circle
            cx="50" cy="50" r={r} fill="none" stroke={RING_COLOR[card.grade]} strokeWidth="9" strokeLinecap="round"
            strokeDasharray={`${len * pct} ${len}`} style={{ transition: 'stroke-dasharray 0.6s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-extrabold leading-none" style={{ color: RING_COLOR[card.grade] }}>{card.grade === 'NEW' ? '–' : card.grade}</span>
          <span className="text-[11px] font-bold text-slate-500 mt-1">{card.score === null ? 'New' : `${card.score}/100`}</span>
        </div>
      </div>
    );
  }
  return (
    <span
      title={card.score === null ? 'Not enough payment history yet' : `Payment score ${card.score}/100 · ${card.label}`}
      className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ring-1 whitespace-nowrap', GRADE_STYLE[card.grade])}
    >
      {card.grade === 'NEW' ? 'New' : `${card.grade} · ${card.score}`}
    </span>
  );
}

const AVATAR_TONES = [
  'from-sky-400 to-blue-600',
  'from-violet-400 to-indigo-600',
  'from-emerald-400 to-teal-600',
  'from-amber-400 to-orange-500',
  'from-pink-400 to-rose-500',
  'from-cyan-400 to-sky-600',
  'from-fuchsia-400 to-purple-600',
];

export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return (
    <div className={cn('w-10 h-10 rounded-full bg-gradient-to-br text-white flex items-center justify-center text-sm font-bold flex-shrink-0 shadow-sm ring-2 ring-white', AVATAR_TONES[h % AVATAR_TONES.length])}>
      {initials}
    </div>
  );
}

const CHIP_TONES = {
  brand: 'bg-brand-50 text-brand-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  rose: 'bg-rose-50 text-rose-600',
  amber: 'bg-amber-50 text-amber-600',
  orange: 'bg-orange-50 text-orange-600',
  violet: 'bg-violet-50 text-violet-600',
  slate: 'bg-slate-100 text-slate-600',
};
export type Tone = keyof typeof CHIP_TONES;

/** Small rounded square holding an icon, tinted by tone. */
export function IconChip({ tone = 'brand', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center justify-center w-9 h-9 rounded-xl flex-shrink-0', CHIP_TONES[tone], className)}>{children}</span>;
}

/** Number tile: icon, label, big value, coloured note. */
export function StatCard({ icon, tone, label, value, note }: { icon: React.ReactNode; tone: Tone; label: string; value: string; note?: string }) {
  return (
    <Card className="p-4 sm:p-5 h-full transition-shadow hover:shadow-md">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <IconChip tone={tone}>{icon}</IconChip>
      </div>
      <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2 tracking-tight tabular-nums">{value}</div>
      {note && <div className={cn('text-xs font-semibold mt-1', CHIP_TONES[tone].split(' ')[1])}>{note}</div>}
    </Card>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <h2 className="text-2xl sm:text-[28px] font-extrabold text-slate-900 tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex-shrink-0 whitespace-nowrap">{action}</div>}
    </div>
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={cn('bg-white rounded-2xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.10)]', className)}
    />
  );
}

export function EmptyState({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="text-center py-12 px-6">
      <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">{icon}</div>
      <h4 className="text-base font-bold text-slate-900">{title}</h4>
      <p className="text-sm text-slate-500 mt-1 max-w-xs mx-auto">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
