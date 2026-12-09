'use strict';

const mongoose = require('mongoose');
const { databaseUri } = require('../config/environment');
require('./travlr');
require('./user');
require('./reservation');

if (process.env.NODE_ENV !== 'test') {
  // Never log the URI: an environment-provided connection string may contain credentials.
  mongoose.connection.on('connected', () => console.log('Mongoose connected to the configured database.'));
  mongoose.connection.on('error', () => console.error('Mongoose connection error. Check MONGODB_URI and database availability.'));
  mongoose.connection.on('disconnected', () => console.log('Mongoose disconnected.'));

  mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 5000 }).catch(() => {
    console.error('Unable to connect to MongoDB. Check MONGODB_URI and database availability.');
    process.exitCode = 1;
  });

  async function shutdown(signal) {
    try {
      await mongoose.connection.close();
    } finally {
      if (signal === 'SIGUSR2') process.kill(process.pid, 'SIGUSR2');
      else process.exit(0);
    }
  }
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGUSR2', () => shutdown('SIGUSR2'));
}

module.exports = mongoose;
