'use strict';

const { spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'configuration-test-fixture-only';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/do_not_connect';
const { requireRole } = require('../app_api/middleware/authentication');

function runNode(source, overrides = {}) {
  return spawnSync(process.execPath, ['-e', source], {
    cwd: root,
    env: { ...process.env, ...overrides },
    encoding: 'utf8', timeout: 10000
  });
}

describe('Startup configuration and reusable role guard', () => {
  test('missing signing secret fails app startup clearly before any connection', () => {
    const result = runNode("require('./app')", { JWT_SECRET: '' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('JWT_SECRET is required');
    expect(result.stderr).not.toContain('Mongoose connected');
  });

  test('blank signing secret also fails clearly', () => {
    const result = runNode("require('./app')", { JWT_SECRET: '   ' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('JWT_SECRET is required');
  });

  test('test app import never auto-connects even if MONGODB_URI is supplied', () => {
    const result = runNode("require('./app'); console.log(require('mongoose').connection.readyState)");
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('0');
  });

  test('MONGODB_URI has precedence over legacy DB_HOST', () => {
    const result = runNode("console.log(require('./app_api/config/environment').databaseUri)", {
      MONGODB_URI: 'mongodb://127.0.0.1:1/isolated_config_only', DB_HOST: 'unused.example'
    });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('mongodb://127.0.0.1:1/isolated_config_only');
  });

  test('legacy DB_HOST/travlr fallback is preserved without connecting', () => {
    const result = runNode("console.log(require('./app_api/config/environment').databaseUri)", { MONGODB_URI: '', DB_HOST: '127.0.0.1' });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('mongodb://127.0.0.1/travlr');
  });

  test('requireRole fails fast for unknown or absent configured roles', () => {
    expect(() => requireRole('owner')).toThrow('known application roles');
    expect(() => requireRole()).toThrow('known application roles');
  });

  test('requireRole returns a single JSON401 and does not call next without authentication', () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    const next = jest.fn();
    requireRole('admin')({}, res, next);
    expect(res.status).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });

  test('requireRole can be reused for both known roles', () => {
    const next = jest.fn();
    const res = { status: jest.fn(), json: jest.fn() };
    const guard = requireRole('customer', 'admin');
    guard({ auth: { role: 'customer' } }, res, next);
    guard({ auth: { role: 'admin' } }, res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(res.status).not.toHaveBeenCalled();
  });
});
