import { afterAll, describe, expect, it } from 'vitest';
import { makeApp, request, shutdown } from './helpers/world';

const app = makeApp();
afterAll(shutdown);

describe('health, config and plumbing', () => {
  it('GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /api/config has the four documented fields', async () => {
    const res = await request(app).get('/api/config');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['chainId', 'contractAddress', 'devWalletEnabled', 'rpcUrl']);
    expect(res.body.chainId).toBe(31337);
    expect(res.body.devWalletEnabled).toBe(true);
  });

  it('devWalletEnabled follows DEV_WALLET, and CONTRACT_ADDRESS overrides the deployment file', async () => {
    process.env.DEV_WALLET = 'false';
    process.env.CONTRACT_ADDRESS = '0x00000000000000000000000000000000000000AA';
    const res = await request(app).get('/api/config');
    expect(res.body.devWalletEnabled).toBe(false);
    expect(res.body.contractAddress).toBe('0x00000000000000000000000000000000000000AA');
    process.env.DEV_WALLET = 'true';
    delete process.env.CONTRACT_ADDRESS;
  });

  it('CORS allows the front end origin', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:3000');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });

  it('unknown routes return the standard error shape (401 without a login, 404 with one)', async () => {
    const anonymous = await request(app).get('/api/nothing-here');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toEqual({ error: { code: 'UNAUTHORIZED', message: expect.any(String) } });
    const outside = await request(app).get('/nothing-here');
    expect(outside.status).toBe(404);
    expect(outside.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
  });

  it('the dev mailbox is hidden in production', async () => {
    process.env.NODE_ENV = 'production';
    try {
      expect((await request(app).get('/api/dev/mailbox')).status).toBe(404);
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });
});
