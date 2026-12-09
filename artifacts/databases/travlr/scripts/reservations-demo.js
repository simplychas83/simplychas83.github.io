'use strict';

const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');

const PORT = 3000;
const DEMO_ACCOUNTS = Object.freeze([
  Object.freeze({ email: 'customer-demo@example.com', name: 'Demo Customer', role: 'customer', password: 'CustomerDemo!499' }),
  Object.freeze({ email: 'other-demo@example.com', name: 'Second Demo Customer', role: 'customer', password: 'OtherDemo!499' }),
  Object.freeze({ email: 'admin-demo@example.com', name: 'Demo Administrator', role: 'admin', password: 'AdminDemo!499' })
]);

function assertDemoDatabase(connection, uri, databaseName) {
  const parsed = new URL(uri);
  const expectedName = /^cs499_demo_[a-f0-9]{32}$/.test(databaseName);
  if (!expectedName || parsed.protocol !== 'mongodb:' || parsed.hostname !== '127.0.0.1' ||
      parsed.username || parsed.password || parsed.pathname !== `/${databaseName}` ||
      !parsed.port || !parsed.searchParams.get('replicaSet') ||
      connection.name !== databaseName || connection.host !== '127.0.0.1' ||
      connection.port !== Number(parsed.port) || connection.getClient().s.url !== uri) {
    throw new Error('Refusing to initialize a database that is not the exact disposable demo instance.');
  }
}

function assertPortAvailable(port = PORT) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', () => reject(new Error(`Port ${port} is already in use. Stop the old Express server first.`)));
    probe.listen(port, () => probe.close(resolve));
  });
}

async function startDemo() {
  await assertPortAvailable();
  console.log('Starting a temporary reservation demo. Your .env and normal database will not be read.');
  console.log('The first run may download MongoDB. This one-member replica set is for development, not production.');

  const { MongoMemoryReplSet } = require('mongodb-memory-server');
  const databaseName = `cs499_demo_${crypto.randomUUID().replace(/-/g, '')}`;
  let replicaSet;
  let mongoose;
  let server;
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose) await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
    console.log('Disposable demo stopped. Its temporary records are not saved; your normal database is unchanged.');
  };

  try {
    replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    const uri = replicaSet.getUri(databaseName);
    // Establish fixture-only configuration before importing any application module.
    // Suppress dotenv config rather than opening or overwriting a private .env file.
    const dotenv = require('dotenv');
    const oldConfig = dotenv.config;
    dotenv.config = () => ({ parsed: {} });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.MONGODB_URI = uri;
    delete process.env.DB_HOST;
    let app;
    try {
      mongoose = require('mongoose');
      app = require('../app');
    } finally {
      dotenv.config = oldConfig;
    }
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    assertDemoDatabase(mongoose.connection, uri, databaseName);
    const Trip = require('../app_api/models/travlr');
    const User = require('../app_api/models/user');
    const Reservation = require('../app_api/models/reservation');
    await Trip.init();
    await User.init();
    await Reservation.init();
    assertDemoDatabase(mongoose.connection, uri, databaseName);
    if (await Trip.countDocuments() || await User.countDocuments() || await Reservation.countDocuments()) {
      throw new Error('Refusing to initialize a nonempty demo database.');
    }
    const samples = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/trips.json'), 'utf8'));
    const capacities = [5, 3, 0];
    for (const [index, sample] of samples.entries()) {
      await Trip.create({ ...sample, capacity: capacities[index] || 0, reservedSeats: 0 });
    }
    for (const account of DEMO_ACCOUNTS) {
      const user = new User({ email: account.email, name: account.name, role: account.role });
      user.setPassword(account.password);
      await user.save();
    }
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(PORT, () => resolve(instance));
      instance.once('error', reject);
    });
    console.log('\nDisposable reservation demo ready: http://localhost:3000/travel');
    console.log('Start Angular separately, then open http://localhost:4200/reservations');
    console.log('Log out of old website tokens before signing in with these DEMO-ONLY accounts:');
    for (const account of DEMO_ACCOUNTS) console.log(`  ${account.role}: ${account.email} | ${account.password}`);
    console.log(`Temporary Compass URI (no credentials): ${uri}`);
    console.log('Gale Reef: 5 seats; Dawson\'s Reef: 3 seats; Claire\'s Reef: unconfigured.');
    console.log('These published passwords are fixtures, never personal/production credentials.');
    console.log('Ctrl+C stops the demo. Each new start has a fresh empty reservation history.\n');
    process.once('SIGINT', () => stop().then(() => process.exit(0)).catch(() => process.exit(1)));
    process.once('SIGTERM', () => stop().then(() => process.exit(0)).catch(() => process.exit(1)));
    return { stop, uri, databaseName, server };
  } catch (error) {
    await stop();
    throw error;
  }
}

if (require.main === module) {
  startDemo().catch(error => {
    console.error(error.message.startsWith('Port ') ? error.message : 'The disposable demo could not start. Review the test binary download and dependency setup.');
    process.exitCode = 1;
  });
}

module.exports = { assertDemoDatabase, assertPortAvailable, startDemo, DEMO_ACCOUNTS };
