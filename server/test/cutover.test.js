'use strict';
/* Cutover rehearsal on a throwaway replica set: the real server.js, in
 * production shape, refuses an unindexed database and serves V2 once
 * check-indexes has run. No provider or remote database is contacted. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const { MongoClient } = require('mongodb');
const { allowed } = require('../scripts/check-indexes');
const root = path.join(__dirname, '..');

function run(args, env) {
  const child = spawn(process.execPath, args, { cwd: root, env });
  let out = '';
  child.stdout.on('data', x => { out += x; });
  child.stderr.on('data', x => { out += x; });
  const done = new Promise(resolve => child.on('close', code => resolve({ code, out })));
  return { child, done, text: () => out };
}
const freePort = () => new Promise(resolve => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address(); s.close(() => resolve(port));
  });
});

test('index tool refuses a remote database outside production', () => {
  const remote = 'mongodb+srv://cluster.example.invalid/tripzova';
  assert.equal(allowed({}), false);
  assert.equal(allowed({ MONGO_URI: remote }), false);
  assert.equal(allowed({ MONGO_URI: remote, NODE_ENV: 'production', TRIPZOVA_DEPLOYMENT: 'production' }), false);
  assert.equal(allowed({ MONGO_URI: 'mongodb://127.0.0.1:27017,evil.example.invalid/tripzova' }), false);
  assert.equal(allowed({ MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_staging' }), true);
});

test('production-shaped boot: refused without indexes, V2 after creating them', { timeout: 120000 }, async t => {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  t.after(() => replica.stop());
  const uri = replica.getUri('tripzova_fixture');
  const port = await freePort();
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP,
    PORT: String(port), MONGO_URI: uri, NODE_ENV: 'production', TRIPZOVA_DEPLOYMENT: 'production',
    TRIPZOVA_DEPLOYMENT_IDENTITY: 'cutover-rehearsal', CLIENT_URL: 'https://client.example.invalid',
    JWT_SECRET: randomBytes(48).toString('hex'), STAFF_MFA_KEY: randomBytes(32).toString('hex'),
    TRIPZOVA_INVENTORY: 'v2',
    TRIPZOVA_POLICY_JSON: JSON.stringify({ version: 'rehearsal', confirmation: 'request', cashEnabled: true,
      quoteSec: 900, holdSec: 600, responseSec: 3600, contactSec: 3600, dutySec: 28800, restSec: 1800,
      turnaroundSec: 1800, commissionBps: 500, pinAttempts: 3, cancellation: [{ minSec: 0, feePaise: 0 }] }),
  };
  const tool = (...args) => run(['scripts/check-indexes.js', ...args], env).done;

  const refused = await run(['server.js'], env).done;
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /startup\.failed/);

  const report = await tool();
  assert.equal(report.code, 1, report.out);
  assert.match(report.out, /NOT READY/);
  assert.equal((await tool('--create')).code, 2, 'needs the database name');

  const client = await MongoClient.connect(uri);
  t.after(() => client.close());
  const vehicles = client.db().collection('vehicles');
  await vehicles.insertMany([{ canonicalRegistration: 'DUP1' }, { canonicalRegistration: 'DUP1' }]);
  const blocked = await tool('--create', '--confirm=tripzova_fixture');
  assert.equal(blocked.code, 1, blocked.out);
  assert.match(blocked.out, /BLOCKED: 1 duplicated/);
  assert.ok(!blocked.out.includes('DUP1'));
  assert.equal(await vehicles.countDocuments(), 2);
  await vehicles.deleteMany({});

  const created = await tool('--create', '--confirm=tripzova_fixture');
  assert.equal(created.code, 0, created.out);

  const server = run(['server.js'], env);
  t.after(() => server.child.kill());
  const base = `http://127.0.0.1:${port}/api/`;
  let response;
  for (let i = 0; i < 100 && !response && server.child.exitCode === null; i++) {
    response = await fetch(base + 'v2/capabilities', { headers: { 'x-forwarded-proto': 'https' } }).catch(() => null);
    if (!response) await new Promise(r => setTimeout(r, 200));
  }
  assert.ok(response, server.text());
  const body = await response.json();
  const caps = body.data || body;
  assert.equal(caps.inventoryMode, 'v2', JSON.stringify(body));
  assert.equal(caps.apiVersion, 2);
  assert.equal(caps.payments, false);
});
