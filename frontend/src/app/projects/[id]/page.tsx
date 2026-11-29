'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ProposalList } from '@/components/ProposalList';
import { Alert, ErrorAlert, Loading } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/context/ProjectContext';
import { useLoad } from '@/hooks/useLoad';
import { getApi } from '@/lib/api';
import type { Proposal } from '@/lib/types';

const STAT_ICONS = {
  members: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
  ),
  backlog: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2"/>
    </svg>
  ),
  sprints: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
    </svg>
  ),
  proposals: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
    </svg>
  ),
};

// "1 item" or "3 items"
function countText(count: number, singularWord: string): string {
  if (count === 1) {
    return `${count} ${singularWord}`;
  }
  return `${count} ${singularWord}s`;
}

// One number card at the top of the overview, for example "Members 5".
// `accent` makes it green (used for "Open proposals" while voting is going on).
function StatCard({ label, value, sub, icon, accent }: { label: string; value: string | number; sub?: string; icon: React.ReactNode; accent?: boolean }) {
  let iconColour = 'var(--brand)';
  let valueColour = 'var(--text)';
  if (accent) {
    iconColour = 'var(--ok)';
    valueColour = 'var(--ok)';
  }

  return (
    <div className="overview-stat-card">
      <div className="overview-stat-icon" style={{ color: iconColour }}>{icon}</div>
      <div className="overview-stat-value" style={{ color: valueColour }}>{value}</div>
      <div className="overview-stat-label">{label}</div>
      <div className="overview-stat-sub">{sub ?? ' '}</div>
    </div>
  );
}

// One step of the "Getting started" checklist of the Project Manager.
function PmStep({
  num, done, title, detail, href,
}: { num: number; done: boolean; title: string; detail: string; href: string }) {
  let stepClass = 'pm-step';
  if (done) {
    stepClass = 'pm-step pm-step-done';
  }

  return (
    <li className={stepClass}>
      <div className="pm-step-indicator">
        {done ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
        ) : (
          <span>{num}</span>
        )}
      </div>
      <div className="pm-step-body">
        <span className="pm-step-title">{title}</span>
        <span className="pm-step-detail">{detail}</span>
      </div>
      <Link href={href} className="pm-step-link" aria-label={`Go to ${title}`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12h14M12 5l7 7-7 7"/>
        </svg>
      </Link>
    </li>
  );
}

// The "Your votes" card: which proposals are waiting for my vote.
// It is shown to team members and to the Project Manager (who votes too).
function VotesCard({ projectId, user, toVote, testId, intro, walletHint }: {
  projectId: string; user: { id: string; walletAddress: string | null } | null; toVote: Proposal[]; testId: string; intro?: string; walletHint: string;
}) {
  return (
    <section className="card" aria-labelledby={`${testId}-title`} data-testid={testId} style={{ marginTop: '1rem' }}>
      <h2 id={`${testId}-title`}>Your votes</h2>
      {intro && <p className="muted">{intro}</p>}
      {!user?.walletAddress && (
        <Alert kind="warning" testId="wallet-missing">
          {walletHint} Go to the <Link href={`/projects/${projectId}/team`}>Team page</Link> to link one.
        </Alert>
      )}
      {toVote.length > 0 ? (
        <p data-testid="votes-waiting" style={{ color: 'var(--ok-text)', fontWeight: 600 }}>
          {countText(toVote.length, 'proposal')} waiting for your vote.
        </p>
      ) : (
        <p className="muted" data-testid="votes-none">Nothing is waiting for your vote right now.</p>
      )}
      <ProposalList proposals={toVote} projectId={projectId} myUserId={user?.id} />
    </section>
  );
}

export default function ProjectOverview() {
  const { id } = useParams<{ id: string }>();
  const { project, isPm } = useProject();
  const { user } = useAuth();
  // Load everything the overview shows, all at the same time.
  const data = useLoad(async () => {
    const api = getApi();
    const [members, items, sprints, proposals] = await Promise.all([
      api.listMembers(id), api.listItems(id), api.listSprints(id), api.listProposals(id),
    ]);
    return { members, items, sprints, proposals };
  }, [id]);

  if (data.loading) {
    return <Loading />;
  }
  if (data.error || !data.data) {
    return <ErrorAlert message={data.error} />;
  }
  const { members, items, sprints, proposals } = data.data;

  // Every member can vote, the Project Manager too, but only with a linked wallet.
  const withWallet = members.filter((member) => member.walletAddress).length;

  // The proposals that are open for voting and where I am a voter who has not voted yet.
  const toVote = proposals.filter((proposal) => {
    if (proposal.status !== 'OPEN') {
      return false;
    }
    return proposal.voters.some((voter) => voter.userId === user?.id && !voter.hasVoted);
  });

  const openProposals = proposals.filter((proposal) => proposal.status === 'OPEN').length;

  let totalStoryPoints = 0;
  for (const item of items) {
    totalStoryPoints += item.storyPoints;
  }

  // The "Getting started" checklist of the Project Manager.
  let proposalsDetail = 'No proposals yet';
  if (proposals.length > 0) {
    proposalsDetail = `${countText(proposals.length, 'proposal')} created`;
  }
  const pmSteps = [
    {
      title: 'Invite your team',
      detail: `${withWallet} of ${members.length} members have a linked wallet (you included)`,
      href: `/projects/${id}/team`,
      done: members.length > 1 && withWallet === members.length,
    },
    {
      title: 'Build the backlog',
      detail: `${countText(items.length, 'item')} added`,
      href: `/projects/${id}/backlog`,
      done: items.length > 0,
    },
    {
      title: 'Set sprint capacity',
      detail: `${countText(sprints.length, 'sprint')} configured`,
      href: `/projects/${id}/sprints`,
      done: sprints.length > 0,
    },
    {
      title: 'Create & open a proposal',
      detail: proposalsDetail,
      href: `/projects/${id}/proposals`,
      done: proposals.length > 0,
    },
  ];
  const doneCount = pmSteps.filter((step) => step.done).length;

  // The small text under each number card.
  let sprintsSub = 'None yet';
  if (sprints.length > 0) {
    sprintsSub = sprints[0].name;
  }
  let openProposalsSub = 'No active votes';
  if (openProposals > 0) {
    openProposalsSub = 'Voting in progress';
  }

  // The number of members: the one from the project, or counted from the list.
  let memberCount: number = members.length;
  if (project.memberCount !== undefined && project.memberCount !== null) {
    memberCount = project.memberCount;
  }

  return (
    <>
      <div style={{ marginBottom: '1.25rem' }}>
        <h1 style={{ marginBottom: '0.2rem' }} data-testid="overview-title">{project.name}</h1>
        {project.description && <p className="muted" style={{ margin: 0 }}>{project.description}</p>}
      </div>

      {/* Stats row */}
      <div className="overview-stats-grid">
        <StatCard label="Members" value={memberCount} sub={`${withWallet} wallets linked`} icon={STAT_ICONS.members} />
        <StatCard label="Backlog items" value={items.length} sub={`${totalStoryPoints} story points`} icon={STAT_ICONS.backlog} />
        <StatCard label="Sprints" value={sprints.length} sub={sprintsSub} icon={STAT_ICONS.sprints} />
        <StatCard label="Open proposals" value={openProposals} sub={openProposalsSub} icon={STAT_ICONS.proposals} accent={openProposals > 0} />
      </div>

      {isPm ? (
        <section className="pm-checklist-card" aria-labelledby="pm-steps" data-testid="pm-view">
          <div className="pm-checklist-header">
            <div className="pm-checklist-header-left">
              <div className="pm-checklist-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
                </svg>
              </div>
              <div>
                <h2 id="pm-steps" className="pm-checklist-title">Getting started</h2>
                <p className="pm-checklist-sub">{doneCount} of {pmSteps.length} steps complete</p>
              </div>
            </div>
            <div className="pm-progress-wrap">
              <div className="pm-progress-track">
                <div className="pm-progress-fill" style={{ width: `${(doneCount / pmSteps.length) * 100}%` }} />
              </div>
              <span className="pm-progress-pct">{Math.round((doneCount / pmSteps.length) * 100)}%</span>
            </div>
          </div>
          <ol className="pm-step-list">
            {pmSteps.map((s, i) => (
              <PmStep key={i} num={i + 1} done={s.done} title={s.title} detail={s.detail} href={s.href} />
            ))}
          </ol>
        </section>
      ) : (
        <VotesCard projectId={id} user={user} toVote={toVote} testId="member-view" walletHint="You have not linked a wallet yet, so you cannot be on a voter list." />
      )}

      {isPm && (
        <VotesCard projectId={id} user={user} toVote={toVote} testId="pm-votes"
          intro="As Project Manager you are a voter too. You get one vote, the same as every team member."
          walletHint="You have not linked a wallet yet, so you cannot be on a voter list. As Project Manager you vote too." />
      )}

      <section className="card" aria-labelledby="recent" style={{ marginTop: '1rem' }}>
        <h2 id="recent" style={{ marginBottom: '1rem' }}>Recent proposals</h2>
        <ProposalList proposals={proposals.slice(0, 5)} projectId={id} myUserId={user?.id} />
      </section>
    </>
  );
}
