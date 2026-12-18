'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home, Users, CalendarClock, Receipt, BarChart3, Settings, LogOut, Bell, BellRing,
  Plus, IndianRupee, UserPlus, CalendarPlus, CheckCircle2, MoreHorizontal, X, Sparkles,
} from 'lucide-react';
import { StoreProvider, useStore } from '@/lib/store';
import { GlobalSheets } from '@/components/sheets';
import { cn } from '@/lib/utils';
import { AuthGate, useSession } from '@/components/auth-gate';
import { useKyc } from '@/components/business-kyc';
import { logout } from '@/lib/auth';
import { BrandIcon, BrandMark } from '@/components/brand';

const EXTRA_NAV = [
  { label: 'Reports', href: '/dashboard/reports', icon: BarChart3 },
  { label: 'Settings', href: '/dashboard/settings', icon: Settings },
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
  const { openSheet, toast, showToast, cfg, settings, openDues, statusOf, alerts } = useStore();
  const { user, demo } = useSession();
  const [moreOpen, setMoreOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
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
  const MAIN_NAV = [
    { label: 'Home', href: '/dashboard', icon: Home },
    { label: 'Follow-ups', href: '/dashboard/overdue', icon: BellRing, badge: followUps },
    { label: cfg.customers, href: '/dashboard/customers', icon: Users },
    { label: 'Plans', href: '/dashboard/plans', icon: CalendarClock },
    { label: 'Payments', href: '/dashboard/payments', icon: Receipt },
  ];

  useEffect(() => {
    setMoreOpen(false);
    setNewMenuOpen(false);
    setBellOpen(false);
  }, [pathname]);

  const signOut = async () => {
    await logout();
    router.push('/login');
  };

  const isActive = (href: string) => (href === '/dashboard' ? pathname === href : pathname.startsWith(href));
  const businessName = (!demo && user?.business?.name) || settings.businessName || 'My Business';
  const displayName = demo ? 'Demo user' : user?.name || 'Owner';

  const quickActions = [
    { label: 'Record payment', desc: 'Cash, UPI, bank transfer or cheque', icon: IndianRupee, onClick: () => openSheet({ type: 'collect' }) },
    { label: `Add ${cfg.customer.toLowerCase()}`, desc: 'Just a name and mobile number', icon: UserPlus, onClick: () => openSheet({ type: 'customer' }) },
    { label: 'New payment plan', desc: `${cfg.presets.slice(0, 3).join(', ')}…`, icon: CalendarPlus, onClick: () => openSheet({ type: 'plan' }) },
  ];

  return (
    <div className="min-h-screen app-bg flex">
      {/* ─── Desktop sidebar ─── */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-gradient-to-b from-[#0f1e3d] via-[#10223f] to-[#0c1931] text-slate-300 sticky top-0 h-screen print:!hidden">
        <div className="h-20 flex items-center px-5 gap-3">
          <BrandMark className="w-10 h-10 flex-shrink-0" />
          <div className="min-w-0">
            <div className="text-base font-extrabold leading-tight tracking-tight whitespace-nowrap">
              <span className="text-white">Collect</span>
              <span className="bg-gradient-to-r from-[#0E9FB5] to-[#19C9B0] bg-clip-text text-transparent">Flow</span>
            </div>
            <div className="text-xs text-slate-400 truncate">{businessName}</div>
          </div>
        </div>

        <div className="px-4 pb-5">
          <button
            onClick={() => openSheet({ type: 'collect' })}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-brand-600 to-brand-500 hover:from-brand-500 hover:to-brand-400 text-white text-sm font-bold shadow-lg shadow-brand-900/40 transition-colors"
          >
            <IndianRupee className="w-4 h-4" /> Record payment
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">Collect</div>
          {[...MAIN_NAV, ...EXTRA_NAV].map(({ label, href, icon: Icon, ...rest }, i) => (
            <React.Fragment key={href}>
              {i === MAIN_NAV.length && <div className="px-3 pt-5 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">Manage</div>}
              <Link
                href={href}
                className={cn(
                  'relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors',
                  isActive(href) ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white',
                )}
              >
                {isActive(href) && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-brand-400" />}
                <Icon className={cn('w-5 h-5 flex-shrink-0', isActive(href) && 'text-sky-300')} />
                {label}
                {'badge' in rest && !!rest.badge && (
                  <span className="ml-auto text-[11px] font-bold text-white bg-rose-500 rounded-full px-1.5 min-w-[1.25rem] text-center shadow shadow-rose-900/40">{rest.badge as number}</span>
                )}
              </Link>
            </React.Fragment>
          ))}
        </nav>

        <div className="m-3 p-3 rounded-2xl bg-white/5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-white text-xs font-bold flex items-center justify-center">
            {displayName.split(' ').map((p: string) => p[0]).slice(0, 2).join('')}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-white truncate">{displayName}</div>
            <div className="text-xs text-slate-400">{demo ? 'Sample data' : `+91 ${user?.phone ?? ''}`}</div>
          </div>
          <button onClick={signOut} title="Sign out" className="p-2 rounded-lg text-slate-400 hover:bg-white/10 hover:text-rose-300">
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </aside>

      {/* ─── Main ─── */}
      <div className="flex-1 flex flex-col min-w-0">
        {demo && <SampleDataBanner demo={demo} />}
        {!demo && user?.role === 'BUSINESS_OWNER' && <VerificationBanner />}
        <header className="h-14 lg:h-16 bg-white/70 backdrop-blur-xl border-b border-slate-200/70 px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30 print:hidden">
          <div className="flex items-center gap-2 lg:hidden">
            <BrandIcon className="w-8 h-8" />
            <span className="text-sm font-bold text-slate-900 truncate max-w-[50vw]">{businessName}</span>
          </div>
          <div className="hidden lg:block text-sm text-slate-500">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>

          <div className="relative flex items-center gap-2">
            <button onClick={openBell} aria-label="Alerts" className="relative p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700">
              <Bell className="w-5 h-5" />
              {unread > 0 && (
                <span className="absolute -top-1.5 -right-1.5 text-[10px] font-bold text-white bg-rose-500 rounded-full px-1.5 min-w-[1.1rem] text-center">{unread}</span>
              )}
            </button>
            {bellOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setBellOpen(false)} />
                <div className="absolute right-0 top-full mt-2 w-[min(22rem,calc(100vw-2rem))] max-h-[70vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl p-2 z-50">
                  <div className="px-3 py-2 text-sm font-bold text-slate-900">Alerts (last 3 days)</div>
                  {alerts.length === 0 && <p className="px-3 pb-3 text-sm text-slate-500">No alerts.</p>}
                  {alerts.slice(0, 25).map((a) => (
                    <Link key={a.id} href={`/dashboard/customers/${a.customerId}`} className="flex gap-2.5 p-3 rounded-xl hover:bg-slate-50">
                      <span className={cn('w-2 h-2 rounded-full mt-1.5 flex-shrink-0', { rose: 'bg-rose-500', amber: 'bg-amber-500', emerald: 'bg-emerald-500', slate: 'bg-slate-400' }[a.tone])} />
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
            <button
              onClick={() => setNewMenuOpen(!newMenuOpen)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800"
            >
              <Plus className="w-4 h-4" /> New
            </button>
            {newMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setNewMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl p-2 z-50">
                  {quickActions.map(({ label, desc, icon: Icon, onClick }) => (
                    <button
                      key={label}
                      onClick={() => {
                        setNewMenuOpen(false);
                        onClick();
                      }}
                      className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-slate-50 text-left"
                    >
                      <span className="w-9 h-9 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-slate-900">{label}</span>
                        <span className="block text-xs text-slate-500">{desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </header>

        <main key={pathname} className="fade-up flex-1 p-4 sm:p-8 pb-28 lg:pb-8 max-w-6xl mx-auto w-full">{children}</main>
      </div>

      {/* ─── Mobile bottom tab bar ─── */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 pb-[env(safe-area-inset-bottom)] print:hidden">
        <div className="grid grid-cols-5 items-end h-16">
          {[MAIN_NAV[0], MAIN_NAV[2]].map((item) => (
            <TabLink key={item.href} {...item} active={isActive(item.href)} />
          ))}
          <div className="flex justify-center">
            <button
              onClick={() => openSheet({ type: 'collect' })}
              aria-label="Collect payment"
              className="-mt-6 w-14 h-14 rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/40 flex items-center justify-center ring-4 ring-white"
            >
              <IndianRupee className="w-6 h-6" />
            </button>
          </div>
          <TabLink {...MAIN_NAV[1]} label="Follow-ups" active={isActive(MAIN_NAV[1].href)} />

          <button onClick={() => setMoreOpen(true)} className={cn('flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold', moreOpen ? 'text-brand-700' : 'text-slate-500')}>
            <MoreHorizontal className="w-6 h-6" /> More
          </button>
        </div>
      </nav>

      {/* Mobile "More" drawer */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/40" onClick={() => setMoreOpen(false)}>
          <div className="absolute bottom-0 inset-x-0 bg-white rounded-t-3xl p-4 pb-8 space-y-1" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-2 pb-2">
              <span className="text-base font-bold text-slate-900">More</span>
              <button onClick={() => setMoreOpen(false)} className="p-2 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            {[MAIN_NAV[3], MAIN_NAV[4], ...EXTRA_NAV].map(({ label, href, icon: Icon }) => (
              <Link key={href} href={href} className="flex items-center gap-3 px-3 py-3 rounded-xl text-base font-semibold text-slate-700 hover:bg-slate-50">
                <Icon className="w-5 h-5 text-slate-500" /> {label}
              </Link>
            ))}
            <button onClick={signOut} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-base font-semibold text-rose-600 hover:bg-rose-50">
              <LogOut className="w-5 h-5" /> Sign out
            </button>
          </div>
        </div>
      )}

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
    <Link href={href} className={cn('relative flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold', active ? 'text-brand-700' : 'text-slate-500')}>
      {!!badge && <span className="absolute top-1.5 left-1/2 ml-2 text-[10px] font-bold text-white bg-rose-500 rounded-full px-1.5">{badge}</span>}
      <Icon className="w-6 h-6" />
      {label}
    </Link>
  );
}
