// Demo data: npm run seed. Safe to run again: it only creates what is missing.
// Team members get the well-known Hardhat test wallets #1..#4 (public addresses, no private keys here).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAddress } from 'ethers';
import { runMigrations } from './migrate';
import { closePool, query } from './db';
import { hashPassword } from './lib/passwords';
import * as backlog from './repos/backlog';
import * as projects from './repos/projects';
import * as users from './repos/users';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_FILE = path.resolve(thisFolder, '../../shared/fixtures/ecommerce.json');

const PASSWORD = 'Passw0rd!'; // the same password for every demo account
const PROJECT_NAME = 'E-Commerce Application';

// Hardhat test account #0. It is also the Project Manager of the smart contract.
const PM_WALLET = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

const PM = { name: 'Moeez', email: 'moeez@example.com' };

const TEAM = [
  { name: 'Arjun', email: 'arjun@example.com', wallet: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' }, // Hardhat account #1
  { name: 'Ridam', email: 'ridam@example.com', wallet: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC' }, // account #2
  { name: 'Amrit', email: 'amrit@example.com', wallet: '0x90F79bf6EB2c4f870365E785982E1f101E93b906' }, // account #3
  { name: 'Saeed', email: 'saeed@example.com', wallet: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65' }, // account #4
];

// Creates a demo account, or brings an existing one up to date (name, permission).
// Only the Project Manager account may create projects (`canCreate`); the team members are plain team members.
async function ensureUser(name: string, email: string, canCreate: boolean) {
  const user = await users.findUserByEmail(email);

  // No account yet: create it.
  if (!user) {
    const passwordHash = await hashPassword(PASSWORD);
    return users.createUser({ name: name, email: email, passwordHash: passwordHash, canCreateProjects: canCreate });
  }

  // Account exists: update name and permissions if needed.
  if (user.name !== name) {
    await users.setName(user.id, name);
  }
  if (user.can_create_projects !== canCreate) {
    await users.setCanCreateProjects(user.id, canCreate);
  }
  return { ...user, name: name, can_create_projects: canCreate };
}

// Adds the user to the project, unless they are already a member.
async function ensureMember(projectId: string, userId: string, role: projects.Role) {
  const currentRole = await projects.getRole(projectId, userId);
  if (!currentRole) {
    await projects.addMember(projectId, userId, role);
  }
}

// The shape of the example project file (shared/fixtures/ecommerce.json).
interface ProjectFixture {
  capacity: number;
  items: { id: string; title: string; storyPoints: number; dependsOn: string[] }[];
}

export async function seed() {
  await runMigrations();
  const fixture = JSON.parse(readFileSync(FIXTURE_FILE, 'utf8')) as ProjectFixture;

  // ---- The Project Manager and the demo project ----

  const pm = await ensureUser(PM.name, PM.email, true);

  // Find the demo project of this Project Manager, or create it.
  const foundProjects = await query<{ id: string }>(
    `SELECT p.id FROM projects p JOIN project_members m ON m.project_id = p.id
     WHERE p.name = $1 AND m.user_id = $2 AND m.role = 'PROJECT_MANAGER'`,
    [PROJECT_NAME, pm.id],
  );

  let projectId: string;
  if (foundProjects.length > 0) {
    projectId = foundProjects[0].id;
  } else {
    const newProject = await projects.createProject({
      name: PROJECT_NAME,
      description: 'Example project from the SprintBallot flow document.',
    });
    projectId = newProject.id;
  }
  await ensureMember(projectId, pm.id, 'PROJECT_MANAGER');

  // The Project Manager votes too, so the demo Project Manager is linked to the contract's Project Manager
  // wallet (account #0), which the Dev wallet can sign for. An older seed may have left another wallet on this account.
  const pmWalletIsCorrect = pm.wallet_address && getAddress(pm.wallet_address) === getAddress(PM_WALLET);
  if (!pmWalletIsCorrect) {
    await users.setWallet(pm.id, getAddress(PM_WALLET));
  }

  // ---- Backlog items (matched by title) and their dependencies ----

  const existingItems = await backlog.listItems(projectId);

  // The fixture gives every item its own id. We need to know which real database id belongs to which fixture id.
  const databaseIdOfFixtureId = new Map<string, string>();
  for (const fixtureItem of fixture.items) {
    let item = existingItems.find((existingItem) => existingItem.title === fixtureItem.title);
    if (!item) {
      item = await backlog.createItem(projectId, {
        title: fixtureItem.title,
        description: '',
        storyPoints: fixtureItem.storyPoints,
      });
    }
    databaseIdOfFixtureId.set(fixtureItem.id, item.id);
  }

  // Now that every item exists, set what each one depends on.
  for (const fixtureItem of fixture.items) {
    const itemId = databaseIdOfFixtureId.get(fixtureItem.id)!;
    const dependsOn = fixtureItem.dependsOn.map((fixtureId) => databaseIdOfFixtureId.get(fixtureId)!);
    await backlog.replaceDependencies(itemId, dependsOn);
  }

  // ---- Sprint 1 ----

  const sprints = await backlog.listSprints(projectId);
  const sprintExists = sprints.some((sprint) => sprint.name === 'Sprint 1');
  if (!sprintExists) {
    await backlog.createSprint(projectId, { name: 'Sprint 1', capacity: fixture.capacity });
  }

  // ---- Team members, with their wallets already linked ----

  for (const member of TEAM) {
    const user = await ensureUser(member.name, member.email, false);
    if (!user.wallet_address) {
      await users.setWallet(user.id, getAddress(member.wallet));
    }
    await ensureMember(projectId, user.id, 'TEAM_MEMBER');
  }

  return projectId;
}

// When this file is started directly (npm run seed), run the seed and print the result.
const startedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (startedDirectly) {
  seed()
    .then(() => {
      console.log(`Seeded "${PROJECT_NAME}". Log in as ${PM.email} or ${TEAM[0].email} (password: ${PASSWORD}).`);
    })
    .catch((err) => {
      console.error('Seed failed:', err.message);
      process.exitCode = 1;
    })
    .finally(closePool);
}
