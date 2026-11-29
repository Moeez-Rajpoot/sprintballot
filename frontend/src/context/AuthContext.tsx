'use client';
// Keeps track of who is logged in. The login token is saved in localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getApi } from '@/lib/api';
import { clearToken, getToken, setToken } from '@/lib/api/tokenStore';
import { ApiError } from '@/lib/errors';
import type { AuthResult, Role, User } from '@/lib/types';

interface AuthValue {
  user: User | null; // null when nobody is logged in
  loading: boolean; // true while we find out if somebody is logged in
  loggedOut: boolean; // true right after the person pressed "Log out"
  login(email: string, password: string): Promise<void>;
  signup(name: string, email: string, password: string): Promise<void>; // emails a code; does not log in yet
  verifyEmail(email: string, code: string): Promise<void>; // the right code activates the account and logs in
  resendCode(email: string): Promise<void>;
  acceptInvite(token: string, password: string): Promise<void>;
  logout(): void;
  refresh(): Promise<void>;
  roleIn(projectId: string): Role | null; // my role in a project, or null if I am not a member
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggedOut, setLoggedOut] = useState(false);

  // Asks the back end who is logged in and saves the answer.
  const refresh = useCallback(async () => {
    // No token: nobody is logged in.
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const me = await getApi().me();
      setUser(me);
    } catch (err) {
      // A bad or expired token means "logged out". Other errors (for example the server is down) keep the token.
      const tokenIsRejected = err instanceof ApiError && (err.status === 401 || err.status === 404);
      if (tokenIsRejected) {
        clearToken();
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Find out who is logged in when the app starts.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // After a login, sign up or accepted invitation: save the token and load the user.
  const finishLogin = useCallback(
    async (result: AuthResult) => {
      setToken(result.token);
      setLoggedOut(false);
      await refresh();
    },
    [refresh],
  );

  const value = useMemo<AuthValue>(() => {
    return {
      user: user,
      loading: loading,
      loggedOut: loggedOut,

      async login(email: string, password: string) {
        const result = await getApi().login({ email, password });
        await finishLogin(result);
      },

      async signup(name: string, email: string, password: string) {
        // No token yet: the account is only active after the emailed code is entered.
        await getApi().signup({ name, email, password });
      },

      async verifyEmail(email: string, code: string) {
        const result = await getApi().verifyEmail({ email, code });
        await finishLogin(result);
      },

      async resendCode(email: string) {
        await getApi().resendCode({ email });
      },

      async acceptInvite(token: string, password: string) {
        const result = await getApi().acceptInvitation(token, password);
        await finishLogin(result);
      },

      logout() {
        clearToken();
        setUser(null);
        setLoggedOut(true);
      },

      refresh: refresh,

      roleIn(projectId: string): Role | null {
        if (!user) {
          return null;
        }
        const project = user.projects.find((candidate) => candidate.id === projectId);
        if (!project) {
          return null;
        }
        return project.role;
      },
    };
  }, [user, loading, loggedOut, finishLogin, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
