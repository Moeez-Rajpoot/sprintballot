// The in-browser fake database for mock mode. It holds the same sample data as the real seed script
// and is saved in localStorage, so a page reload keeps the state.
import { devAccount } from '../wallet/accounts';
import type { Decision, Item, Role, Sprint } from '../types';
import { MockChain, newChainData, type ChainData } from './mockChain';

export interface DbUser {
  id: string;
  name: string;
  email: string;
  password: string; // saved as plain text: this is only a fake database for demos
  walletAddress: string | null;
  canCreateProjects: boolean;
  pendingCode?: string; // set while the email is not confirmed yet (the mock always uses 123456)
}

export interface DbMember {
  projectId: string;
  userId: string;
  role: Role;
}

export interface DbProject {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface DbProposal {
  id: string;
  projectId: string;
  title: string;
  sprintId: string;
  itemIds: string[];
  maxSelections: number;
  quorum: number;
  startTime: string;
  endTime: string;
  onchainId: number | null;
  createTxHash: string | null;
  finalTxHash: string | null;
  status: 'DRAFT_DB' | 'DRAFT' | 'OPEN' | 'CLOSED' | 'FINALISED' | 'FAILED';
  voterIds: string[];
  createdAt: string;
  decision: Decision | null;
}

export interface DbInvitation {
  token: string;
  id: string;
  projectId: string;
  name: string;
  email: string;
  expiresAt: string;
  used: boolean;
}

// Everything the fake database holds.
export interface MockData {
  users: DbUser[];
  projects: DbProject[];
  members: DbMember[];
  items: Item[];
  sprints: Sprint[];
  proposals: DbProposal[];
  invitations: DbInvitation[];
  mailbox: { to: string; url: string }[];
  chain: ChainData;
}

// The name under which the data is saved in the browser. Change the number to throw away old saved data.
const STORAGE_KEY = 'sprintballot.mock.v4';

// Makes a new unique id.
export function uuid(): string {
  const browserCrypto = (globalThis as any).crypto;
  if (browserCrypto && browserCrypto.randomUUID) {
    return browserCrypto.randomUUID();
  }

  // Older browsers: build an id from random numbers.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const randomDigit = Math.floor(Math.random() * 16);
    if (character === 'x') {
      return randomDigit.toString(16);
    }
    // The "y" position of a version 4 id must be 8, 9, a or b.
    return ((randomDigit & 0x3) | 0x8).toString(16);
  });
}

// The sample project from shared/fixtures/ecommerce.json.
export function seedData(): MockData {
  const now = new Date().toISOString();

  // The Project Manager (the only account that can create projects), with the wallet of Dev account #0.
  const projectManager: DbUser = {
    id: uuid(),
    name: 'Moeez',
    email: 'moeez@example.com',
    password: 'Passw0rd!',
    walletAddress: devAccount(0).address,
    canCreateProjects: true,
  };

  // The team members: Dev accounts #1, #2, #3, #4.
  const teamNames = ['Arjun', 'Ridam', 'Amrit', 'Saeed'];
  const teamMembers: DbUser[] = teamNames.map((name, position) => {
    return {
      id: uuid(),
      name: name,
      email: `${name.toLowerCase()}@example.com`,
      password: 'Passw0rd!',
      walletAddress: devAccount(position + 1).address,
      canCreateProjects: false,
    };
  });

  const project: DbProject = {
    id: uuid(),
    name: 'E-Commerce Application',
    description: 'Example project from the project flow document.',
    createdAt: now,
  };

  // Every backlog item gets its own id.
  const ids = {
    registration: uuid(),
    login: uuid(),
    search: uuid(),
    cart: uuid(),
    payment: uuid(),
    notifications: uuid(),
  };
  type ItemKey = keyof typeof ids;

  // Makes one backlog item. `dependsOn` lists the keys of the items that must be built first.
  function makeItem(key: ItemKey, title: string, storyPoints: number, dependsOn: ItemKey[]): Item {
    return {
      id: ids[key],
      projectId: project.id,
      title: title,
      description: '',
      storyPoints: storyPoints,
      dependsOn: dependsOn.map((dependencyKey) => ids[dependencyKey]),
      createdAt: now,
    };
  }

  // The Project Manager is a member with the manager role, the others are team members.
  const members: DbMember[] = [{ projectId: project.id, userId: projectManager.id, role: 'PROJECT_MANAGER' }];
  for (const teamMember of teamMembers) {
    members.push({ projectId: project.id, userId: teamMember.id, role: 'TEAM_MEMBER' });
  }

  return {
    users: [projectManager, ...teamMembers],
    projects: [project],
    members: members,
    items: [
      makeItem('registration', 'User Registration', 3, []),
      makeItem('login', 'Login', 5, ['registration']),
      makeItem('search', 'Product Search', 5, []),
      makeItem('cart', 'Shopping Cart', 8, ['login']),
      makeItem('payment', 'Payment', 8, ['cart']),
      makeItem('notifications', 'Notifications', 3, []),
    ],
    sprints: [{ id: uuid(), projectId: project.id, name: 'Sprint 1', capacity: 20 }],
    proposals: [],
    invitations: [],
    mailbox: [],
    chain: newChainData(devAccount(0).address),
  };
}

// The store keeps one copy in memory and writes it to localStorage after every change.
let data: MockData | null = null;

// Reads the saved data from the browser, or makes the sample data when nothing is saved.
function load(): MockData {
  try {
    if (typeof window !== 'undefined') {
      const savedText = window.localStorage.getItem(STORAGE_KEY);
      if (savedText) {
        return JSON.parse(savedText) as MockData;
      }
    }
  } catch {
    // Broken or blocked storage: start with the sample data.
  }
  return seedData();
}

export function getDb(): MockData {
  if (!data) {
    data = load();
    saveDb();
  }
  return data;
}

// Writes the data to the browser. Call it after every change.
export function saveDb(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(getDb()));
  } catch {
    // Storage is blocked: ignore.
  }
}

// Throws away everything and starts again with the sample data.
export function resetMock(): void {
  data = seedData();
  saveDb();
}

// The pretend blockchain. It saves the data through saveDb after every transaction.
export function getChain(): MockChain {
  return new MockChain(getDb().chain, saveDb);
}
