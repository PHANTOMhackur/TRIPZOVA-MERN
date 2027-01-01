// Environment isolation gate (A3).
//
// live() is true only for an explicitly identified production deployment:
// NODE_ENV + TRIPZOVA_DEPLOYMENT must both say "production", the host must
// not be a preview/PR environment, AND TRIPZOVA_DEPLOYMENT_IDENTITY must be
// present (non-empty). The identity is a deployment label provisioned by the
// owner/host; its absence means a mislabelled environment is refused rather
// than believed. Production must set it at cutover or verify() will refuse
// to boot (see docs/DEPLOYMENT_ISOLATION.md).
//
// verify() refuses every non-live shape except the two supported local
// shapes (development/staging on a localhost replica set, localhost client
// origins, no provider env vars), and additionally refuses known live
// targets (production hostnames / production database names) in any
// non-live environment, even if the rest of the shape looks local.

const KNOWN_LIVE_HOSTS = ['api.tripzova.in', 'tripzova.in'];
// Production database names: bare "tripzova" or tripzova suffixed as a live
// database. Supported local names are tripzova_development / tripzova_demo /
// tripzova_staging (and tripzova_fixture in tests, which bypass verify()).
const KNOWN_LIVE_DB = /(?:^|[/_-])tripzova(?:[_-](?:prod|production|live))?(?:[/?#]|$)/i;
const LOCAL_DB = /\/tripzova_(?:development|demo|staging|fixture|test)(?:[/?#]|$)/;

function live(e = process.env) {
  return e.NODE_ENV === 'production' &&
    e.TRIPZOVA_DEPLOYMENT === 'production' &&
    typeof e.TRIPZOVA_DEPLOYMENT_IDENTITY === 'string' &&
    e.TRIPZOVA_DEPLOYMENT_IDENTITY.trim().length > 0 &&
    (!e.VERCEL_ENV || e.VERCEL_ENV === 'production') &&
    e.RENDER_PULL_REQUEST !== 'true';
}

// True when any target-shaped env value points at a known live target.
// Only connection/origin values are scanned, never arbitrary env values.
function knownLiveTarget(e = process.env) {
  const targets = [e.MONGO_URI, e.CLIENT_URL, e.TRIPZOVA_API_URL, e.API_URL, e.SMTP_HOST]
    .filter(v => typeof v === 'string' && v.length > 0);
  for (const value of targets) {
    const lower = value.toLowerCase();
    if (KNOWN_LIVE_HOSTS.some(host => lower.includes(host))) return true;
  }
  if (typeof e.MONGO_URI === 'string' && e.MONGO_URI) {
    // A hosted (mongodb+srv) URI is never a disposable local target.
    if (/^mongodb\+srv:\/\//i.test(e.MONGO_URI)) return true;
    if (!LOCAL_DB.test(e.MONGO_URI) && KNOWN_LIVE_DB.test(e.MONGO_URI)) return true;
  }
  return false;
}

function verify(e = process.env) {
  if (live(e)) return;
  if (knownLiveTarget(e)) {
    throw Error('Known live target refused in non-live environment');
  }
  const mode = e.NODE_ENV;
  // Development may also boot the local demo database (Tranche 12 demo seed):
  // same strict shape — 127.0.0.1 replica set, localhost origins, no
  // provider env — only the database/replica-set names differ.
  const localDb = mode === 'development'
    ? '(?:development\\?replicaSet=tz_development|demo\\?replicaSet=tz_demo)'
    : mode + '\\?replicaSet=tz_' + mode;
  if (!['development', 'staging'].includes(mode) || e.TRIPZOVA_DEPLOYMENT !== mode ||
    !new RegExp('^mongodb://127\\.0\\.0\\.1:[0-9]{1,5}/tripzova_' + localDb + '$').test(e.MONGO_URI) ||
    !e.CLIENT_URL?.split(',').every(x => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(x)) ||
    Object.keys(e).some(k => e[k] && /^(GOOGLE_|MSG91_|SMTP_|BREVO_|VAPID_|CLOUDINARY_|EVIDENCE_|ROUTES_API)/.test(k))) {
    throw Error('Isolated environment required');
  }
}

// Boot-time identity summary: mode/deployment labels only. Never includes
// URIs, hostnames, credentials, or the identity value itself.
function identitySummary(e = process.env) {
  return {
    live: live(e),
    mode: e.NODE_ENV || 'unset',
    deployment: e.TRIPZOVA_DEPLOYMENT || 'unset',
    identityPresent: typeof e.TRIPZOVA_DEPLOYMENT_IDENTITY === 'string' &&
      e.TRIPZOVA_DEPLOYMENT_IDENTITY.trim().length > 0,
    vercelEnv: e.VERCEL_ENV || 'unset',
  };
}

module.exports = { live, verify, knownLiveTarget, identitySummary, KNOWN_LIVE_HOSTS };
