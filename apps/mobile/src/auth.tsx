import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { flushOutbox, supabase } from './client';

const Ctx = createContext<{ session: Session | null; loading: boolean }>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ session: Session | null; loading: boolean }>({ session: null, loading: true });
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setState({ session: data.session, loading: false }));
    const { data } = sb.auth.onAuthStateChange((_e, session) => setState({ session, loading: false }));
    // Token-förnyelse och offline-kö när appen kommer i förgrunden.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        sb.auth.startAutoRefresh();
        void flushOutbox();
      } else sb.auth.stopAutoRefresh();
    });
    void flushOutbox();
    return () => {
      data.subscription.unsubscribe();
      sub.remove();
    };
  }, []);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
