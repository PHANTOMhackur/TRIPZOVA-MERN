// Preview demo API entry point (Tranche 15).
//
// Vercel standalone functions do not route multi-segment paths to a
// catch-all file (client/api/v2/[...path].js only ever matched a single
// segment: /api/v2/capabilities worked, /api/v2/auth/login and
// /api/v2/control/me returned Vercel's own 404, which the UI showed as
// "This service or record is unavailable."). The default vercel.json
// therefore rewrites /api/v2/:path* to this function with the remaining
// path in __tz_path; the handler itself lives in _demo-handler.js
// (underscore files are helpers, not routes) and stays hard-disabled in
// production deployments.
export {default} from './_demo-handler.js';
