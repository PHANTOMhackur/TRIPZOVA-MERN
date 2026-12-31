const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { Command, AuditLog, Outbox, ScheduleHead, Commitment } = require('./models');
const { fail, digest } = require('./core');

// Each retry reconstructs documents inside work. Avoid Mongoose resetting strict embedded
// document version paths on abort (which can mask a transient write conflict).
const transaction = work => mongoose.connection.getClient().withSession(session => session.withTransaction(work, {
  readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary'
}));

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && Object.getPrototypeOf(value) === Object.prototype)
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}

// Caller authorizes before lookup. Work must be retry-safe, DB only, and use this session.
async function command({ actor, operation, key, payload, requestId }, work) {
  if (typeof key !== 'string' || !/^[\w:-]{8,128}$/.test(key)) fail(422, 'INVALID_KEY');
  const filter = { actor, operation, key };
  const hash = digest(JSON.stringify(canonical(payload)));
  function replay(record) {
    if (record.hash !== hash) fail(409,'KEY_REUSED');
    return record.result;
  }
  try {
    return await transaction(async session => {
      const existing = await Command.findOne(filter).session(session);
      if (existing) return replay(existing);
      const [record] = await Command.create([{ ...filter, hash }], { session });
      const result = await work(session);
      const target = String(result.id);
      await AuditLog.create([{ actor, action: payload.reason ? operation+': '+payload.reason : operation, target, requestId }], { session });
      await Outbox.create([{ event: randomUUID(), destination: operation, recipients:result.recipients || [actor], target, requestId }], { session });
      delete result.recipients;
      record.result = result;
      await record.save({ session });
      return result;
    });
  } catch (error) {
    if (error.code === 11000) {
      const winner = await Command.findOne(filter).read('primary');
      if (winner) return replay(winner);
    }
    throw error;
  }
}

async function updateVersion(Model, filter, version, changes, session) {
  if (!session?.inTransaction() || !Number.isSafeInteger(version) || version < 0) fail(422,'INVALID_VERSION');
  const updated = await Model.findOneAndUpdate({ ...filter, version },
    { $set: changes, $inc: { version: 1 } }, { session, returnDocument: 'after', runValidators: true });
  if (!updated) fail(409,'VERSION_CONFLICT');
  return updated;
}

// Heads must be provisioned with the resource. No empty-range read without a write fence.
async function reserve(session, resources, { start, end, hold, expiresAt }) {
  if (!session?.inTransaction() || !resources.length || !(start instanceof Date && end instanceof Date &&
      start < end && expiresAt instanceof Date && expiresAt > new Date()) || !hold) fail(422,'INVALID_INTERVAL');
  const keys = resources.map(({resourceType, resourceId}) => ({resourceType, resourceId}));
  const name = r => r.resourceType + ':' + String(r.resourceId).toLowerCase();
  keys.sort((a,b) => name(a).localeCompare(name(b)));
  if (new Set(keys.map(name)).size !== keys.length) fail(422,'DUPLICATE_RESOURCE');
  for (const key of keys) {
    const result = await ScheduleHead.updateOne(key, { $inc: { version: 1 } }, { session });
    if (!result.matchedCount) fail(409,'SCHEDULE_NOT_READY');
  }
  for (const key of keys) {
    const conflict = await Commitment.exists({ ...key, start: { $lt: end }, end: { $gt: start },
      $or: [{ state: 'active' }, { state: 'held', expiresAt: { $gt: new Date() } }] }).session(session);
    if (conflict) fail(409,'OCCUPIED');
    await Commitment.create([{ ...key, start, end, hold, expiresAt, state: 'held', kind: 'hold' }], { session });
  }
}
module.exports = { transaction, command, reserve, updateVersion };
