'use client';
// Information about the project that is currently open, and the role of the logged-in user in it.
import { createContext, useContext, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import type { Project, Role } from '@/lib/types';

interface ProjectValue {
  project: Project;
  role: Role;
  isPm: boolean; // true when the logged-in user is the Project Manager of this project
}

const ProjectContext = createContext<ProjectValue | null>(null);

export function ProjectProvider({ project, children }: { project: Project; children: ReactNode }) {
  const { roleIn } = useAuth();

  // Without a known role, treat the person as a team member (the safer choice).
  let role: Role = 'TEAM_MEMBER';
  const knownRole = roleIn(project.id);
  if (knownRole) {
    role = knownRole;
  }

  const value: ProjectValue = {
    project: project,
    role: role,
    isPm: role === 'PROJECT_MANAGER',
  };

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectValue {
  const context = useContext(ProjectContext);
  if (!context) {
    throw new Error('useProject must be used inside ProjectProvider');
  }
  return context;
}
