'use strict';

const net = require('net');
const { assertDemoDatabase, assertPortAvailable, DEMO_ACCOUNTS } = require('../scripts/reservations-demo');

const name = 'cs499_demo_1234567890abcdef1234567890abcdef';
const uri = `mongodb://127.0.0.1:47123/${name}?replicaSet=demo`;
const connection = () => ({ name, host: '127.0.0.1', port: 47123, getClient: () => ({ s: { url: uri } }) });

describe('disposable reservation demo safeguards', () => {
  test('accepts only the exact generated disposable instance', () => {
    expect(() => assertDemoDatabase(connection(), uri, name)).not.toThrow();
  });
  test.each([
    ['normal database name', uri.replace(name, 'travlr'), 'travlr'],
    ['external host', uri.replace('127.0.0.1', 'db.example.com'), name],
    ['embedded credentials', uri.replace('127.0.0.1', 'user:password@127.0.0.1'), name],
    ['missing replica-set marker', uri.split('?')[0], name],
    ['wrong URI database', uri.replace(name, 'other_database'), name],
    ['missing port', uri.replace(':47123', ''), name]
  ])('rejects %s before data initialization', (label, candidate, databaseName) => {
    expect(() => assertDemoDatabase(connection(), candidate, databaseName)).toThrow();
  });
  test.each(['name', 'host', 'port', 'client'])('rejects a mismatched connection %s', field => {
    const candidate = connection();
    if (field === 'name') candidate.name = 'travlr';
    if (field === 'host') candidate.host = 'localhost';
    if (field === 'port') candidate.port = 27017;
    if (field === 'client') candidate.getClient = () => ({ s: { url: 'mongodb://127.0.0.1/travlr' } });
    expect(() => assertDemoDatabase(candidate, uri, name)).toThrow();
  });
  test('rejects an already occupied server port instead of starting another app', async () => {
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, resolve));
    try {
      await expect(assertPortAvailable(server.address().port)).rejects.toThrow('already in use');
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
  test('public fixture accounts are explicit, frozen, and do not reuse the course account', () => {
    expect(Object.isFrozen(DEMO_ACCOUNTS)).toBe(true);
    expect(DEMO_ACCOUNTS).toHaveLength(3);
    expect(DEMO_ACCOUNTS.map(account => account.role)).toEqual(['customer', 'customer', 'admin']);
    for (const account of DEMO_ACCOUNTS) {
      expect(Object.isFrozen(account)).toBe(true);
      expect(account.email).toMatch(/-demo@example\.com$/);
      expect(account.password.length).toBeGreaterThanOrEqual(8);
    }
  });
});
