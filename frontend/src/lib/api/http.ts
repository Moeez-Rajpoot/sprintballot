// HTTP client for the backend REST API.
import { ApiError } from '../errors';
import type { HistoryEntry, Proposal } from '../types';
import type { Api } from './types';
import { getToken } from './tokenStore';

export const DEFAULT_API_URL = 'http://localhost:4000/api';

export function createHttpApi(baseUrl: string = process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL): Api {
  // Sends one request to the back end and returns the JSON answer.
  // If the server answers with an error, an ApiError is thrown with the code and the sentence of the server.
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    // The headers of the request.
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    // When the person is logged in, send the login token.
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let bodyText: string | undefined = undefined;
    if (body !== undefined) {
      bodyText = JSON.stringify(body);
    }

    // Send the request. It fails when the server is not running.
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, { method: method, headers: headers, body: bodyText });
    } catch {
      throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check that the back end is running.');
    }

    // 204 means "done, nothing to send back".
    if (response.status === 204) {
      return undefined as T;
    }

    // Read the answer. It should be JSON, but we do not trust it.
    const text = await response.text();
    let json: any = null;
    try {
      if (text) {
        json = JSON.parse(text);
      }
    } catch {
      // The answer was not JSON.
    }

    // An error answer looks like { error: { code, message } }.
    if (!response.ok) {
      const code = json?.error?.code || `HTTP_${response.status}`;
      const message = json?.error?.message || `The server answered with an error (${response.status}).`;
      throw new ApiError(response.status, code, message);
    }

    return json as T;
  }

  // Two short forms for the most common requests.
  function get<T>(path: string): Promise<T> {
    return request<T>('GET', path);
  }

  function post<T>(path: string, body?: unknown): Promise<T> {
    // A POST always sends a body, an empty one if there is nothing to send.
    return request<T>('POST', path, body ?? {});
  }

  // One entry for every thing the front end can ask the back end to do (see the Api interface).
  return {
    getConfig: () => get('/config'),

    // ---- Account ----
    signup: (input) => post('/auth/signup', input),
    verifyEmail: (input) => post('/auth/verify-email', input),
    resendCode: async (input) => { await post('/auth/resend-code', input); },
    login: (input) => post('/auth/login', input),
    me: () => get('/me'),
    walletNonce: () => get('/me/wallet-nonce'),
    linkWallet: (input) => request('PUT', '/me/wallet', input),

    // ---- Invitations ----
    invitationInfo: (token) => get(`/invitations/${encodeURIComponent(token)}`),
    acceptInvitation: (token, password) => post(`/invitations/${encodeURIComponent(token)}/accept`, { password }),
    createInvitation: (projectId, input) => post(`/projects/${projectId}/invitations`, input),
    listInvitations: (projectId) => get(`/projects/${projectId}/invitations`),
    cancelInvitation: (projectId, invitationId) => request('DELETE', `/projects/${projectId}/invitations/${invitationId}`),

    // ---- Projects ----
    listProjects: () => get('/projects'),
    createProject: (input) => post('/projects', input),
    getProject: (projectId) => get(`/projects/${projectId}`),
    deleteProject: (projectId) => request('DELETE', `/projects/${projectId}`),
    listMembers: (projectId) => get(`/projects/${projectId}/members`),

    // ---- Backlog items ----
    listItems: (projectId) => get(`/projects/${projectId}/items`),
    createItem: (projectId, input) => post(`/projects/${projectId}/items`, input),
    updateItem: (itemId, input) => request('PATCH', `/items/${itemId}`, input),
    deleteItem: (itemId) => request('DELETE', `/items/${itemId}`),
    setDependencies: (itemId, dependsOn) => request('PUT', `/items/${itemId}/dependencies`, { dependsOn }),

    // ---- Sprints ----
    listSprints: (projectId) => get(`/projects/${projectId}/sprints`),
    createSprint: (projectId, input) => post(`/projects/${projectId}/sprints`, input),
    updateSprint: (sprintId, input) => request('PATCH', `/sprints/${sprintId}`, input),

    // ---- Proposals ----
    listProposals: (projectId) => get(`/projects/${projectId}/proposals`),
    createProposal: (projectId, input) => post(`/projects/${projectId}/proposals`, input),
    getProposal: (proposalId) => get(`/proposals/${proposalId}`),
    syncProposal(proposalId, txHash) {
      // Send the transaction hash only when there is one.
      let body = {};
      if (txHash) {
        body = { txHash: txHash };
      }
      return post(`/proposals/${proposalId}/sync`, body);
    },
    getDecision: (proposalId) => get(`/proposals/${proposalId}/decision`),
    async getHistory(projectId) {
      const rows = await get<any[]>(`/projects/${projectId}/history`);
      return rows.map(normaliseHistoryRow);
    },
  };
}

// The history route returns finalised proposals with their decision. If a row is only a
// decision, we still show it by filling in the proposal fields we do not have.
export function normaliseHistoryRow(row: any): HistoryEntry {
  if (row && row.decision) {
    return row as HistoryEntry;
  }

  let title = row.title;
  if (title === undefined || title === null) {
    title = 'Proposal';
  }

  const proposal: Partial<Proposal> = {
    id: row.proposalId,
    title: title,
    status: 'FINALISED',
    onchainId: row.onchainId,
    candidates: [],
    voters: [],
    ballots: 0,
  };
  return { ...proposal, decision: row } as HistoryEntry;
}
