'use strict';
/*
 * Free database backup for the owner. Reads the database, saves one compressed
 * file, then proves the file by restoring it into a throwaway local database.
 *
 *   node scripts/backup-database.js --out=D:/TRIPZOVA-BACKUPS
 *   node scripts/backup-database.js --verify=D:/TRIPZOVA-BACKUPS/<file>
 *
 * The connection address is asked for with hidden typing. It is never read from
 * .env, accepted as an argument, printed or saved. Nothing is written to the
 * source database. Output holds collection names and counts, never records.
 *
 * File: gzip of plain BSON documents, one after another:
 *   {k:'start'}  {k:'collection',db,name,options,indexes}  {k:'doc',d:<record>}
 *   {k:'end',collections,docs}. A file without its 'end' is incomplete.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const { MongoClient } = require('mongodb');
const { BSON } = require('mongodb');

const REPO = path.resolve(__dirname, '..', '..');
const SYSTEM = new Set(['admin', 'local', 'config']);
const key = (db, name) => db + '.' + name;
// Keep every number and date type exactly as stored.
const EXACT = { promoteValues: false, promoteLongs: false, promoteBuffers: false, bsonRegExp: true };
const options = { ignoreUndefined: false };

function askHidden(question) {
  const input = process.stdin;
  process.stdout.write(question);
  if (!input.isTTY) return new Promise((resolve, reject) => {
    let text = '';
    input.setEncoding('utf8').on('data', c => { text += c; }).on('end', () => resolve(text.trim())).on('error', reject);
  });
  return new Promise((resolve, reject) => {
    let text = '';
    input.setRawMode(true); input.setEncoding('utf8'); input.resume();
    const done = (fn, value) => { input.setRawMode(false); input.pause(); input.off('data', read); process.stdout.write('\n'); fn(value); };
    function read(chunk) {
      for (const c of chunk.replace(/\x1b\[20[01]~/g, '')) {
        if (c === '\r' || c === '\n') return done(resolve, text.trim());
        if (c === '\x03') return done(reject, Object.assign(Error(), { publicMessage: 'Cancelled. Nothing was saved.' }));
        if (c === '\b' || c === '\x7f') text = text.slice(0, -1);
        else if (c >= ' ') text += c;
      }
    }
    input.on('data', read);
  });
}
const stop = message => { throw Object.assign(Error(message), { publicMessage: message }); };

// Totals and a fingerprint per collection, in _id order.
const meter = () => ({ docs: 0, hash: createHash('sha256') });
const close = m => ({ docs: m.docs, sha256: m.hash.digest('hex') });

async function backup(uri, outDir, log) {
  const target = path.resolve(outDir);
  const inside = path.relative(REPO, target);
  if (!inside.startsWith('..') && !path.isAbsolute(inside)) stop('Choose a folder outside the project, because the project is public on GitHub.');
  fs.mkdirSync(target, { recursive: true });
  const client = new MongoClient(uri, { appName: 'tripzova-backup', readPreference: 'primaryPreferred',
    retryWrites: false, serverSelectionTimeoutMS: 20000 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(target, `tripzova-${stamp}.bson.gz`);
  const partial = file + '.partial';
  const out = fs.createWriteStream(partial, { flags: 'wx', mode: 0o600 });
  const gzip = zlib.createGzip();
  const finished = new Promise((resolve, reject) => { out.on('finish', resolve).on('error', reject); gzip.on('error', reject); });
  finished.catch(() => {});
  gzip.pipe(out);
  const write = async doc => { if (!gzip.write(BSON.serialize(doc, options))) await once(gzip, 'drain'); };
  const totals = {};
  try {
    await client.connect();
    const session = client.startSession({ snapshot: true });
    await write({ k: 'start', version: 1, at: new Date() });
    const { databases } = await client.db('admin').admin().listDatabases({ nameOnly: true });
    let docs = 0;
    for (const { name: dbName } of databases) {
      if (SYSTEM.has(dbName)) continue;
      if (dbName.startsWith('sample_')) { log(`skipped ${dbName} (MongoDB sample data)`); continue; }
      const db = client.db(dbName);
      for (const info of await db.listCollections().toArray()) {
        if (info.name.startsWith('system.')) continue;
        if (info.type !== 'collection') { log(`NOT COPIED ${key(dbName, info.name)} (${info.type})`); continue; }
        const source = db.collection(info.name);
        await write({ k: 'collection', db: dbName, name: info.name, options: info.options || {}, indexes: await source.indexes() });
        const m = meter();
        for await (const raw of source.find({}, { raw: true, session, sort: { _id: 1 }, batchSize: 500 })) {
          m.hash.update(raw); m.docs++;
          await write({ k: 'doc', d: BSON.deserialize(raw, EXACT) });
        }
        docs += m.docs;
        totals[key(dbName, info.name)] = close(m);
      }
    }
    if (!Object.keys(totals).length) stop('No collections were found, so no backup was saved.');
    await write({ k: 'end', collections: Object.keys(totals).length, docs });
    gzip.end();
    await finished;
    await session.endSession();
    fs.renameSync(partial, file);
    return { file, totals };
  } catch (error) {
    gzip.destroy(); out.destroy();
    await once(out, 'close').catch(() => {});
    fs.rmSync(partial, { force: true });
    throw error;
  } finally { await client.close(); }
}

async function* documents(file) {
  let rest = Buffer.alloc(0);
  for await (const chunk of fs.createReadStream(file).pipe(zlib.createGunzip())) {
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let at = 0;
    while (rest.length - at >= 4) {
      const size = rest.readInt32LE(at);
      if (size < 5 || size > 48 * 1024 * 1024) stop('The backup file is damaged.');
      if (rest.length - at < size) break;
      yield BSON.deserialize(rest.subarray(at, at + size), EXACT);
      at += size;
    }
    rest = rest.subarray(at);
  }
  if (rest.length) stop('The backup file is incomplete.');
}
const plain = doc => BSON.deserialize(BSON.serialize(doc, options));

// Restores only into a database this script starts and deletes itself.
async function verify(file, expected) {
  const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  const client = new MongoClient(replica.getUri());
  const restored = {}, indexProblems = [];
  try {
    await client.connect();
    let current = null, batch = [], ended = null, docs = 0;
    const flush = async () => { if (batch.length) await current.insertMany(batch, { ...options, ordered: true }); batch = []; };
    const sources = [];
    for await (const row of documents(file)) {
      if (row.k === 'doc') {
        batch.push(row.d); docs++;
        if (batch.length === 500) await flush();
      } else if (row.k === 'collection') {
        await flush();
        const meta = plain(row);
        const db = client.db(meta.db);
        await db.createCollection(meta.name, meta.options);
        current = db.collection(meta.name);
        sources.push(meta);
      } else if (row.k === 'end') { await flush(); ended = plain(row); }
    }
    if (!ended || ended.docs !== docs || ended.collections !== sources.length) stop('The backup file is incomplete.');
    for (const meta of sources) {
      const coll = client.db(meta.db).collection(meta.name), name = key(meta.db, meta.name);
      for (const { key: keys, v, ns, ...rest } of meta.indexes) {
        if (rest.name === '_id_') continue;
        try { await coll.createIndex(keys, rest); } catch { indexProblems.push(`${name} ${rest.name}`); }
      }
      const m = meter();
      for await (const raw of coll.find({}, { raw: true, sort: { _id: 1 } })) { m.hash.update(raw); m.docs++; }
      restored[name] = close(m);
      if (expected && (restored[name].docs !== expected[name]?.docs || restored[name].sha256 !== expected[name]?.sha256))
        stop('The restored copy does not match the database: ' + name);
    }
    if (expected && Object.keys(expected).length !== sources.length) stop('The restored copy is missing a collection.');
    return { restored, indexProblems };
  } finally {
    await client.close();
    await replica.stop({ doCleanup: true, force: true });
  }
}

async function main(argv = process.argv.slice(2), log = console.log) {
  const arg = name => argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const report = ({ restored, indexProblems }) => {
    for (const [name, t] of Object.entries(restored)) log(`  ${name}: ${t.docs}`);
    for (const problem of indexProblems) log('  index not rebuilt: ' + problem);
  };
  if (arg('verify')) {
    report(await verify(path.resolve(arg('verify'))));
    log('RESTORE TEST PASSED');
    return;
  }
  if (!arg('out') || argv.length !== 1) stop('Use --out=<folder> or --verify=<file>.');
  const uri = await askHidden('Paste the database address (it stays hidden), then press Enter: ');
  if (!/^mongodb(\+srv)?:\/\/\S+$/.test(uri)) stop('That is not a database address. It must start with mongodb:// or mongodb+srv://');
  log('Address received. Reading the database...');
  const { file, totals } = await backup(uri, arg('out'), log);
  log(`Saved ${file} (${(fs.statSync(file).size / 1048576).toFixed(1)} MB). Testing a restore...`);
  report(await verify(file, totals));
  log('BACKUP COMPLETE - RESTORE TEST PASSED');
}
// Driver errors can hold the address or login, so only a safe reason is shown.
function reason(error) {
  if (error.publicMessage) return error.publicMessage;
  if (error.code === 8000 || error.code === 18) return 'The user name or password in the address was not accepted.';
  if (error.name === 'MongoServerSelectionError') return 'Could not reach the database. Check the internet and the Atlas Network Access list.';
  return `Backup failed (${error.name}${error.code ? ' ' + error.code : ''}).`;
}
if (require.main === module) main().catch(error => { console.error('STOPPED: ' + reason(error)); process.exitCode = 1; });
module.exports = { backup, verify, main, reason };
