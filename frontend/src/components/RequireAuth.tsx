'use client';
// Shows its children only to logged-in users. Everyone else is sent to the login page.
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Loading } from './ui';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, loggedOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // Still checking, or somebody is logged in: nothing to do.
    if (loading || user) {
      return;
    }

    // After the person pressed "Log out" we do not remember the page for the next person.
    if (loggedOut) {
      router.replace('/login');
      return;
    }

    // Otherwise remember the page, so the login page can bring the person back to it.
    const currentPage = pathname || '/dashboard';
    router.replace(`/login?next=${encodeURIComponent(currentPage)}`);
  }, [loading, user, loggedOut, router, pathname]);

  if (loading || !user) {
    return <Loading text="Checking your login..." />;
  }
  return <>{children}</>;
}
