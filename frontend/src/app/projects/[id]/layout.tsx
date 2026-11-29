'use client';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ProjectTabs } from '@/components/ProjectTabs';
import { RequireAuth } from '@/components/RequireAuth';
import { ErrorAlert, Loading } from '@/components/ui';
import { ProjectProvider } from '@/context/ProjectContext';
import { useAuth } from '@/context/AuthContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { roleLabel } from '@/lib/format';

const PROJECT_GRADIENTS = [
  'linear-gradient(135deg,#2563EB,#0D9488)',
  'linear-gradient(135deg,#7C3AED,#2563EB)',
  'linear-gradient(135deg,#0D9488,#059669)',
  'linear-gradient(135deg,#DB2777,#7C3AED)',
  'linear-gradient(135deg,#EA580C,#EAB308)',
  'linear-gradient(135deg,#0369A1,#2563EB)',
];

// Turns a text into a number between 0 and `length - 1`. The same text always gives the same number,
// so a project always gets the same colour.
function hashIndex(text: string, length: number): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0; // ">>> 0" keeps the number positive
  }
  return hash % length;
}

// "E-Commerce Application" -> "EA"
function getInitials(name: string): string {
  const firstLetters = name.split(/\s+/).map((word) => word[0]);
  return firstLetters.join('').slice(0, 2).toUpperCase();
}

function ProjectFrame({ projectId, children }: { projectId: string; children: ReactNode }) {
  const project = useLoad(() => getApi().getProject(projectId), [projectId]);
  const { roleIn } = useAuth();

  if (project.loading) {
    return <Loading />;
  }
  if (project.error || !project.data) {
    return <ErrorAlert message={project.error || 'Project not found.'} testId="project-load-error" />;
  }

  // Without a known role, treat the person as a team member (the safer choice).
  let role: 'PROJECT_MANAGER' | 'TEAM_MEMBER' = 'TEAM_MEMBER';
  const knownRole = roleIn(projectId);
  if (knownRole) {
    role = knownRole;
  }
  const isPm = role === 'PROJECT_MANAGER';

  let roleBadgeClass = 'project-role-badge';
  if (isPm) {
    roleBadgeClass = 'project-role-badge project-role-badge-pm';
  }

  const gradient = PROJECT_GRADIENTS[hashIndex(projectId, PROJECT_GRADIENTS.length)];
  return (
    <ProjectProvider project={project.data}>
      {/* Full-width header banner */}
      <div className="project-banner">
        <div className="project-banner-left">
          <div className="project-banner-avatar" style={{ background: gradient }}>
            {getInitials(project.data.name)}
          </div>
          <div>
            <h1 className="project-banner-name" data-testid="project-title">{project.data.name}</h1>
            {project.data.description && (
              <p className="project-banner-desc">{project.data.description}</p>
            )}
          </div>
        </div>
        <div className={roleBadgeClass} data-testid="my-role">
          {isPm ? (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
            </svg>
          )}
          {roleLabel(role)}
        </div>
      </div>
      <ProjectTabs projectId={projectId} />
      {children}
    </ProjectProvider>
  );
}

export default function ProjectLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ id: string }>();
  return <RequireAuth><ProjectFrame projectId={params.id}>{children}</ProjectFrame></RequireAuth>;
}
