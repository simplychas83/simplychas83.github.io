'use strict';

// Set fixtures BEFORE importing the app. Never load or connect to the user's travlr DB.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-integration-fixture-secret-not-for-real-use';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_here';

const mongoose = require('mongoose');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { spawn } = require('child_process');
const path = require('path');
const app = require('../app');
const User = require('../app_api/models/user');
const Trip = require('../app_api/models/travlr');

const secret = process.env.JWT_SECRET;
const account = { name: 'Test Customer', email: 'customer@example.com', password: 'fixturePassword8' };
const tripData = {
  code: 'GALR210214', name: 'Gale Reef', length: '4 nights / 5 days',
  start: '2021-02-14T08:00:00Z', resort: 'Emerald Bay, 3 stars',
  perPerson: '799.00', image: 'reef1.jpg', description: '<p>Safe first paragraph.</p><p>Safe second paragraph.</p>'
};
let memoryServer;
let isolatedUri;
let customerToken;
let adminToken;

function assertIsolatedDatabase() {
  // Any destructive fixture cleanup is guarded by the exact ephemeral connection URI.
  if (!memoryServer || isolatedUri !== memoryServer.getUri('travlr_security_tests') ||
      mongoose.connection.name !== 'travlr_security_tests' ||
      mongoose.connection.port !== memoryServer.instanceInfo.port) {
    throw new Error('Refusing test fixture cleanup outside the isolated memory database.');
  }
}

async function snapshot() {
  assertIsolatedDatabase();
  return JSON.stringify({
    trips: await Trip.find({}).sort({ _id: 1 }).lean(),
    users: await User.find({}).sort({ _id: 1 }).lean()
  });
}

function assertJsonError(response, status) {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(/application\/json/);
  expect(typeof response.body.message).toBe('string');
  expect(response.body.message.length).toBeGreaterThan(0);
  expect(response.body).not.toHaveProperty('stack');
}

async function assertDeniedBothWrites(header, status) {
  const before = await snapshot();
  for (const [method, endpoint] of [['post', '/api/trips'], ['put', `/api/trips/${tripData.code}`]]) {
    let operation = request(app)[method](endpoint);
    if (header !== undefined) operation = operation.set('Authorization', header);
    const response = await operation.send({ ...tripData, name: 'Unauthorized mutation' });
    assertJsonError(response, status);
    expect(await snapshot()).toBe(before);
  }
}

function runAdminCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '../scripts/set-admin.js'), ...args], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, NODE_ENV: 'test', JWT_SECRET: secret, MONGODB_URI: isolatedUri },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

beforeAll(async () => {
  expect(mongoose.connection.readyState).toBe(0); // App import did not auto-connect.
  memoryServer = await MongoMemoryServer.create();
  isolatedUri = memoryServer.getUri('travlr_security_tests');
  await mongoose.connect(isolatedUri);
  await Promise.all([User.init(), Trip.init()]);
  // Turn buffering off only after model initialization so deliberate disconnect errors are immediate.
  mongoose.set('bufferCommands', false);
});

beforeEach(async () => {
  assertIsolatedDatabase();
  await Promise.all([User.deleteMany({}), Trip.deleteMany({})]);
  const customer = new User({ name: account.name, email: account.email, role: 'customer' });
  customer.setPassword(account.password);
  await customer.save();
  const admin = new User({ name: 'Fixture Admin', email: 'admin@example.com', role: 'admin' });
  admin.setPassword('fixtureAdminPassword8');
  await admin.save();
  customerToken = customer.generateJWT();
  adminToken = admin.generateJWT();
  await Trip.create(tripData);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

describe('Public registration and login', () => {
  test('registration always creates a customer and responds with {token}, even when admin and internal fields are supplied', async () => {
    const suppliedId = new mongoose.Types.ObjectId();
    const response = await request(app).post('/api/register').send({
      name: '  New Customer  ', email: '  NEW@EXAMPLE.COM  ', password: 'newPassword8',
      role: 'admin', _id: suppliedId.toString(), hash: 'attacker-hash', salt: 'attacker-salt', extra: 'ignored'
    });
    expect(response.status).toBe(200);
    expect(Object.keys(response.body)).toEqual(['token']);
    const claims = jwt.verify(response.body.token, secret, { algorithms: ['HS256'] });
    expect(claims.role).toBe('customer');
    expect(claims.exp - claims.iat).toBe(3600);
    const saved = await User.findOne({ email: 'new@example.com' });
    expect(saved.name).toBe('New Customer');
    expect(saved.role).toBe('customer');
    expect(saved._id.toString()).not.toBe(suppliedId.toString());
    expect(saved.hash).not.toBe('attacker-hash');
    expect(saved.toObject()).not.toHaveProperty('password');
    expect(saved.toObject()).not.toHaveProperty('extra');
    expect(saved.validPassword('newPassword8')).toBe(true);
    await assertDeniedBothWrites(`Bearer ${response.body.token}`, 403);
  });

  test('login returns {token} with normalized email and the current customer role', async () => {
    const response = await request(app).post('/api/login').send({ email: '  CUSTOMER@EXAMPLE.COM ', password: account.password });
    expect(response.status).toBe(200);
    expect(Object.keys(response.body)).toEqual(['token']);
    expect(jwt.verify(response.body.token, secret).role).toBe('customer');
  });

  test('admin login returns an HS256 role-bearing JWT that permits a server write', async () => {
    const response = await request(app).post('/api/login').send({ email: 'admin@example.com', password: 'fixtureAdminPassword8' });
    expect(response.status).toBe(200);
    expect(jwt.decode(response.body.token, { complete: true }).header.alg).toBe('HS256');
    expect(jwt.verify(response.body.token, secret).role).toBe('admin');
    const created = await request(app).post('/api/trips').set('Authorization', `Bearer ${response.body.token}`).send({ ...tripData, code: 'ADMIN2021' });
    expect(created.status).toBe(201);
  });

  test('duplicate normalized email returns JSON409 and changes no records', async () => {
    const before = await snapshot();
    const response = await request(app).post('/api/register').send({ ...account, email: 'CUSTOMER@EXAMPLE.COM' });
    assertJsonError(response, 409);
    expect(await snapshot()).toBe(before);
  });

  test.each([
    ['missing name', { name: undefined }], ['empty name', { name: ' ' }],
    ['long name', { name: 'a'.repeat(101) }], ['HTML name', { name: '<b>Admin</b>' }],
    ['invalid email', { email: 'not-an-email' }], ['object email', { email: { $ne: null } }],
    ['long email', { email: `${'x'.repeat(250)}@example.com` }],
    ['short password', { password: 'short' }], ['missing password', { password: undefined }],
    ['object password', { password: { $ne: null } }], ['long password', { password: 'x'.repeat(257) }]
  ])('registration rejects %s without database changes', async (label, invalid) => {
    const before = await snapshot();
    const response = await request(app).post('/api/register').send({ ...account, email: 'new@example.com', ...invalid });
    assertJsonError(response, 400);
    expect(response.body.errors).toBeDefined();
    expect(await snapshot()).toBe(before);
  });

  test.each([
    ['wrong password', { email: account.email, password: 'wrongPassword' }, 401],
    ['unknown email', { email: 'missing@example.com', password: account.password }, 401],
    ['missing password', { email: account.email }, 400],
    ['object email', { email: { $ne: null }, password: account.password }, 400],
    ['empty password', { email: account.email, password: '' }, 400]
  ])('login rejects %s without database changes', async (label, credentials, status) => {
    const before = await snapshot();
    assertJsonError(await request(app).post('/api/login').send(credentials), status);
    expect(await snapshot()).toBe(before);
  });

  test('legacy roleless user with original PBKDF2 hash and short password can still log in as customer', async () => {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync('old', salt, 1000, 64, 'sha512').toString('hex');
    await User.collection.insertOne({ name: 'Legacy User', email: 'legacy@example.com', hash, salt });
    const before = await snapshot();
    const response = await request(app).post('/api/login').send({ email: 'legacy@example.com', password: 'old' });
    expect(response.status).toBe(200);
    expect(jwt.verify(response.body.token, secret).role).toBe('customer');
    expect(await snapshot()).toBe(before); // Login does not silently migrate stored records.
    await assertDeniedBothWrites(`Bearer ${response.body.token}`, 403);
  });

  test('legacy mixed-case email remains usable and cannot be registered a second time', async () => {
    await User.collection.updateOne({ email: account.email }, { $set: { email: 'Customer@Example.COM' } });
    const before = await snapshot();
    const response = await request(app).post('/api/login').send({ email: account.email, password: account.password });
    expect(response.status).toBe(200);
    assertJsonError(await request(app).post('/api/register').send(account), 409);
    expect(await snapshot()).toBe(before);
  });

  test('email regex metacharacters are escaped and cannot match a different account', async () => {
    const before = await snapshot();
    const response = await request(app).post('/api/login').send({ email: 'cust.*@example.com', password: account.password });
    assertJsonError(response, 401);
    expect(await snapshot()).toBe(before);
  });

  test('unknown stored role never produces an admin claim', async () => {
    await User.collection.updateOne({ email: account.email }, { $set: { role: 'superadmin' } });
    const response = await request(app).post('/api/login').send({ email: account.email, password: account.password });
    expect(response.status).toBe(200);
    expect(jwt.verify(response.body.token, secret).role).toBe('customer');
    await assertDeniedBothWrites(`Bearer ${response.body.token}`, 403);
  });

  test('user role schema only accepts customer/admin and defaults to customer', async () => {
    expect(new User({ email: 'default@example.com', name: 'Default' }).role).toBe('customer');
    const unknown = new User({ email: 'unknown@example.com', name: 'Unknown', role: 'owner' });
    await expect(unknown.validate()).rejects.toMatchObject({ name: 'ValidationError' });
  });
});

describe('JWT authentication and least-privilege write authorization', () => {
  test.each([
    ['missing header', () => undefined], ['empty header', () => ''], ['Bearer without token', () => 'Bearer'],
    ['wrong scheme', () => `Basic ${adminToken}`], ['lowercase bearer', () => `bearer ${adminToken}`],
    ['double space', () => `Bearer  ${adminToken}`], ['extra part', () => `Bearer ${adminToken} extra`],
    ['not a JWT', () => 'Bearer invalid'],
    ['wrong signature', () => `Bearer ${jwt.sign({ role: 'admin' }, 'different-secret', { expiresIn: '1h' })}`],
    ['expired JWT', () => `Bearer ${jwt.sign({ role: 'admin' }, secret, { expiresIn: -1 })}`],
    ['HS384 algorithm', () => `Bearer ${jwt.sign({ role: 'admin' }, secret, { algorithm: 'HS384', expiresIn: '1h' })}`],
    ['HS512 algorithm', () => `Bearer ${jwt.sign({ role: 'admin' }, secret, { algorithm: 'HS512', expiresIn: '1h' })}`],
    ['unsigned token', () => `Bearer ${jwt.sign({ role: 'admin' }, '', { algorithm: 'none', expiresIn: '1h' })}`],
    ['JWT without expiration', () => `Bearer ${jwt.sign({ role: 'admin' }, secret)}`],
    ['JWT not yet valid', () => `Bearer ${jwt.sign({ role: 'admin' }, secret, { notBefore: '1h', expiresIn: '2h' })}`],
    ['tampered role claim', () => {
      const pieces = customerToken.split('.');
      const payload = JSON.parse(Buffer.from(pieces[1], 'base64url').toString());
      payload.role = 'admin';
      pieces[1] = Buffer.from(JSON.stringify(payload)).toString('base64url');
      return `Bearer ${pieces.join('.')}`;
    }]
  ])('%s rejects both POST and PUT with JSON401 and does not reach writes', async (label, header) => {
    await assertDeniedBothWrites(header(), 401);
  });

  test('customer JWT rejects both write endpoints with JSON403', async () => {
    await assertDeniedBothWrites(`Bearer ${customerToken}`, 403);
  });

  test('legacy roleless JWT defaults to customer and rejects both writes with JSON403', async () => {
    const token = jwt.sign({ email: account.email }, secret, { expiresIn: '1h' });
    await assertDeniedBothWrites(`Bearer ${token}`, 403);
  });

  test.each(['owner', 'ADMIN', '', null, 1, ['admin']].map(role => [role]))('unknown role %p is denied with JSON403', async role => {
    const token = jwt.sign({ role }, secret, { expiresIn: '1h' });
    await assertDeniedBothWrites(`Bearer ${token}`, 403);
  });

  test('body.role cannot escalate a customer and no public promotion endpoint exists', async () => {
    const before = await snapshot();
    assertJsonError(await request(app).post('/api/admin').set('Authorization', `Bearer ${customerToken}`).send({ role: 'admin' }), 404);
    assertJsonError(await request(app).put(`/api/users/${account.email}`).set('Authorization', `Bearer ${customerToken}`).send({ role: 'admin' }), 404);
    const response = await request(app).post('/api/trips').set('Authorization', `Bearer ${customerToken}`).send({ ...tripData, role: 'admin' });
    assertJsonError(response, 403);
    expect(await snapshot()).toBe(before);
  });
});

describe('Public reads and admin trip CRUD', () => {
  test('GET collection is public and preserves formatted String prices and paragraph HTML', async () => {
    const response = await request(app).get('/api/trips');
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body[0].perPerson).toBe('799.00');
    expect(response.body[0].description).toBe(tripData.description);
  });

  test('empty collection is JSON200 []', async () => {
    assertIsolatedDatabase();
    await Trip.deleteMany({});
    const response = await request(app).get('/api/trips');
    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  test('single GET deliberately returns a one-element Trip array without authentication', async () => {
    const response = await request(app).get(`/api/trips/${tripData.code}`);
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].code).toBe(tripData.code);
  });

  test('missing trip GET returns JSON404, not []', async () => {
    assertJsonError(await request(app).get('/api/trips/MISSING'), 404);
  });

  test('admin POST persists only whitelisted fields and returns the created trip', async () => {
    const response = await request(app).post('/api/trips').set('Authorization', `Bearer ${adminToken}`).send({
      ...tripData, code: 'NEW2021', role: 'admin', extra: 'ignore me', __v: 900,
      _id: new mongoose.Types.ObjectId().toString(), $set: { perPerson: '0' }
    });
    expect(response.status).toBe(201);
    expect(response.body.code).toBe('NEW2021');
    expect(response.body.perPerson).toBe('799.00');
    const saved = await Trip.findOne({ code: 'NEW2021' }).lean();
    expect(saved).not.toHaveProperty('role');
    expect(saved).not.toHaveProperty('extra');
    expect(saved.__v).toBe(0);
    expect(await Trip.countDocuments()).toBe(2);
  });

  test('admin PUT returns the actual updated record, preserves String price, and does not persist extra fields', async () => {
    const old = await Trip.findOne({ code: tripData.code });
    const response = await request(app).put(`/api/trips/${tripData.code}`).set('Authorization', `Bearer ${adminToken}`).send({
      ...tripData, name: 'Updated Reef', perPerson: '1234.50', role: 'admin', extra: true,
      _id: new mongoose.Types.ObjectId().toString(), $unset: { name: '' }
    });
    expect(response.status).toBe(200);
    expect(response.body.name).toBe('Updated Reef');
    expect(response.body.perPerson).toBe('1234.50');
    const saved = await Trip.findOne({ code: tripData.code }).lean();
    expect(saved.name).toBe('Updated Reef');
    expect(saved._id.toString()).toBe(old._id.toString());
    expect(saved).not.toHaveProperty('extra');
    expect(saved).not.toHaveProperty('role');
    expect(await Trip.countDocuments()).toBe(1);
  });

  test('admin PUT can change the code and date-only values are valid', async () => {
    const response = await request(app).put(`/api/trips/${tripData.code}`).set('Authorization', `Bearer ${adminToken}`).send({ ...tripData, code: 'RENAMED2021', start: '2021-06-21' });
    expect(response.status).toBe(200);
    expect(response.body.start).toBe('2021-06-21T00:00:00.000Z');
    assertJsonError(await request(app).get(`/api/trips/${tripData.code}`), 404);
    expect((await request(app).get('/api/trips/RENAMED2021')).body[0].code).toBe('RENAMED2021');
  });

  test('missing trip PUT is JSON404 and never upserts a new record', async () => {
    const before = await snapshot();
    assertJsonError(await request(app).put('/api/trips/MISSING').set('Authorization', `Bearer ${adminToken}`).send(tripData), 404);
    expect(await snapshot()).toBe(before);
  });

  test('description sanitization retains minimal safe formatting and removes scripts, events, links, styles, and images', async () => {
    const response = await request(app).post('/api/trips').set('Authorization', `Bearer ${adminToken}`).send({
      ...tripData, code: 'HTML2021', description: '<p onclick="attack()" style="color:red">Safe <strong>bold</strong>.</p><script>attack()</script><p><em>Next</em><img src=x onerror="attack()"><a href="javascript:attack()">link text</a></p>'
    });
    expect(response.status).toBe(201);
    expect(response.body.description).toBe('<p>Safe <strong>bold</strong>.</p><p><em>Next</em>link text</p>');
    expect((await Trip.findOne({ code: 'HTML2021' })).description).toBe(response.body.description);
  });

  test.each(['0.01', '799', '799.0', '799.00', '0001.50'])('positive decimal string %s remains a string without losing formatting', async price => {
    const response = await request(app).post('/api/trips').set('Authorization', `Bearer ${adminToken}`).send({ ...tripData, code: 'PRICE2021', perPerson: price });
    expect(response.status).toBe(201);
    expect(response.body.perPerson).toBe(price);
    expect((await Trip.findOne({ code: 'PRICE2021' })).perPerson).toBe(price);
  });
});

describe('Trip validation rejects input before database writes', () => {
  test.each([
    ['missing code', { code: undefined }, 'code'], ['blank name', { name: ' ' }, 'name'],
    ['object name', { name: { $ne: null } }, 'name'], ['long name', { name: 'n'.repeat(121) }, 'name'],
    ['long code', { code: 'A'.repeat(33) }, 'code'], ['unsafe code', { code: '../bad' }, 'code'],
    ['missing length', { length: undefined }, 'length'], ['long length', { length: 'x'.repeat(81) }, 'length'],
    ['missing resort', { resort: undefined }, 'resort'], ['long resort', { resort: 'x'.repeat(161) }, 'resort'],
    ['HTML name', { name: '<script>attack()</script>' }, 'name'], ['control character', { resort: 'bad\u0000name' }, 'resort'],
    ['negative price', { perPerson: '-1.00' }, 'perPerson'], ['zero price', { perPerson: '0.00' }, 'perPerson'],
    ['too many decimals', { perPerson: '1.001' }, 'perPerson'], ['numeric price', { perPerson: 799 }, 'perPerson'],
    ['currency marker', { perPerson: '$799.00' }, 'perPerson'], ['scientific notation', { perPerson: '1e3' }, 'perPerson'],
    ['huge price', { perPerson: '10000000.00' }, 'perPerson'], ['partial price', { perPerson: '12.' }, 'perPerson'],
    ['invalid date', { start: 'not-a-date' }, 'start'], ['normalized invalid calendar day', { start: '2021-02-30' }, 'start'],
    ['non-leap date', { start: '2021-02-29T08:00:00Z' }, 'start'], ['invalid time', { start: '2021-01-01T25:00:00Z' }, 'start'],
    ['numeric date', { start: 1613289600000 }, 'start'], ['short date', { start: '2021-2-1' }, 'start'],
    ['image traversal', { image: '../reef1.jpg' }, 'image'], ['backslash image', { image: 'folder\\reef1.jpg' }, 'image'],
    ['image URL', { image: 'https://example.com/reef.jpg' }, 'image'], ['encoded traversal', { image: '%2e%2e%2freef.jpg' }, 'image'],
    ['unsafe extension', { image: 'attack.svg' }, 'image'], ['double extension', { image: 'reef.php.jpg' }, 'image'],
    ['long image', { image: `${'a'.repeat(121)}.jpg` }, 'image'],
    ['empty description', { description: ' ' }, 'description'], ['oversized description', { description: 'x'.repeat(10001) }, 'description'],
    ['only malicious HTML', { description: '<script>attack()</script>' }, 'description']
  ])('%s returns JSON400 for POST and PUT and leaves all records unchanged', async (label, invalid, field) => {
    const before = await snapshot();
    for (const [method, endpoint] of [['post', '/api/trips'], ['put', `/api/trips/${tripData.code}`]]) {
      const response = await request(app)[method](endpoint).set('Authorization', `Bearer ${adminToken}`).send({ ...tripData, ...invalid });
      assertJsonError(response, 400);
      expect(response.body.errors).toHaveProperty(field);
      expect(await snapshot()).toBe(before);
    }
  });

  test('PUT requires all fields rather than accidentally overwriting with undefined', async () => {
    const before = await snapshot();
    assertJsonError(await request(app).put(`/api/trips/${tripData.code}`).set('Authorization', `Bearer ${adminToken}`).send({ name: 'Partial' }), 400);
    expect(await snapshot()).toBe(before);
  });

  test('array request body is rejected as JSON400 without database changes', async () => {
    const before = await snapshot();
    assertJsonError(await request(app).post('/api/trips').set('Authorization', `Bearer ${adminToken}`).send([tripData]), 400);
    expect(await snapshot()).toBe(before);
  });

  test('invalid route codes are rejected with JSON400 for reads and authorized writes', async () => {
    const before = await snapshot();
    assertJsonError(await request(app).get('/api/trips/%24bad'), 400);
    assertJsonError(await request(app).put('/api/trips/%24bad').set('Authorization', `Bearer ${adminToken}`).send(tripData), 400);
    expect(await snapshot()).toBe(before);
  });
});

describe('Predictable JSON API errors and customer HTML errors', () => {
  test('malformed JSON returns JSON400 with CORS headers and no database change', async () => {
    const before = await snapshot();
    const response = await request(app).post('/api/register').set('Content-Type', 'application/json').send('{"email":');
    assertJsonError(response, 400);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:4200');
    expect(await snapshot()).toBe(before);
  });

  test('oversized JSON returns JSON413 without changes', async () => {
    const before = await snapshot();
    assertJsonError(await request(app).post('/api/trips').set('Authorization', `Bearer ${adminToken}`).send({ ...tripData, description: 'x'.repeat(40000) }), 413);
    expect(await snapshot()).toBe(before);
  });

  test('malformed URL encoding returns a JSON400 rather than HTML', async () => {
    assertJsonError(await request(app).get('/api/trips/%E0%A4%A'), 400);
  });

  test.each([['get', '/api/not-found'], ['get', '/api'], ['delete', `/api/trips/${tripData.code}`]])('unknown API route %s %s returns JSON404', async (method, endpoint) => {
    const before = await snapshot();
    assertJsonError(await request(app)[method](endpoint), 404);
    expect(await snapshot()).toBe(before);
  });

  test('customer-facing unknown route still returns an HTML error page', async () => {
    const response = await request(app).get('/not-a-customer-page');
    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(/text\/html/);
  });

  test('Angular CORS preflight is handled without requiring a token', async () => {
    const response = await request(app).options('/api/trips');
    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-headers']).toContain('Authorization');
    expect(response.headers['access-control-allow-methods']).toContain('PUT');
  });

  test('real disconnected-database errors for all controller operations return JSON500 and do not change records', async () => {
    const before = await snapshot();
    await mongoose.disconnect(); // Deliberately create a real DB failure, not a mocked query result.
    try {
      for (const [method, endpoint, body] of [
        ['get', '/api/trips', undefined], ['get', `/api/trips/${tripData.code}`, undefined],
        ['post', '/api/trips', { ...tripData, code: 'DBFAIL' }],
        ['put', `/api/trips/${tripData.code}`, { ...tripData, name: 'Not saved' }],
        ['post', '/api/register', { ...account, email: 'dbfailure@example.com' }],
        ['post', '/api/login', { email: account.email, password: account.password }]
      ]) {
        let operation = request(app)[method](endpoint).set('Authorization', `Bearer ${adminToken}`);
        if (body !== undefined) operation = operation.send(body);
        const response = await operation;
        assertJsonError(response, 500);
        expect(JSON.stringify(response.body)).not.toMatch(/mongoose|mongodb|bufferCommands|fixturePassword|stack/i);
      }
    } finally {
      await mongoose.connect(isolatedUri);
    }
    expect(await snapshot()).toBe(before);
  });
});

describe('Deliberate local admin promotion CLI (isolated DB only)', () => {
  test('CLI promotes only an existing account, preserves all other data, closes, and requires a fresh login', async () => {
    const oldUser = await User.findOne({ email: account.email }).lean();
    const oldTrips = JSON.stringify(await Trip.find({}).lean());
    const result = await runAdminCli([account.email]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Log in again');
    expect(result.stdout + result.stderr).not.toMatch(/fixturePassword|hash|salt|eyJ|mongodb:\/\//);
    const promoted = await User.findOne({ email: account.email }).lean();
    expect(promoted.role).toBe('admin');
    expect({ ...promoted, role: oldUser.role }).toEqual(oldUser);
    expect(await User.countDocuments()).toBe(2);
    expect(JSON.stringify(await Trip.find({}).lean())).toBe(oldTrips);
    await assertDeniedBothWrites(`Bearer ${customerToken}`, 403); // Existing token is unchanged.
    const login = await request(app).post('/api/login').send({ email: account.email, password: account.password });
    expect(login.status).toBe(200);
    expect(jwt.verify(login.body.token, secret).role).toBe('admin');
    expect((await request(app).post('/api/trips').set('Authorization', `Bearer ${login.body.token}`).send({ ...tripData, code: 'PROMOTED2021' })).status).toBe(201);
  });

  test('CLI missing account fails and never inserts/seeds/deletes anything', async () => {
    const before = await snapshot();
    const result = await runAdminCli(['absent@example.com']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('No existing registered account');
    expect(await snapshot()).toBe(before);
  });

  test.each([[[]], [['bad-email']], [[account.email, 'extra']]])('CLI invalid args %p fail without modifying data', async args => {
    const before = await snapshot();
    const result = await runAdminCli(args);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Usage: npm run admin:set');
    expect(await snapshot()).toBe(before);
  });
});
