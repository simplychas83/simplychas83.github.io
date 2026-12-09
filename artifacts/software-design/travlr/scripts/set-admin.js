'use strict';

// Deliberate local operator action only: no public promotion endpoint and no seeding.
const mongoose = require('mongoose');
const { databaseUri } = require('../app_api/config/environment');
const User = require('../app_api/models/user');
const { normalizeEmail, emailLookup, isValidEmail } = require('../app_api/validation/authentication');

async function main(args = process.argv.slice(2)) {
  const email = normalizeEmail(args[0]);
  if (args.length !== 1 || !isValidEmail(email)) {
    throw new Error('Usage: npm run admin:set -- registered@example.com');
  }
  try {
    await mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 5000 });
    const user = await User.findOneAndUpdate(
      { email: emailLookup(email) }, { $set: { role: 'admin' } }, { new: true, runValidators: true, upsert: false }
    ).exec();
    if (!user) throw new Error('No existing registered account matches that email. Nothing was created.');
    console.log('The existing account now has the admin role. Log in again to receive a new token.');
    // Do not print passwords, hashes, tokens, or connection credentials.
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    // Driver failures can contain credentials: only print our own expected operator errors.
    const safe = error.message.startsWith('Usage:') || error.message.startsWith('No existing registered')
      ? error.message : 'Admin role update failed. Check local configuration and MongoDB availability.';
    console.error(safe);
    process.exitCode = 1;
  });
}

module.exports = { main };
