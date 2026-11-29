// API route definitions mounted under /api.
import { Router } from 'express';
import { chainId, contractAddress, devWalletEnabled, isProduction, rpcUrl } from '../config';
import { GovernanceReader } from '../chain/governanceReader';
import { requireAuth } from '../middleware/auth';
import { idParam } from '../lib/validate';
import { listMailbox } from '../repos/invitations';
import * as auth from '../services/auth';
import * as backlog from '../services/backlog';
import * as invitations from '../services/invitations';
import * as projects from '../services/projects';
import * as proposals from '../services/proposals';
import { syncProposal } from '../services/sync';
import { notFound } from '../errors';

export function buildRoutes(reader: GovernanceReader): Router {
  const router = Router();

  // Public routes

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/config', (_req, res) => {
    res.json({
      chainId: chainId(),
      rpcUrl: rpcUrl(),
      contractAddress: contractAddress(),
      devWalletEnabled: devWalletEnabled(),
    });
  });

  router.post('/auth/signup', async (req, res) => {
    const result = await auth.signup(req.body);
    res.status(201).json(result);
  });

  router.post('/auth/verify-email', async (req, res) => {
    res.json(await auth.verifyEmail(req.body));
  });

  router.post('/auth/resend-code', async (req, res) => {
    res.json(await auth.resendVerificationCode(req.body));
  });

  router.post('/auth/login', async (req, res) => {
    const result = await auth.login(req.body);
    res.json(result);
  });

  router.get('/invitations/:token', async (req, res) => {
    const token = String(req.params.token);
    const result = await invitations.viewInvitation(token);
    res.json(result);
  });

  router.post('/invitations/:token/accept', async (req, res) => {
    const token = String(req.params.token);
    const result = await invitations.acceptInvitation(token, req.body);
    res.status(201).json(result);
  });

  // Dev-only mailbox listing stored invitation links when SMTP is disabled.
  router.get('/dev/mailbox', async (req, res) => {
    if (isProduction()) {
      throw notFound();
    }
    let email: string | undefined = undefined;
    if (typeof req.query.email === 'string') {
      email = req.query.email;
    }
    const messages = await listMailbox(email);
    res.json(messages);
  });

  // Authenticated routes (requireAuth sets req.userId)
  router.use(requireAuth);

  router.get('/me', async (req, res) => {
    res.json(await auth.getMe(req.userId));
  });

  router.get('/me/wallet-nonce', async (req, res) => {
    res.json(await auth.createWalletNonce(req.userId));
  });

  router.put('/me/wallet', async (req, res) => {
    res.json(await auth.linkWallet(req.userId, req.body));
  });

  // ---- Projects ----

  router.post('/projects', async (req, res) => {
    const project = await projects.createProject(req.userId, req.body);
    res.status(201).json(project);
  });

  router.get('/projects', async (req, res) => {
    res.json(await projects.listProjects(req.userId));
  });

  router.delete('/projects/:pid', async (req, res) => {
    const projectId = idParam(req.params.pid);
    await projects.deleteProject(req.userId, projectId);
    res.status(204).end(); // 204 = done, nothing to send back
  });

  router.get('/projects/:pid', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await projects.getProject(req.userId, projectId));
  });

  router.get('/projects/:pid/members', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await projects.listMembers(req.userId, projectId));
  });

  // The invitations that were sent and are still waiting to be accepted (Project Manager only).
  router.get('/projects/:pid/invitations', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await invitations.listPendingInvitations(req.userId, projectId));
  });

  // Cancels a pending invitation (Project Manager only). Its link stops working.
  router.delete('/projects/:pid/invitations/:iid', async (req, res) => {
    const projectId = idParam(req.params.pid);
    const invitationId = idParam(req.params.iid);
    await invitations.cancelInvitation(req.userId, projectId, invitationId);
    res.status(204).end();
  });

  router.post('/projects/:pid/invitations', async (req, res) => {
    const projectId = idParam(req.params.pid);
    const invitation = await invitations.inviteMember(req.userId, projectId, req.body);
    res.status(201).json(invitation);
  });

  // ---- Backlog items ----

  router.get('/projects/:pid/items', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await backlog.listItems(req.userId, projectId));
  });

  router.post('/projects/:pid/items', async (req, res) => {
    const projectId = idParam(req.params.pid);
    const item = await backlog.createItem(req.userId, projectId, req.body);
    res.status(201).json(item);
  });

  router.patch('/items/:id', async (req, res) => {
    const itemId = idParam(req.params.id);
    res.json(await backlog.updateItem(req.userId, itemId, req.body));
  });

  router.delete('/items/:id', async (req, res) => {
    const itemId = idParam(req.params.id);
    await backlog.deleteItem(req.userId, itemId);
    res.status(204).end();
  });

  // Replace the list of items that this item depends on.
  router.put('/items/:id/dependencies', async (req, res) => {
    const itemId = idParam(req.params.id);
    res.json(await backlog.setDependencies(req.userId, itemId, req.body));
  });

  // ---- Sprints ----

  router.get('/projects/:pid/sprints', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await backlog.listSprints(req.userId, projectId));
  });

  router.post('/projects/:pid/sprints', async (req, res) => {
    const projectId = idParam(req.params.pid);
    const sprint = await backlog.createSprint(req.userId, projectId, req.body);
    res.status(201).json(sprint);
  });

  router.patch('/sprints/:id', async (req, res) => {
    const sprintId = idParam(req.params.id);
    res.json(await backlog.updateSprint(req.userId, sprintId, req.body));
  });

  // ---- Proposals and decisions ----

  router.get('/projects/:pid/proposals', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await proposals.listProposals(req.userId, projectId));
  });

  router.post('/projects/:pid/proposals', async (req, res) => {
    const projectId = idParam(req.params.pid);
    const proposal = await proposals.createProposal(req.userId, projectId, req.body);
    res.status(201).json(proposal);
  });

  // All finished proposals of the project with their decisions, newest first.
  router.get('/projects/:pid/history', async (req, res) => {
    const projectId = idParam(req.params.pid);
    res.json(await proposals.getHistory(req.userId, projectId));
  });

  router.get('/proposals/:id', async (req, res) => {
    const proposalId = idParam(req.params.id);
    res.json(await proposals.getProposal(req.userId, proposalId));
  });

  router.get('/proposals/:id/decision', async (req, res) => {
    const proposalId = idParam(req.params.id);
    res.json(await proposals.getDecision(req.userId, proposalId));
  });

  // Read the proposal from the blockchain and save what it says in the database.
  router.post('/proposals/:id/sync', async (req, res) => {
    const proposalId = idParam(req.params.id);
    res.json(await syncProposal(req.userId, proposalId, req.body, reader));
  });

  return router;
}
