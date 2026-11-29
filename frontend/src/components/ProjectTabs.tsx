'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  {
    slug: '', label: 'Overview', id: 'overview',
    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>,
  },
  {
    slug: '/team', label: 'Team', id: 'team',
    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  },
  {
    slug: '/backlog', label: 'Backlog', id: 'backlog',
    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/></svg>,
  },
  {
    slug: '/sprints', label: 'Sprints', id: 'sprints',
    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>,
  },
  {
    slug: '/proposals', label: 'Proposals', id: 'proposals',
    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>,
  },
  {
    slug: '/history', label: 'History', id: 'history',
    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  },
];

// The row of tabs at the top of a project (Overview, Team, Backlog ...).
export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname() || '';
  const projectUrl = `/projects/${projectId}`;

  return (
    <nav className="project-tabs" aria-label="Project sections">
      {TABS.map((tab) => {
        const tabUrl = projectUrl + tab.slug;

        // The tab of the page we are on is highlighted.
        // The Overview tab has no extra part in its address, so it must match exactly.
        // The other tabs also match their sub pages (for example a single proposal under Proposals).
        let isActive: boolean;
        if (tab.slug === '') {
          isActive = pathname === projectUrl;
        } else {
          isActive = pathname.startsWith(tabUrl);
        }

        let tabClass = 'project-tab';
        if (isActive) {
          tabClass = 'project-tab project-tab-active';
        }

        let ariaCurrent: 'page' | undefined = undefined;
        if (isActive) {
          ariaCurrent = 'page';
        }

        return (
          <Link key={tab.id} href={tabUrl} aria-current={ariaCurrent} data-testid={`tab-${tab.id}`} className={tabClass}>
            {tab.icon}
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
