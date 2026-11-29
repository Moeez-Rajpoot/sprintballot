import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { Providers } from '@/context/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'SprintBallot',
  description: 'Backlog voting for Agile teams, with the rules enforced by a smart contract.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// Inline script runs synchronously to prevent dark-mode flash before JS hydrates.
const darkModeScript = `
try {
  var t = localStorage.getItem('sb-theme');
  if (t === 'dark' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch(e) {}
`.trim();

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script dangerouslySetInnerHTML={{ __html: darkModeScript }} />
      </head>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
