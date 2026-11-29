// Creating and reading proposals. The blockchain is the source of truth for voting;
// this file only prepares the proposal and reads what is stored in the database.
import { id as keccakId } from 'ethers';
import { z } from 'zod';
import { withTransaction } from '../db';
import { badRequest, notFound } from '../errors';
import { parse, text, uuidSchema } from '../lib/validate';
import * as backlog from '../repos/backlog';
import * as projects from '../repos/projects';
import * as proposals from '../repos/proposals';
import { requireManager, requireMember } from './access';

// The smart contract allows at most 200 voters.
const MAX_VOTERS = 200;

// The form is prefilled with "now", so a start time that is a few minutes old is still fine.
const START_GRACE_MS = 5 * 60 * 1000;

// What a "create proposal" request must look like.
const createSchema = z.object({
  title: text(200),
  sprintId: uuidSchema,
  itemIds: z.array(uuidSchema).min(2, 'choose at least 2 items').max(32, 'choose at most 32 items'),
  maxSelections: z.number().int(),
  quorum: z.number().int().min(0),
  startTime: z.string().datetime({ offset: true, message: 'must be an ISO date and time' }),
  endTime: z.string().datetime({ offset: true, message: 'must be an ISO date and time' }),
});

// Turns a date text into a Date with whole seconds only, because the blockchain stores seconds.
function toWholeSeconds(isoText: string): Date {
  const milliseconds = Date.parse(isoText);
  const wholeSeconds = Math.floor(milliseconds / 1000);
  return new Date(wholeSeconds * 1000);
}

// The Project Manager creates a proposal. It is saved in the database first (status DRAFT_DB)
// and put on the blockchain later by the Project Manager's wallet.
export async function createProposal(userId: string, projectId: string, body: unknown) {
  await requireManager(userId, projectId);
  const data = parse(createSchema, body);

  // ---- Check the choices ----

  const uniqueItemIds = new Set(data.itemIds);
  if (uniqueItemIds.size !== data.itemIds.length) {
    throw badRequest('DUPLICATE_ITEMS', 'The same item is listed twice.');
  }

  if (data.maxSelections < 1 || data.maxSelections > data.itemIds.length) {
    throw badRequest('INVALID_MAX_SELECTIONS', 'Votes per member must be between 1 and the number of items.');
  }

  // ---- Check the dates ----

  const startTime = toWholeSeconds(data.startTime);
  const endTime = toWholeSeconds(data.endTime);
  if (endTime <= startTime) {
    throw badRequest('INVALID_TIMES', 'The end time must be after the start time.');
  }

  // No dates that have already gone. The start may be a few minutes old because the form is prefilled with "now".
  const nowMs = Date.now();
  if (startTime.getTime() < nowMs - START_GRACE_MS) {
    throw badRequest('START_IN_PAST', 'The start time is in the past. Choose now or a later time.');
  }
  if (endTime.getTime() <= nowMs) {
    throw badRequest('END_IN_PAST', 'The end time is in the past. Choose a time in the future.');
  }

  // ---- Check the sprint and the items belong to this project ----

  const sprint = await backlog.getSprint(data.sprintId);
  if (!sprint || sprint.projectId !== projectId) {
    throw badRequest('INVALID_SPRINT', 'The sprint does not belong to this project.');
  }

  const itemsOfProject = await backlog.listItems(projectId);
  const chosenItems = [];
  for (const itemId of data.itemIds) {
    const item = itemsOfProject.find((projectItem) => projectItem.id === itemId);
    if (!item) {
      throw badRequest('INVALID_ITEMS', 'Every item must belong to this project.');
    }
    chosenItems.push(item); // keeps the order the Project Manager chose
  }

  // ---- Check the voters and the quorum ----

  const voters = await projects.listEligibleVoters(projectId);
  if (voters.length === 0) {
    throw badRequest('NO_ELIGIBLE_VOTERS', 'Nobody in this project has linked a wallet yet, so nobody could vote.');
  }
  if (voters.length > MAX_VOTERS) {
    throw badRequest('TOO_MANY_VOTERS', `A proposal can have at most ${MAX_VOTERS} voters.`);
  }
  if (data.quorum > voters.length) {
    throw badRequest('INVALID_QUORUM', `The quorum cannot be more than the number of eligible voters (${voters.length}).`);
  }

  // ---- Save ----

  // The candidates are copied from the backlog, so the proposal does not change when the backlog changes later.
  // "itemRef" is what goes on the blockchain: the keccak256 hash of the item's id.
  const candidates = chosenItems.map((item) => ({
    itemId: item.id,
    itemRef: keccakId(item.id),
    title: item.title,
    storyPoints: item.storyPoints,
    dependsOn: item.dependsOn,
  }));

  const votersToSave = voters.map((voter) => ({ userId: voter.userId, walletAddress: voter.walletAddress }));

  const proposalId = await withTransaction((db) => {
    return proposals.insertProposal(
      {
        projectId: projectId,
        sprintId: sprint.id,
        title: data.title,
        capacity: sprint.capacity,
        maxSelections: data.maxSelections,
        quorum: data.quorum,
        startTime: startTime,
        endTime: endTime,
        createdBy: userId,
        candidates: candidates,
        voters: votersToSave,
      },
      db,
    );
  });

  return proposals.getProposal(proposalId);
}

// All proposals of a project, only for its members.
export async function listProposals(userId: string, projectId: string) {
  await requireMember(userId, projectId);
  return proposals.listProposals(projectId);
}

// One proposal, only for the members of its project.
export async function getProposal(userId: string, proposalId: string) {
  const proposal = await proposals.getProposal(proposalId);
  if (!proposal) {
    throw notFound();
  }
  await requireMember(userId, proposal.projectId);
  return proposal;
}

// The decision of a proposal. 404 while there is none yet.
export async function getDecision(userId: string, proposalId: string) {
  const proposal = await getProposal(userId, proposalId);
  if (!proposal.decision) {
    throw notFound('There is no decision for this proposal yet.');
  }
  return proposal.decision;
}

// The finalised proposals with their decisions, newest first.
export async function getHistory(userId: string, projectId: string) {
  await requireMember(userId, projectId);
  return proposals.listFinalised(projectId);
}
