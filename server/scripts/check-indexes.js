'use strict';
/*
 * Cutover step 1: report, and only when asked create, the indexes the server
 * requires at boot. Never drops or changes an index and never edits documents.
 *
 *   node scripts/check-indexes.js                      read-only report
 *   node scripts/check-indexes.js --create --confirm=<database name>
 *
 * Runs on a local database, or inside the identified production deployment
 * (isolation.live()). It never loads .env, so a developer PC cannot reach
 * production by accident. Output holds index keys and counts, never data.
 * Exit codes: 0 ready, 1 indexes missing or blocked, 2 refused or failed.
 */
const isolation = require('../config/isolation');
const { loadModels } = require('./staging-plan');

const LOCAL = /^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/[\w-]+(?:\?[^#]*)?$/;

function allowed(env) {
  return typeof env.MONGO_URI === 'string' && env.MONGO_URI !== '' &&
    (LOCAL.test(env.MONGO_URI) || isolation.live(env));
}

// Values shared by several documents would make a unique index build fail.
async function duplicateGroups(Model, keys, options) {
  const fields = Object.keys(keys);
  const match = options.partialFilterExpression ||
    (options.sparse ? { $or: fields.map(f => ({ [f]: { $exists: true } })) } : {});
  const [row] = await Model.collection.aggregate([
    { $match: match },
    { $group: { _id: fields.map(f => ({ $ifNull: ['$' + f, null] })), n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
    { $count: 'groups' },
  ], { allowDiskUse: true }).toArray();
  return row ? row.groups : 0;
}

async function inspect(models) {
  const missing = [];
  for (const Model of Object.values(models)) {
    const { toCreate } = await Model.diffIndexes();
    if (!toCreate.length) continue;
    const wanted = Model.schema.indexes();
    for (const keys of toCreate) {
      const same = wanted.filter(([k]) => JSON.stringify(k) === JSON.stringify(keys));
      const unique = same.find(([, o]) => o && o.unique);
      missing.push({ collection: Model.collection.name, keys, unique: Boolean(unique),
        duplicateGroups: unique ? await duplicateGroups(Model, keys, unique[1]) : 0 });
    }
  }
  return missing;
}

async function run({ models, create = false, log = console.log }) {
  let missing = await inspect(models);
  for (const m of missing) {
    log(`MISSING ${m.collection} ${JSON.stringify(m.keys)}${m.unique ? ' unique' : ''}` +
      (m.duplicateGroups ? ` BLOCKED: ${m.duplicateGroups} duplicated value(s)` : ''));
  }
  const blocked = missing.filter(m => m.duplicateGroups).length;
  if (create && blocked) log('Nothing created. Resolve the duplicates by hand first.');
  if (create && missing.length && !blocked) {
    const names = new Set(missing.map(m => m.collection));
    for (const Model of Object.values(models)) {
      if (names.has(Model.collection.name)) await Model.createIndexes();
    }
    missing = await inspect(models);
    log('Created. Still missing: ' + missing.length);
  }
  log(missing.length ? `NOT READY: ${missing.length} index(es) missing` : 'READY: all required indexes exist');
  return { missing, blocked, ready: missing.length === 0 };
}

async function main() {
  if (!allowed(process.env)) {
    console.error('Refused: use a local database, or run inside the production deployment.');
    return 2;
  }
  const mongoose = require('mongoose');
  mongoose.set('autoIndex', false).set('autoCreate', false);
  const models = loadModels();
  const create = process.argv.includes('--create');
  try {
    await mongoose.connect(process.env.MONGO_URI, { family: 4, serverSelectionTimeoutMS: 15000 });
    const name = mongoose.connection.name;
    console.log('Database: ' + name);
    if (create && !process.argv.includes('--confirm=' + name)) {
      console.error('Refused: take a backup, then add --confirm=' + name);
      return 2;
    }
    return (await run({ models, create })).ready ? 0 : 1;
  } catch (error) {
    // Driver messages can contain hostnames or document values.
    console.error('Index check failed: ' + (error.codeName || error.name));
    return 2;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) main().then(code => { process.exitCode = code; });
module.exports = { allowed, inspect, run };
