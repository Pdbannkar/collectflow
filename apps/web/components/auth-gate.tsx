'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { currentUser, isDemo, SessionUser } from '@/lib/auth';

interface Session {
  user: SessionUser | null;
  /** Sample-data demo, no account */
  demo: boolean;
}

const SessionContext = createContext<Session>({ user: null, demo: false });
export const useSession = () => useContext(SessionContext);

/**
 * Shows children only after the server confirms the session.
 *  - "admin":    SUPER_ADMIN / ADMIN only. Demo mode never gets in.
 *  - "business": business accounts, or the sample-data demo.
 *  - "portal":   any signed-in user, or the demo.
 */
export function AuthGate({ area, children }: { area: 'admin' | 'business' | 'portal'; children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (area !== 'admin' && isDemo()) {
        if (!cancelled) setSession({ user: null, demo: true });
        return;
      }
      const user = await currentUser();
      if (cancelled) return;
      if (!user) return router.replace('/login');
      const isAdmin = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';
      if (area === 'admin' && !isAdmin) return router.replace('/dashboard');
      if (area === 'business') {
        if (user.role === 'CUSTOMER') return router.replace('/portal');
        if (!isAdmin && !user.businessId) return router.replace('/register');
      }
      setSession({ user, demo: false });
    })();
    return () => {
      cancelled = true;
    };
  }, [area, router]);

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm gap-2" role="status">
        <RefreshCw className="w-4 h-4 animate-spin" /> Checking your sign-in…
      </div>
    );
  }
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
