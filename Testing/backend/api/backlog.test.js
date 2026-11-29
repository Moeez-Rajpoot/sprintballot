// API workflow tests: the backlog (items, dependencies) and sprints.
// The Project Manager builds the backlog. The rules: story points are whole numbers from 1 to 100,
// and an item cannot depend on itself or create a circle (A needs B, and B needs A).

import { startServer, stopServer, request, createAccount, createProject, createItem } from '../helpers.js';

beforeAll(startServer);
afterAll(stopServer);

// A manager with a new project. Every test gets its own, so they never disturb each other.
async function newProject() {
  const manager = await createAccount();
  const project = await createProject(manager.token);
  return { manager, project };
}

describe('backlog', () => {
  it('adds, changes and deletes an item, and refuses bad story points', async () => {
    const { manager, project } = await newProject();
    const token = manager.token;

    // Add
    const created = await request('POST', `/projects/${project.id}/items`, { token, body: { title: 'User login', storyPoints: 5 } });
    expect(created.status).toBe(201);

    // Bad story points are refused
    for (const badPoints of [0, -3, 101, 2.5, '5']) {
      const answer = await request('POST', `/projects/${project.id}/items`, { token, body: { title: 'Bad points', storyPoints: badPoints } });
      expect(answer.status).toBe(400);
    }

    // Change
    const changed = await request('PATCH', `/items/${created.body.id}`, { token, body: { title: 'New title', storyPoints: 8 } });
    expect(changed.body.storyPoints).toBe(8);

    // Delete (204 = done), and the list is empty again
    const deleted = await request('DELETE', `/items/${created.body.id}`, { token });
    const list = await request('GET', `/projects/${project.id}/items`, { token });
    expect(deleted.status).toBe(204);
    expect(list.body).toEqual([]);
  });

  it('saves dependencies, and refuses self-dependencies and circles', async () => {
    const { manager, project } = await newProject();
    const token = manager.token;
    const itemA = await createItem(token, project.id, 'A');
    const itemB = await createItem(token, project.id, 'B');

    // B needs A first
    const saved = await request('PUT', `/items/${itemB.id}/dependencies`, { token, body: { dependsOn: [itemA.id] } });
    expect(saved.body.dependsOn).toEqual([itemA.id]);

    // An item cannot need itself
    const self = await request('PUT', `/items/${itemA.id}/dependencies`, { token, body: { dependsOn: [itemA.id] } });
    expect(self.body.error.code).toBe('SELF_DEPENDENCY');

    // A circle: B already needs A, so A cannot need B
    const circle = await request('PUT', `/items/${itemA.id}/dependencies`, { token, body: { dependsOn: [itemB.id] } });
    expect(circle.status).toBe(400);
    expect(circle.body.error.code).toBe('DEPENDENCY_CYCLE');
  });

  it('creates a sprint, refuses a bad capacity and changes the capacity', async () => {
    const { manager, project } = await newProject();
    const token = manager.token;

    const sprint = await request('POST', `/projects/${project.id}/sprints`, { token, body: { name: 'Sprint 1', capacity: 20 } });
    expect(sprint.status).toBe(201);

    for (const badCapacity of [0, -5, 2.5]) {
      const answer = await request('POST', `/projects/${project.id}/sprints`, { token, body: { name: 'Bad sprint', capacity: badCapacity } });
      expect(answer.status).toBe(400);
    }

    const changed = await request('PATCH', `/sprints/${sprint.body.id}`, { token, body: { capacity: 30 } });
    expect(changed.body.capacity).toBe(30);
  });
});
