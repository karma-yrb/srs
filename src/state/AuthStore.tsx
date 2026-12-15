import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import {
  getSupabaseClient,
  getSupabaseConfigError,
  isSupabaseConfigured,
} from '@/lib/supabase';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'disabled';

type AuthContextValue = {
  configured: boolean;
  status: AuthStatus;
  user: User | null;
  error: string | null;
  sendOtpCode: (email: string) => Promise<boolean>;
  verifyOtpCode: (email: string, code: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [status, setStatus] = useState<AuthStatus>(() =>
    configured ? 'loading' : 'disabled',
  );
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(() =>
    configured ? null : getSupabaseConfigError(),
  );

  useEffect(() => {
    if (!configured) {
      return;
    }

    let active = true;
    const supabase = getSupabaseClient();

    supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) {
          return;
        }
        if (sessionError) {
          setError(sessionError.message);
          setStatus('unauthenticated');
          setUser(null);
          return;
        }
        const nextUser = data.session?.user ?? null;
        setUser(nextUser);
        setStatus(nextUser ? 'authenticated' : 'unauthenticated');
      })
      .catch((sessionError: unknown) => {
        if (!active) {
          return;
        }
        setError(
          sessionError instanceof Error
            ? sessionError.message
            : 'Session indisponible.',
        );
        setStatus('unauthenticated');
        setUser(null);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) {
        return;
      }
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      setStatus(nextUser ? 'authenticated' : 'unauthenticated');
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured]);

  const sendOtpCode = useCallback(async (email: string) => {
    if (!isSupabaseConfigured()) {
      setError(getSupabaseConfigError());
      return false;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Email requis.');
      return false;
    }

    const supabase = getSupabaseClient();
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/srs/` : undefined;
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });

    if (otpError) {
      setError(otpError.message);
      return false;
    }
    setError(null);
    return true;
  }, []);

  const verifyOtpCode = useCallback(async (email: string, code: string) => {
    if (!isSupabaseConfigured()) {
      setError(getSupabaseConfigError());
      return false;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = code.replace(/\s+/g, '');
    if (!normalizedEmail) {
      setError('Email requis.');
      return false;
    }
    if (!/^\d{6,10}$/.test(normalizedCode)) {
      setError('Le code doit contenir entre 6 et 10 chiffres.');
      return false;
    }

    const supabase = getSupabaseClient();
    const emailAttempt = await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token: normalizedCode,
      type: 'email',
    });

    if (emailAttempt.error) {
      const magicLinkAttempt = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: normalizedCode,
        type: 'magiclink',
      });
      if (magicLinkAttempt.error) {
        setError(magicLinkAttempt.error.message);
        return false;
      }
    }

    setError(null);
    return true;
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setError(getSupabaseConfigError());
      return;
    }
    const supabase = getSupabaseClient();
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    setError(null);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const clearError = useCallback(() => {
    setError(configured ? null : getSupabaseConfigError());
  }, [configured]);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured,
      status,
      user,
      error,
      sendOtpCode,
      verifyOtpCode,
      signOut,
      clearError,
    }),
    [
      clearError,
      configured,
      error,
      sendOtpCode,
      signOut,
      status,
      user,
      verifyOtpCode,
    ],
  );

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé dans AuthProvider');
  }
  return ctx;
}
