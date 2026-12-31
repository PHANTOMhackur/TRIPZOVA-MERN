// Fixes from the 31 December 2026 review: month lists and customer wording.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const {pathToFileURL} = require('node:url');
const client = (...p) => path.join(__dirname, '..', '..', 'client', ...p);

test('demo month lists never skip or repeat a month', async () => {
  const {lastMonths} = await import(pathToFileURL(client('api', '_demo-handler.js')));
  assert.deepEqual(lastMonths(Date.parse('2026-12-31T09:00:00Z')),
    ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(lastMonths(Date.parse('2027-03-31T09:00:00Z'), 2), ['2027-02', '2027-03']);
  // 19:00 UTC on 31 December is already January in India.
  assert.deepEqual(lastMonths(Date.parse('2026-12-31T19:00:00Z'), 2), ['2026-12', '2027-01']);
});

test('customer wording helpers', async () => {
  // Load only the pure helpers: the module itself needs the browser build.
  const source = fs.readFileSync(client('src', 'customer', 'api.js'), 'utf8');
  const from = source.indexOf('export const place='), to = source.indexOf('export function message');
  assert.ok(from > 0 && to > from);
  const {place, count, duration, feeTiers} = await import('data:text/javascript,' + encodeURIComponent(source.slice(from, to)));
  assert.equal(place('surat-station'), 'Surat Station');
  assert.equal(place('12, Ring Road, Surat'), '12, Ring Road, Surat');
  assert.equal(count(1, 'bag'), '1 bag');
  assert.equal(count(2, 'bag'), '2 bags');
  assert.equal(duration(90), '1 hour 30 minutes');
  assert.deepEqual(feeTiers([{minSec: 0, feePaise: 10000}, {minSec: 21600, feePaise: 0}]).map(t => t.text),
    ['6 hours or more before pickup', 'Less than 6 hours before pickup']);
});

test('hero model file matches its header', () => {
  const b = zlib.gunzipSync(fs.readFileSync(client('public', 'travel', 'hero-car.bin')));
  const [bv, bi, wv, wi] = [0, 4, 8, 12].map(o => b.readUInt32LE(o));
  assert.equal(b.length, 16 + (bv + wv) * 16 + (bi + wi) * 4);
  assert.match(fs.readFileSync(client('src', 'customer', 'Info.jsx'), 'utf8'), /3dShowroom/);
});
