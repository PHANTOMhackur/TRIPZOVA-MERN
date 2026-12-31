// Offline dry run only. Never load dotenv, connect to MongoDB, or write to the input.
const fs = require('node:fs');
function plan({users=[],vehicles=[],bookings=[]}) {
  const collisions = values => values.length - new Set(values).size;
  const registrations = vehicles.map(v=>String(v.vehicleNumber||'').toUpperCase().replace(/[^A-Z0-9]/g,'')).filter(Boolean);
  // Propose additive updates by count only. Never export identity or vehicle data.
  return {dryRun:true,
    proposed:{vehicleHeads:vehicles.filter(v=>v._id).length,
      missingBookingVersion:bookings.filter(b=>b.version==null).length,
      missingVehicleVersion:vehicles.filter(v=>v.version==null).length,
      registrationBackfills:vehicles.filter(v=>v.vehicleNumber && !v.canonicalRegistration).length},
     users:users.length,vehicles:vehicles.length,bookings:bookings.length,
    missingAuthVersion:users.filter(u=>u.authVersion==null).length,
    explicitNullSubjects:users.filter(u=>u.googleId===null).length,
    duplicateSubjects:collisions(users.map(u=>u.googleId).filter(Boolean)),
    registrationConflicts:collisions(registrations),
    missingRegistration:vehicles.length-registrations.length,
    activeForManualScheduleReview:bookings.filter(b=>['pending','confirmed'].includes(b.bookingStatus)).length};
}
if (require.main === module) {
  const file = process.argv[2];
  if (!file || !file.endsWith('.json') || process.argv.length !== 3) throw Error('Expected one offline fixture.json; no apply mode');
  try { console.log(JSON.stringify(plan(JSON.parse(fs.readFileSync(file,'utf8'))))); }
  catch { console.error('Invalid offline snapshot'); process.exitCode=1; }
}
module.exports = plan;
