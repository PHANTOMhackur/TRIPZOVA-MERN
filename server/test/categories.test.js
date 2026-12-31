'use strict';
/* Owner answers of 31 Dec 2026: Admin-managed categories, the document list,
 * and which launch routes fit the 8-hour duty limit. No database. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validate } = require('../v2/policies');
const { price } = require('../v2/pricing');
const draft = require('../config/ownerDraft');
const { demoPolicy, IDS } = require('../scripts/demo-seed');

test('category list is validated with the versioned policy', () => {
  const ok = validate(demoPolicy());
  assert.equal(ok.vehicleCategories.length, 9);
  const good = { key: 'suv', label: 'SUV', active: true };
  for (const bad of [[], {}, [good, good], [{ ...good, active: false }], [{ ...good, key: 'S UV' }],
    [{ ...good, label: ' ' }], [{ ...good, extra: 1 }], [{ key: 'suv', label: 'SUV' }]]) {
    assert.throws(() => validate({ ...demoPolicy(), vehicleCategories: bad }), undefined, JSON.stringify(bad));
  }
  const none = demoPolicy();
  delete none.vehicleCategories;
  assert.doesNotThrow(() => validate(none));
});

test('owner document list is accepted by clearance', t => {
  const before = process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;
  t.after(() => {
    if (before === undefined) delete process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;
    else process.env.TRIPZOVA_DOCUMENT_POLICY_JSON = before;
  });
  process.env.TRIPZOVA_DOCUMENT_POLICY_JSON = JSON.stringify(draft.DOCUMENT_POLICY);
  const { requiredTypes } = require('../v2/clearance');
  for (const kind of ['commercial', 'driver', 'vehicle']) {
    assert.deepEqual(requiredTypes(kind), draft.DOCUMENT_POLICY.required[kind]);
  }
});

test('Surat-Vadodara fits the duty limit, Surat-Ahmedabad does not', () => {
  const policy = demoPolicy();
  // Approximate road figures; the driver also has to return to Surat.
  for (const place of ['surat-depot', 'surat-station']) {
    policy.routes[place + '>ahmedabad'] = policy.routes['ahmedabad>' + place] = { meters: 265000, seconds: 16200 };
  }
  const car = { _id: IDS.sedan, seatCapacity: 4, luggageCapacity: 2, categoryKey: 'sedan', modelKey: 'demo-sedan' };
  const quote = to => price(policy, car, { from: 'surat-station', to, riders: 2, bags: 1, kind: 'category',
    key: 'sedan', timing: 'scheduled', trip: 'one_way', pickupAt: new Date(Date.now() + 3 * 86400000).toISOString() });
  assert.ok(quote('vadodara').totalPaise > 0);
  assert.throws(() => quote('ahmedabad'), e => (e.code || e.publicCode || e.message).includes('OUTSIDE_POLICY'));
});
