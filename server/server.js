const path = require('node:path');

async function start() {
  if (process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) throw Error('Use disposable test harness');
  require('./config/isolation').verify();
  if (process.env.NODE_ENV === 'production') {
    require('mongoose').set('autoIndex', false).set('autoCreate', false);
  }
  const app = require('./app')({...require('./services/messages').adapters(),
    ...require('./services/documents').adapters(),...require('./services/vehiclePhotos').adapters()});
  await require('./v2/routes').prepare(app);
  await require('./config/database')();
  const mongoose = require('mongoose');
  await Promise.all(Object.values(mongoose.models).map(model=>model.init()));
  // Never create or replace production indexes implicitly.
  for (const model of Object.values(mongoose.models)) {
    const { toCreate } = await model.diffIndexes();
    if (toCreate.length) throw Error('Missing required indexes');
  }
  app.locals.indexesReady = true;
  // Reservation reconciliation is never an implicit startup operation.
  if(app.locals.bookingPolicy)require('./v2/jobs').start({evidenceStore:app.locals.evidenceStore});
  app.listen(process.env.PORT || 5000,'0.0.0.0');
}
if (require.main === module) start().catch(()=>{
  console.error('{"event":"startup.failed"}');
  process.exit(1);
});
