'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home, Users, CalendarClock, Receipt, BarChart3, Settings, LogOut, Bell, BellRing,
  Link2, IndianRupee, CheckCircle2, Sparkles, Wallet, BadgeCheck, Clock,
} from 'lucide-react';
import { StoreProvider, useStore } from '@/lib/store';
import { GlobalSheets } from '@/components/sheets';
import { cn, formatCurrency } from '@/lib/utils';
import { AuthGate, useSession } from '@/components/auth-gate';
import { useKyc } from '@/components/business-kyc';
import { logout } from '@/lib/auth';
import { BrandMark } from '@/components/brand';

const EXTRA_NAV = [
  { label: 'Follow-ups', href: '/dashboard/overdue', icon: BellRing, hasBadge: true },
  { label: 'Customers', href: '/dashboard/customers', icon: Users },
  { label: 'Account & Settings', href: '/dashboard/settings', icon: Settings },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate area="business">
      <StoreProvider>
        <Shell>{children}</Shell>
      </StoreProvider>
    </AuthGate>
  );
}

/** Tells people plainly that the numbers on screen are sample data. */
function SampleDataBanner({ demo }: { demo: boolean }) {
  return (
    <div className="print:hidden bg-amber-50 border-b border-amber-200 text-amber-900 text-xs sm:text-sm px-4 sm:px-8 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Sparkles className="w-4 h-4 text-amber-600 flex-shrink-0" />
      {demo ? (
        <>
          <span><strong>Demo mode:</strong> everything here is sample data stored only in this browser.</span>
          <Link href="/register" className="font-bold underline">Create your free account →</Link>
        </>
      ) : (
        <span>
          <strong>Preview:</strong> your account is ready. Collection screens show sample data until PayU AutoPay goes live for your business.
        </span>
      )}
    </div>
  );
}

/** Until sign-up is finished (or while under review), says what is limited and where to finish. */
function VerificationBanner() {
  const { kyc } = useKyc(true);
  if (!kyc || kyc.status === 'APPROVED') return null;
  const unfinished = kyc.status === 'PENDING' || kyc.status === 'DOCUMENTS_REQUIRED';
  const text = unfinished
    ? 'Finish business verification (PAN and bank account) to start AutoPay.'
    : kyc.status === 'UNDER_REVIEW'
      ? `Your business is under review. Until approved, each AutoPay is limited to ₹${kyc.limits?.perMandate ?? 10} (₹${kyc.limits?.total ?? 100} in total) and payouts wait for approval.`
      : 'Your business is not approved for collections. Please contact CollectFlow support.';
  return (
    <div className="print:hidden bg-sky-50 border-b border-sky-200 text-sky-900 text-xs sm:text-sm px-4 sm:px-8 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{text}</span>
      {unfinished && (
        <Link href={kyc.bank?.verified ? '/dashboard/settings' : '/register'} className="font-bold underline">
          Finish now →
        </Link>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { openSheet, toast, showToast, settings, openDues, statusOf, alerts, walletBalance } = useStore();
  const { user, demo } = useSession();
  const { kyc } = useKyc(!demo);
  const [bellOpen, setBellOpen] = useState(false);
  const [seenAt, setSeenAt] = useState('');

  useEffect(() => {
    setSeenAt(localStorage.getItem('collectflow_alerts_seen') ?? '');
  }, []);
  const unread = alerts.filter((a) => a.at > seenAt && a.tone !== 'emerald').length;
  const openBell = () => {
    setBellOpen(!bellOpen);
    const t = new Date().toISOString();
    localStorage.setItem('collectflow_alerts_seen', t);
    setSeenAt(t);
  };

  const followUps = openDues().filter((d) => statusOf(d) === 'OVERDUE' || statusOf(d) === 'BOUNCED').length;
  const PRIMARY_NAV = [
    { label: 'Home', href: '/dashboard', icon: Home },
    { label: 'Collections', href: '/dashboard/payments', icon: Receipt },
    { label: 'Mandates', href: '/dashboard/plans', icon: CalendarClock },
    { label: 'Reports', href: '/dashboard/reports', icon: BarChart3 },
  ];

  useEffect(() => {
    setBellOpen(false);
  }, [pathname]);

  const signOut = async () => {
    await logout();
    router.push('/login');
  };

  const isActive = (href: string) => (href === '/dashboard' ? pathname === href : pathname.startsWith(href));
  const businessName = (!demo && user?.business?.name) || settings.businessName || 'My Business';
  const displayName = demo ? 'Demo Owner' : user?.name || 'Owner';
  const kycApproved = demo ? true : kyc?.status === 'APPROVED';
  const initials = displayName.split(' ').map((p: string) => p[0]).slice(0, 2).join('').toUpperCase() || 'CF';

  return (
    <div className="min-h-screen app-bg flex">
      {/* ─── Desktop sidebar ─── */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200/80 text-slate-700 sticky top-0 h-screen print:!hidden">
        <div className="h-16 flex items-center px-5 gap-3 border-b border-slate-100">
          <BrandMark className="w-9 h-9 flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-base font-extrabold leading-tight tracking-tight whitespace-nowrap text-slate-900">
              Collect<span className="text-[#6C3CE9]">Flow</span>
            </div>
            <div className="flex items-center gap-1 text-xs text-slate-500 truncate">
              <span className="truncate">{businessName}</span>
              {kycApproved && <BadgeCheck className="w-3.5 h-3.5 text-[#0F9D58] flex-shrink-0" />}
            </div>
          </div>
        </div>

        <div className="p-4 space-y-2">
          <button
            onClick={() => openSheet({ type: 'mandate' })}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#6C3CE9] hover:bg-[#5b21b6] text-white text-sm font-bold shadow-md shadow-brand-600/20 transition-colors"
          >
            <Link2 className="w-4 h-4" /> Create mandate
          </button>
          <button
            onClick={() => openSheet({ type: 'collect' })}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
          >
            <IndianRupee className="w-3.5 h-3.5" /> Record payment
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Main</div>
          {PRIMARY_NAV.map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                'relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors',
                isActive(href) ? 'bg-brand-50 text-[#6C3CE9]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
              )}
            >
              {isActive(href) && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#6C3CE9]" />}
              <Icon className={cn('w-5 h-5 flex-shrink-0', isActive(href) ? 'text-[#6C3CE9]' : 'text-slate-400')} />
              {label}
            </Link>
          ))}

          <div className="px-3 pt-4 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Operations</div>
          {EXTRA_NAV.map(({ label, href, icon: Icon, hasBadge }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                'relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors',
                isActive(href) ? 'bg-brand-50 text-[#6C3CE9]' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
              )}
            >
              {isActive(href) && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#6C3CE9]" />}
              <Icon className={cn('w-5 h-5 flex-shrink-0', isActive(href) ? 'text-[#6C3CE9]' : 'text-slate-400')} />
              {label}
              {hasBadge && followUps > 0 && (
                <span className="ml-auto text-[11px] font-bold text-[#DC2626] bg-[#FEE2E2] rounded-full px-2 py-0.5 tabular-nums">{followUps}</span>
              )}
            </Link>
          ))}
        </nav>

        <div className="m-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
          <Link href="/dashboard/settings" className="w-9 h-9 rounded-full bg-[#6C3CE9] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
            {initials}
          </Link>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 truncate">{displayName}</div>
            <div className="text-xs text-slate-500">{demo ? 'Sample data' : `+91 ${user?.phone ?? ''}`}</div>
          </div>
          <button onClick={signOut} title="Sign out" className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* ─── Main ─── */}
      <div className="flex-1 flex flex-col min-w-0">
        {demo && <SampleDataBanner demo={demo} />}
        {!demo && user?.role === 'BUSINESS_OWNER' && <VerificationBanner />}
        {/* PRD Top Header: Left Profile Avatar, Center-Left Business Name + KYC badge, Right Wallet Pill + Notifications Bell */}
        <header className="h-14 lg:h-16 bg-white/95 backdrop-blur-xl border-b border-slate-200/80 px-3.5 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-30 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/dashboard/settings"
              aria-label="Account & Settings"
              className="w-9 h-9 rounded-full bg-[#6C3CE9] text-white text-xs font-bold flex items-center justify-center flex-shrink-0 shadow-sm ring-2 ring-brand-100 hover:opacity-90"
            >
              {initials}
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm sm:text-base font-bold text-slate-900 truncate max-w-[44vw] sm:max-w-xs">{businessName}</span>
                {kycApproved ? (
                  <span title="KYC Approved" className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#E6F9F0] text-[#0F9D58] text-[10px] font-bold flex-shrink-0">
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">KYC Verified</span>
                  </span>
                ) : (
                  <Link href="/dashboard/settings" className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#D97706] text-[10px] font-bold flex-shrink-0">
                    <Clock className="w-3 h-3" />
                    <span className="hidden sm:inline">KYC Pending</span>
                  </Link>
                )}
              </div>
              <p className="hidden sm:block text-[11px] text-slate-400">
                {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => openSheet({ type: 'wallet' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-brand-50 hover:bg-brand-100 border border-brand-200 text-[#6C3CE9] text-xs sm:text-sm font-bold tabular-nums transition-colors"
              title="Open Wallet"
            >
              <Wallet className="w-4 h-4" />
              <span>{formatCurrency(walletBalance ?? 0)}</span>
            </button>

            <button onClick={openBell} aria-label="Notifications" className="relative p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700">
              <Bell className="w-5 h-5" />
              {unread > 0 && (
                <span className="absolute -top-1.5 -right-1.5 text-[10px] font-bold text-white bg-[#DC2626] rounded-full px-1.5 min-w-[1.1rem] text-center">{unread}</span>
              )}
            </button>
            {bellOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
                <div className="absolute right-0 top-full mt-2 w-[min(22rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-2 z-50">
                  <div className="px-3 py-2 text-sm font-bold text-slate-900">Notifications (last 3 days)</div>
                  {alerts.length === 0 && <p className="px-3 pb-3 text-sm text-slate-500">No notifications.</p>}
                  {alerts.slice(0, 25).map((a) => (
                    <Link key={a.id} href={`/dashboard/customers/${a.customerId}`} className="flex gap-2.5 p-3 rounded-xl hover:bg-slate-50">
                      <span className={cn('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', { rose: 'bg-[#DC2626]', amber: 'bg-[#D97706]', emerald: 'bg-[#0F9D58]', slate: 'bg-slate-400' }[a.tone])} />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900">{a.title}</span>
                        <span className="block text-xs text-slate-500">{a.text}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">
                          {new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </header>

        <main key={pathname} className="fade-up flex-1 p-4 sm:p-6 lg:p-8 pb-28 lg:pb-8 max-w-5xl mx-auto w-full">{children}</main>
      </div>

      {/* ─── Mobile 5-Slot Bottom Navigation Bar (PRD 3.2) ─── */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)] print:hidden">
        <div className="grid grid-cols-5 items-end h-16">
          <TabLink {...PRIMARY_NAV[0]} active={isActive(PRIMARY_NAV[0].href)} />
          <TabLink {...PRIMARY_NAV[1]} active={isActive(PRIMARY_NAV[1].href)} />
          <div className="flex justify-center">
            <button
              onClick={() => openSheet({ type: 'mandate' })}
              aria-label="Create Mandate Link"
              className="-mt-6 w-14 h-14 rounded-full bg-[#6C3CE9] hover:bg-[#5b21b6] text-white shadow-lg shadow-brand-600/40 flex items-center justify-center ring-4 ring-white transition-transform active:scale-95"
            >
              <Link2 className="w-6 h-6" />
            </button>
          </div>
          <TabLink {...PRIMARY_NAV[2]} active={isActive(PRIMARY_NAV[2].href)} />
          <TabLink {...PRIMARY_NAV[3]} active={isActive(PRIMARY_NAV[3].href)} />
        </div>
      </nav>

      <GlobalSheets />

      {/* Toast */}
      {toast && (
        <div className="fixed z-[60] bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-md">
          <button
            onClick={() => showToast('')}
            className="w-full flex items-center gap-2.5 px-4 py-3.5 rounded-2xl bg-slate-900 text-white text-sm font-medium shadow-xl text-left"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
            {toast}
          </button>
        </div>
      )}
    </div>
  );
}

function TabLink({ label, href, icon: Icon, active, badge }: { label: string; href: string; icon: any; active: boolean; badge?: number }) {
  return (
    <Link href={href} className={cn('relative flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold', active ? 'text-[#6C3CE9]' : 'text-slate-500')}>
      {!!badge && <span className="absolute top-1.5 left-1/2 ml-2 text-[10px] font-bold text-white bg-[#DC2626] rounded-full px-1.5">{badge}</span>}
      <Icon className="w-5 h-5" />
      <span>{label}</span>
    </Link>
  );
}
