// Fixes from the 31 December 2026 review: month lists and customer wording.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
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
  const b = fs.readFileSync(client('public', 'travel', 'hero-car.glb'));
  assert.equal(b.toString('latin1', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(8), b.length);
  assert.ok(b.length < 2.5e6, 'keep the homepage model small');
  const names = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))).nodes.map(n => n.name);
  assert.ok(names.includes('body') && names.includes('wheel'));
  // The site CSP blocks WebAssembly and blob: fetches, so the scene avoids both.
  const scene = fs.readFileSync(client('src', 'scene', 'vehicle.js'), 'utf8');
  assert.match(scene, /meshoptDecoder\.js/);
  assert.match(scene, /new TextureLoader/);
  assert.match(fs.readFileSync(client('src', 'customer', 'Info.jsx'), 'utf8'), /3dShowroom/);
});
