'use client';
// The frame around every page: the top bar (logo, links, log out, dark mode), the wallet bar and the dev tools.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useConfig } from '@/context/ConfigContext';
import { DevTools } from './DevTools';
import { WalletBar } from './WalletBar';
import { Alert } from './ui';

function BallotIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" opacity="0.9" />
      <path d="M7 12.5l3 3 7-7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="5" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

// Theme toggle persisted under "sb-theme" in localStorage.
function DarkModeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  function switchTheme() {
    const nowDark = !isDark;
    setIsDark(nowDark);

    if (nowDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    try {
      localStorage.setItem('sb-theme', nowDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors when blocked.
    }
  }

  // Reserve toggle space before client mount to avoid layout shift.
  if (!isMounted) {
    return <div style={{ width: 36, height: 36 }} />;
  }

  let label = 'Switch to dark mode';
  if (isDark) {
    label = 'Switch to light mode';
  }

  return (
    <button type="button" className="theme-toggle" onClick={switchTheme} title={label} aria-label={label}>
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { error } = useConfig();
  const router = useRouter();

  // The logo leads to the dashboard when logged in, otherwise to the login page.
  let logoLink = '/login';
  if (user) {
    logoLink = '/dashboard';
  }

  function handleLogout() {
    logout();
    router.push('/login');
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="inner">
          <Link className="brand" href={logoLink}>
            <BallotIcon />
            SprintBallot
          </Link>

          <nav aria-label="Main">
            {user ? (
              <>
                <Link href="/dashboard" data-testid="nav-dashboard">
                  Projects
                </Link>
                <span className="who" data-testid="user-name">
                  {user.name}
                </span>
                <button type="button" className="btn secondary small" data-testid="logout" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link href="/login">Log in</Link>
                <Link href="/signup">Sign up</Link>
              </>
            )}
          </nav>

          <DarkModeToggle />
        </div>
      </header>

      {/* The wallet bar and the dev tools are only for logged-in users. */}
      {user && <WalletBar />}
      {user && <DevTools />}

      <main id="main">
        {error && (
          <Alert kind="error" testId="config-error">
            Could not load the server settings. {error}
          </Alert>
        )}
        {children}
      </main>
    </>
  );
}
