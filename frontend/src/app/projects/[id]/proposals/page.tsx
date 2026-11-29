'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ProposalForm } from '@/components/ProposalForm';
import { ProposalList } from '@/components/ProposalList';
import { ErrorAlert, Loading } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import type { Proposal } from '@/lib/types';

export default function ProposalsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { isPm } = useProject();
  const { user } = useAuth();
  const [showForm, setShowForm] = useState(false);

  // Everybody sees the proposals. Only the Project Manager also needs the items, sprints and members
  // (for the "New proposal" form), so only the Project Manager loads them.
  const data = useLoad(async () => {
    const api = getApi();
    const proposals = await api.listProposals(id);
    if (!isPm) {
      return { proposals, items: [], sprints: [], members: [] };
    }
    const [items, sprints, members] = await Promise.all([
      api.listItems(id), api.listSprints(id), api.listMembers(id),
    ]);
    return { proposals, items, sprints, members };
  }, [id, isPm]);

  // The proposals (an empty list while loading).
  let proposals: Proposal[] = [];
  if (data.data) {
    proposals = data.data.proposals;
  }

  // How many proposals are open, still a draft, or finished (closed, finalised or failed).
  let openCount = 0;
  let draftCount = 0;
  let closedCount = 0;
  for (const proposal of proposals) {
    if (proposal.status === 'OPEN') {
      openCount += 1;
    } else if (proposal.status === 'DRAFT_DB' || proposal.status === 'DRAFT') {
      draftCount += 1;
    } else {
      closedCount += 1; // CLOSED, FINALISED or FAILED
    }
  }

  // The line under the title.
  let subtitle = 'Vote on backlog items to decide what goes into a sprint.';
  if (proposals.length === 1) {
    subtitle = `${proposals.length} proposal`;
  } else if (proposals.length > 1) {
    subtitle = `${proposals.length} proposals`;
  }

  // After a proposal is saved, close the form and open the new proposal's page.
  function openCreatedProposal(proposal: Proposal) {
    setShowForm(false);
    router.push(`/projects/${id}/proposals/${proposal.id}`);
  }

  return (
    <>
      {/* Header */}
      <div className="backlog-header">
        <div>
          <h2 className="page-section-title">Proposals</h2>
          <p className="page-section-sub">{subtitle}</p>
        </div>
        {isPm && (
          <button
            className={`backlog-add-btn${showForm ? ' backlog-add-btn-active' : ''}`}
            onClick={() => setShowForm((v) => !v)}
            data-testid="proposal-add-toggle"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {showForm
                ? <path d="M18 6L6 18M6 6l12 12"/>
                : <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>
              }
            </svg>
            {showForm ? 'Cancel' : 'New proposal'}
          </button>
        )}
      </div>

      {/* Stats strip */}
      {proposals.length > 0 && (
        <div className="backlog-stats">
          {openCount > 0 && (
            <span className="backlog-stat-chip" style={{ color: 'var(--ok-text)', background: 'var(--ok-soft)' }}>
              ● {openCount} open
            </span>
          )}
          {draftCount > 0 && (
            <span className="backlog-stat-chip" style={{ color: 'var(--muted)', background: 'var(--surface-2)' }}>
              ● {draftCount} draft
            </span>
          )}
          {closedCount > 0 && (
            <span className="backlog-stat-chip" style={{ color: 'var(--brand-text)', background: 'var(--brand-soft)' }}>
              ● {closedCount} closed
            </span>
          )}
        </div>
      )}

      {/* Create form (collapsible) */}
      {isPm && showForm && data.data && (
        <div className="backlog-form-panel" aria-labelledby="new-proposal">
          <div className="backlog-form-header">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/>
              <line x1="12" y1="11" x2="12" y2="17"/>
              <line x1="9" y1="14" x2="15" y2="14"/>
            </svg>
            <h2 id="new-proposal" className="backlog-form-title">New proposal</h2>
          </div>
          <div className="proposal-form-wrap">
            <p className="proposal-form-hint">
              After saving, you put the proposal on the blockchain with your wallet, then open voting.
            </p>
            <ProposalForm
              projectId={id}
              items={data.data?.items ?? []}
              sprints={data.data?.sprints ?? []}
              members={data.data?.members ?? []}
              onCreated={openCreatedProposal}
            />
          </div>
        </div>
      )}

      {data.loading && <Loading />}
      <ErrorAlert message={data.error} />

      {data.data && proposals.length === 0 && (
        <div className="inner-empty" data-testid="empty-state">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/>
          </svg>
          <p>No proposals yet.</p>
          {isPm && <p className="muted small">Use the "New proposal" button above to get started.</p>}
        </div>
      )}

      {data.data && proposals.length > 0 && (
        <ProposalList proposals={proposals} projectId={id} myUserId={user?.id} />
      )}
    </>
  );
}
