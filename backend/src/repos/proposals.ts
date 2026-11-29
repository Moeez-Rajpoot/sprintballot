// Database access for proposals, their frozen candidate lists, voters and decisions.
import { Db, query } from '../db';

// The steps of a proposal:
//   DRAFT_DB  saved in the database only
//   DRAFT     created on the blockchain
//   OPEN      voting is open
//   CLOSED    voting is over
//   FINALISED the result is final
//   FAILED    the quorum was not reached
export type ProposalStatus = 'DRAFT_DB' | 'DRAFT' | 'OPEN' | 'CLOSED' | 'FINALISED' | 'FAILED';

// Vote counts are only shown once voting has ended.
const STATUSES_WITH_VISIBLE_COUNTS: ProposalStatus[] = ['CLOSED', 'FINALISED', 'FAILED'];

export interface CandidateJson {
  itemId: string;
  position: number; // the place in the list (0, 1, 2 ...). Also the number used on the blockchain.
  itemRef: string;
  title: string;
  storyPoints: number;
  dependsOn: string[];
  votes: number | null; // null while voting is still going on
}

export interface VoterJson {
  userId: string;
  name: string;
  walletAddress: string;
  hasVoted: boolean;
}

export interface DecisionJson {
  proposalId: string;
  onchainId: number;
  finalTxHash: string | null;
  resultHash: string;
  counts: Record<string, number>;
  ranking: unknown[];
  selected: unknown[];
  skipped: unknown[];
  totalPoints: number;
  capacity: number;
  createdAt: string;
}

export interface ProposalJson {
  id: string;
  projectId: string;
  title: string;
  sprintId: string;
  sprintName: string;
  capacity: number;
  maxSelections: number;
  quorum: number;
  startTime: string;
  endTime: string;
  status: ProposalStatus;
  onchainId: number | null;
  contractAddress: string | null; // the contract the on-chain id belongs to
  createTxHash: string | null;
  ballots: number;
  counts: number[] | null;
  candidates: CandidateJson[];
  voters: VoterJson[];
  decision: DecisionJson | null;
  createdAt: string;
}

// Everything needed to save a new proposal.
export interface NewProposal {
  projectId: string;
  sprintId: string;
  title: string;
  capacity: number;
  maxSelections: number;
  quorum: number;
  startTime: Date;
  endTime: Date;
  createdBy: string;
  candidates: { itemId: string; itemRef: string; title: string; storyPoints: number; dependsOn: string[] }[];
  voters: { userId: string; walletAddress: string }[];
}

// Saves a new proposal with its candidates and voters. Returns the new proposal id.
// Call it inside a transaction so either everything is saved or nothing is.
export async function insertProposal(proposal: NewProposal, db: Db): Promise<string> {
  const rows = await query<{ id: string }>(
    `INSERT INTO proposals (project_id, sprint_id, title, capacity, max_selections, quorum, start_time, end_time, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      proposal.projectId,
      proposal.sprintId,
      proposal.title,
      proposal.capacity,
      proposal.maxSelections,
      proposal.quorum,
      proposal.startTime,
      proposal.endTime,
      proposal.createdBy,
    ],
    db,
  );
  const proposalId = rows[0].id;

  // The candidates are copied into the proposal ("frozen"), so later changes to the backlog do not change it.
  // The position is the place in the list: 0 for the first candidate, 1 for the second...
  for (let position = 0; position < proposal.candidates.length; position++) {
    const candidate = proposal.candidates[position];
    await query(
      `INSERT INTO proposal_candidates (proposal_id, position, item_id, item_ref, title, story_points, depends_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        proposalId,
        position,
        candidate.itemId,
        candidate.itemRef,
        candidate.title,
        candidate.storyPoints,
        JSON.stringify(candidate.dependsOn),
      ],
      db,
    );
  }

  for (const voter of proposal.voters) {
    await query('INSERT INTO proposal_voters (proposal_id, user_id, wallet_address) VALUES ($1, $2, $3)', [
      proposalId,
      voter.userId,
      voter.walletAddress,
    ], db);
  }

  return proposalId;
}

// ---- Turning database rows into the JSON the API sends ----

function toDecision(row: any): DecisionJson {
  return {
    proposalId: row.proposal_id,
    onchainId: row.onchain_id,
    finalTxHash: row.final_tx_hash,
    resultHash: row.result_hash,
    counts: row.counts,
    ranking: row.ranking,
    selected: row.selected,
    skipped: row.skipped,
    totalPoints: row.total_points,
    capacity: row.capacity,
    createdAt: row.created_at.toISOString(),
  };
}

// `counts` is the list of vote counts of the proposal, or null when the counts must stay hidden.
function toCandidate(row: any, counts: number[] | null): CandidateJson {
  let votes: number | null = null;
  if (counts) {
    votes = counts[row.position];
    if (votes === undefined || votes === null) {
      votes = 0;
    }
  }

  return {
    itemId: row.item_id,
    position: row.position,
    itemRef: row.item_ref,
    title: row.title,
    storyPoints: row.story_points,
    dependsOn: row.depends_on,
    votes: votes,
  };
}

function toVoter(row: any): VoterJson {
  return {
    userId: row.user_id,
    name: row.name,
    walletAddress: row.wallet_address,
    hasVoted: row.has_voted,
  };
}

// Builds the full JSON of every proposal row in the list.
// It uses only three more queries (candidates, voters, decisions) however long the list is.
async function loadFull(proposalRows: any[]): Promise<ProposalJson[]> {
  if (proposalRows.length === 0) {
    return [];
  }

  const ids = proposalRows.map((row) => row.id);
  const candidateRows = await query(
    'SELECT * FROM proposal_candidates WHERE proposal_id = ANY($1::uuid[]) ORDER BY proposal_id, position',
    [ids],
  );
  const voterRows = await query(
    `SELECT v.*, u.name FROM proposal_voters v JOIN users u ON u.id = v.user_id
     WHERE v.proposal_id = ANY($1::uuid[]) ORDER BY v.proposal_id, u.name, u.id`,
    [ids],
  );
  const decisionRows = await query('SELECT * FROM decisions WHERE proposal_id = ANY($1::uuid[])', [ids]);

  return proposalRows.map((row) => {
    // Show the vote counts only when voting has ended.
    let counts: number[] | null = null;
    if (STATUSES_WITH_VISIBLE_COUNTS.includes(row.status) && Array.isArray(row.counts)) {
      counts = row.counts;
    }

    const candidates = candidateRows.filter((c) => c.proposal_id === row.id).map((c) => toCandidate(c, counts));
    const voters = voterRows.filter((v) => v.proposal_id === row.id).map(toVoter);

    let decision: DecisionJson | null = null;
    const decisionRow = decisionRows.find((d) => d.proposal_id === row.id);
    if (decisionRow) {
      decision = toDecision(decisionRow);
    }

    return {
      id: row.id,
      projectId: row.project_id,
      title: row.title,
      sprintId: row.sprint_id,
      sprintName: row.sprint_name,
      capacity: row.capacity,
      maxSelections: row.max_selections,
      quorum: row.quorum,
      startTime: row.start_time.toISOString(),
      endTime: row.end_time.toISOString(),
      status: row.status,
      onchainId: row.onchain_id,
      contractAddress: row.contract_address,
      createTxHash: row.create_tx_hash,
      ballots: row.ballots,
      counts: counts,
      candidates: candidates,
      voters: voters,
      decision: decision,
      createdAt: row.created_at.toISOString(),
    };
  });
}

// The start of every proposal query: the proposal plus the name of its sprint.
const SELECT_PROPOSAL = 'SELECT p.*, s.name AS sprint_name FROM proposals p JOIN sprints s ON s.id = p.sprint_id';

// One proposal, or null if there is none with this id.
export async function getProposal(id: string): Promise<ProposalJson | null> {
  const rows = await query(`${SELECT_PROPOSAL} WHERE p.id = $1`, [id]);
  const proposals = await loadFull(rows);
  if (proposals.length === 0) {
    return null;
  }
  return proposals[0];
}

// All proposals of a project, newest first.
export async function listProposals(projectId: string): Promise<ProposalJson[]> {
  const rows = await query(`${SELECT_PROPOSAL} WHERE p.project_id = $1 ORDER BY p.created_at DESC, p.id`, [projectId]);
  return loadFull(rows);
}

// The finalised proposals of a project, newest decision first.
export async function listFinalised(projectId: string): Promise<ProposalJson[]> {
  const rows = await query(
    `${SELECT_PROPOSAL} JOIN decisions d ON d.proposal_id = p.id
     WHERE p.project_id = $1 AND p.status = 'FINALISED' ORDER BY d.created_at DESC, p.id`,
    [projectId],
  );
  return loadFull(rows);
}

// The decision of a proposal, or null if it has none yet.
export async function getDecision(proposalId: string): Promise<DecisionJson | null> {
  const rows = await query('SELECT * FROM decisions WHERE proposal_id = $1', [proposalId]);
  if (rows.length === 0) {
    return null;
  }
  return toDecision(rows[0]);
}

// Finds our proposal for an id on the blockchain. Returns the proposal id, or null.
// A blockchain id is only unique inside one contract, so the contract address is part of the search.
export async function findByOnchainId(contractAddress: string, onchainId: number): Promise<string | null> {
  const rows = await query<{ id: string }>(
    'SELECT id FROM proposals WHERE lower(contract_address) = lower($1) AND onchain_id = $2',
    [contractAddress, onchainId],
  );
  if (rows.length === 0) {
    return null;
  }
  return rows[0].id;
}

// What we learned from reading the blockchain.
export interface ChainUpdate {
  status: ProposalStatus;
  ballots: number;
  counts: number[];
  votedWallets: string[]; // wallet addresses (any capital letters) that have voted
  onchainId?: number;
  contractAddress: string; // saved the first time, never changed afterwards
  createTxHash?: string;
}

// Saves what the blockchain says about a proposal.
// COALESCE(old, new) keeps the old value when there is one, so the on-chain id,
// the creation transaction and the contract address are saved once and never overwritten.
export async function applyChainUpdate(proposalId: string, update: ChainUpdate, db: Db): Promise<void> {
  let onchainId: number | null = null;
  if (update.onchainId !== undefined) {
    onchainId = update.onchainId;
  }
  let createTxHash: string | null = null;
  if (update.createTxHash !== undefined) {
    createTxHash = update.createTxHash;
  }

  await query(
    `UPDATE proposals SET status = $2, ballots = $3, counts = $4,
       onchain_id = COALESCE(onchain_id, $5), create_tx_hash = COALESCE(create_tx_hash, $6),
       contract_address = COALESCE(contract_address, $7)
     WHERE id = $1`,
    [proposalId, update.status, update.ballots, JSON.stringify(update.counts), onchainId, createTxHash, update.contractAddress],
    db,
  );

  // Mark who has voted. Wallet addresses are compared in lower case.
  const votedWalletsLowerCase = update.votedWallets.map((address) => address.toLowerCase());
  await query(
    'UPDATE proposal_voters SET has_voted = (lower(wallet_address) = ANY($2::text[])) WHERE proposal_id = $1',
    [proposalId, votedWalletsLowerCase],
    db,
  );
}

// Everything needed to save the decision of a finalised proposal.
export interface NewDecision {
  proposalId: string;
  onchainId: number;
  finalTxHash: string | null;
  resultHash: string;
  counts: Record<string, number>;
  ranking: unknown[];
  selected: unknown[];
  skipped: unknown[];
  totalPoints: number;
  capacity: number;
}

// Saves the decision once. A second call for the same proposal changes nothing.
export async function insertDecision(decision: NewDecision, db: Db): Promise<void> {
  await query(
    `INSERT INTO decisions (proposal_id, onchain_id, final_tx_hash, result_hash, counts, ranking, selected, skipped, total_points, capacity)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (proposal_id) DO NOTHING`,
    [
      decision.proposalId,
      decision.onchainId,
      decision.finalTxHash,
      decision.resultHash,
      JSON.stringify(decision.counts),
      JSON.stringify(decision.ranking),
      JSON.stringify(decision.selected),
      JSON.stringify(decision.skipped),
      decision.totalPoints,
      decision.capacity,
    ],
    db,
  );
}

// Used when a backlog item is deleted: removes the draft proposals that use it
// (drafts that were never put on the blockchain).
export async function deleteDraftsUsingItem(itemId: string, db: Db): Promise<void> {
  await query(
    `DELETE FROM proposals WHERE status = 'DRAFT_DB' AND onchain_id IS NULL
     AND id IN (SELECT proposal_id FROM proposal_candidates WHERE item_id = $1)`,
    [itemId],
    db,
  );
}
