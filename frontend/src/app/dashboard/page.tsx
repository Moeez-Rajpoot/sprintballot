'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { RequireAuth } from '@/components/RequireAuth';
import { ErrorAlert, Field, Loading } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import { plainErrorMessage } from '@/lib/errors';
import { roleLabel } from '@/lib/format';

function PlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ArrowRight() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m4 5v6m6-6v6" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

const PROJECT_GRADIENTS = [
  'linear-gradient(135deg,#4F46E5,#7C3AED)',
  'linear-gradient(135deg,#0D9488,#059669)',
  'linear-gradient(135deg,#2563EB,#0D9488)',
  'linear-gradient(135deg,#DB2777,#7C3AED)',
  'linear-gradient(135deg,#D97706,#DC2626)',
  'linear-gradient(135deg,#0369A1,#2563EB)',
];

// Deterministic card gradient per project id.
function getGradient(projectId: string): string {
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  }
  return PROJECT_GRADIENTS[hash % PROJECT_GRADIENTS.length];
}

function getInitials(name: string): string {
  const firstLetters = name.split(' ').map((word) => word[0]);
  return firstLetters.join('').slice(0, 2).toUpperCase();
}

function Dashboard() {
  const { user, roleIn, refresh } = useAuth();
  const projects = useLoad(() => getApi().listProjects(), []);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const toast = useToast();

  const [toDelete, setToDelete] = useState<{ id: string; name: string } | null>(null);

  // Deletes a project that is not on the blockchain. It runs after the person confirmed in the dialog.
  async function remove() {
    if (!toDelete) {
      return;
    }
    const { id, name: projectName } = toDelete;
    setDeleting(id);
    try {
      await getApi().deleteProject(id);
      setToDelete(null);
      toast.show({ kind: 'success', testId: 'project-deleted', message: `"${projectName}" was deleted.` });
      await refresh();
      await projects.reload();
    } catch (err) {
      setToDelete(null);
      toast.show({ kind: 'error', testId: 'project-delete-error', title: 'Could not delete the project', message: plainErrorMessage(err) });
    } finally { setDeleting(null); }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await getApi().createProject({ name: name.trim(), description: description.trim() || undefined });
      setName(''); setDescription(''); setShowForm(false);
      await refresh();
      await projects.reload();
    } catch (err) { setError(plainErrorMessage(err)); } finally { setBusy(false); }
  }

  // Only a manager account starts projects. A team member sees the projects they were added to, nothing to create.
  const canCreate = user?.canCreateProjects ?? false;
  const projectCount = projects.data?.length ?? 0;
  const pmCount = projects.data?.filter((p) => roleIn(p.id) === 'PROJECT_MANAGER').length ?? 0;

  return (
    <div className="dash-root">
      <div className="dash-hero">
        <div className="dash-hero-bg" aria-hidden="true" />
        <div className="dash-hero-content">
          <div>
            <p className="dash-hero-eyebrow">Projects</p>
            <h1 className="dash-hero-title">Welcome, {user?.name?.split(' ')[0]}.</h1>
            <p className="dash-hero-sub">Manage backlogs, sprint proposals, and voting results.</p>
          </div>
          <div className="dash-hero-stats">
            <div className="dash-stat">
              <span className="dash-stat-value">{projectCount}</span>
              <span className="dash-stat-label">Project{projectCount !== 1 ? 's' : ''}</span>
            </div>
            {canCreate && (
              <>
                <div className="dash-stat-divider" />
                <div className="dash-stat">
                  <span className="dash-stat-value">{pmCount}</span>
                  <span className="dash-stat-label">As PM</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="dash-section">
        <div className="dash-section-header">
          <h2 className="dash-section-title">Your projects</h2>
          {canCreate && (
            <button className="btn dash-new-btn" onClick={() => setShowForm((v) => !v)} aria-expanded={showForm} data-testid="new-project">
              <PlusIcon />
              New project
            </button>
          )}
        </div>

        {projects.loading && <Loading />}
        <ErrorAlert message={projects.error} />

        {/* Form to create a project (opens when the button is pressed) */}
        {canCreate && showForm && (
          <div className="dash-create-card card" data-testid="create-form">
            <div className="dash-create-header">
              <div className="dash-create-icon"><PlusIcon /></div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>New project</h3>
                <p className="muted small" style={{ margin: 0 }}>You become the Project Manager.</p>
              </div>
            </div>
            <ErrorAlert message={error} testId="project-error" />
            <form onSubmit={create} className="dash-create-form">
              <Field id="project-name" label="Project name">
                <input id="project-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} data-testid="project-name" placeholder="e.g. Customer Portal v2" autoFocus />
              </Field>
              <Field id="project-description" label="Description (optional)">
                <textarea id="project-description" value={description} onChange={(e) => setDescription(e.target.value)} data-testid="project-description" placeholder="A short summary of this project…" rows={3} />
              </Field>
              <div className="dash-create-actions">
                <button type="submit" className="btn" disabled={busy} data-testid="project-create">
                  {busy ? 'Creating…' : 'Create project'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Cancel</button>
              </div>
            </form>
          </div>
        )}

        {projects.data && projects.data.length === 0 && !(canCreate && showForm) && (
          <div className="dash-empty">
            <div className="dash-empty-icon">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <p className="dash-empty-text">No projects yet.</p>
            <p className="muted small" data-testid="empty-hint">
              {canCreate ? 'Create one above, or ask your Project Manager for an invite.' : 'Your Project Manager will add you to a project. Open the invitation link they send you.'}
            </p>
          </div>
        )}

        <ul className="dash-grid" data-testid="project-list">
          {projects.data?.map((p) => {
            const role = roleIn(p.id);
            const isPm = role === 'PROJECT_MANAGER';
            const gradient = getGradient(p.id);
            return (
              <li key={p.id} data-testid="project-card" className="dash-card-wrap">
                <Link href={`/projects/${p.id}`} className="dash-project-card" data-testid="project-link">
                  {/* Gradient top strip */}
                  <div className="dash-card-top" style={{ background: gradient }}>
                    <span className="dash-card-initials">{getInitials(p.name)}</span>
                    <span className={`dash-card-role ${isPm ? 'dash-card-role-pm' : ''}`}>
                      {roleLabel(role ?? 'TEAM_MEMBER')}
                    </span>
                  </div>
                  <div className="dash-card-body">
                    <h3 className="dash-card-title">{p.name}</h3>
                    {p.description ? (
                      <p className="dash-card-desc">{p.description}</p>
                    ) : (
                      <p className="dash-card-desc dash-card-desc-empty">No description</p>
                    )}
                    <div className="dash-card-footer">
                      {p.memberCount !== undefined && (
                        <span className="dash-card-meta">
                          <UsersIcon />
                          {p.memberCount} member{p.memberCount !== 1 ? 's' : ''}
                        </span>
                      )}
                      <span className="dash-card-open">
                        Open <ArrowRight />
                      </span>
                    </div>
                  </div>
                </Link>
                {isPm && (
                  <button
                    type="button"
                    className="dash-card-delete"
                    onClick={() => setToDelete({ id: p.id, name: p.name })}
                    disabled={p.hasChainProposals || deleting === p.id}
                    aria-label={p.hasChainProposals ? `${p.name} cannot be deleted: it has proposals on the blockchain` : `Delete project ${p.name}`}
                    title={p.hasChainProposals ? 'Cannot be deleted: it has proposals on the blockchain' : 'Delete project'}
                    data-testid="project-delete"
                  >
                    <TrashIcon />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        danger
        title={<>Delete &ldquo;{toDelete?.name}&rdquo;?</>}
        confirmLabel="Delete project"
        busy={deleting !== null}
        onConfirm={() => void remove()}
        onCancel={() => setToDelete(null)}
        testId="delete-dialog"
      >
        <p>This removes the project, its members list, backlog, sprints, invitations and proposals from the database.</p>
        <p><strong>It cannot be undone.</strong></p>
      </ConfirmDialog>
    </div>
  );
}

export default function DashboardPage() {
  return <RequireAuth><Dashboard /></RequireAuth>;
}
