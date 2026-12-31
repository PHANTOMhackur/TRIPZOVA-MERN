const { randomUUID, createHash, randomBytes } = require('node:crypto');
const fail = (status, code) => { throw Object.assign(new Error(code), { status, publicCode: code }); };
const digest = value => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('hex');
function config(env) {
  if (env.NODE_ENV && !['development','test','staging','production'].includes(env.NODE_ENV)) throw Error('Invalid environment');
  if (env.NODE_ENV === 'test' && !/^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=[\w-]+$/.test(env.MONGO_URI))
    throw Error('Tests require the isolated replica set');
  const production = env.NODE_ENV === 'production';
  if (!env.MONGO_URI || !/^mongodb(\+srv)?:\/\//.test(env.MONGO_URI) ||
      !env.JWT_SECRET || env.JWT_SECRET.length < 20 || (production && !env.CLIENT_URL)) throw Error('Invalid configuration');
  const origins = (env.CLIENT_URL || 'http://localhost:5173').split(',').map(s => s.trim());
  for (const origin of origins) {
    const url = new URL(origin);
    if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol) ||
        (production && url.protocol !== 'https:')) throw Error('Invalid client origin');
  }
  if (env.GOOGLE_CALLBACK_URL) {
    const callback = new URL(env.GOOGLE_CALLBACK_URL);
    if (callback.username || callback.password || callback.search || callback.hash ||
        !['https:','http:'].includes(callback.protocol) || (production && callback.protocol !== 'https:'))
      throw Error('Invalid OAuth callback');
  }
  return { origins, callbackOrigin: env.GOOGLE_CALLBACK_URL ? new URL(env.GOOGLE_CALLBACK_URL).origin : null, secure: production || origins[0].startsWith('https:'), onlinePayments: false,
    google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_CALLBACK_URL) };
}
function trace(req, res, next) {
  req.id = randomUUID();
  res.set('X-Request-ID', req.id).set('Cache-Control', 'no-store');
  // Allowlist only: no path parameters, query strings, credentials, body or raw errors.
  res.once('finish', () => console.info(JSON.stringify({ requestId: req.id, method: req.method, status: res.statusCode })));
  next();
}
function guard(req, res, next) {
  const callbackPost = req.method === 'POST' && req.path === '/api/auth/google/finish' &&
    req.get('origin') === req.app.locals.settingsV2.callbackOrigin;
  const webhookPost = req.method === 'POST' && req.path === '/api/v2/payments/webhook';
  if (!webhookPost && !callbackPost && !['GET','HEAD','OPTIONS'].includes(req.method) &&
      !req.app.locals.settingsV2.origins.includes(req.get('origin'))) fail(403, 'ORIGIN_DENIED');
  function inspect(value, depth, field) {
    if (depth > 12) fail(400, 'INVALID_INPUT');
    if (field !== 'password' && typeof value === 'string' && /[<>\x00]/.test(value)) fail(400, 'INVALID_INPUT');
    if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
      if (/[.$\[\]]/.test(key) || ['__proto__','prototype','constructor'].includes(key)) fail(400, 'INVALID_KEY');
      inspect(item, depth + 1, key);
    }
  }
  inspect(req.query, 0);
  inspect(req.body, 0);
  next();
}
function fields(required, optional = '') {
  const keys = required.split(' ').filter(Boolean);
  const allowed = [...keys, ...optional.split(' ').filter(Boolean)];
  return (req, res, next) => {
    const body = req.body || {};
    if (Array.isArray(body) || typeof body !== 'object' || keys.some(k => !Object.hasOwn(body,k)) ||
      Object.entries(body).some(([k,v]) => !allowed.includes(k) || typeof v !== 'string' ||
        !v.trim() || v.length > (k.toLowerCase().includes('token') ? 4096 : 254))) fail(422,'INVALID_FIELDS');
    next();
  };
}
function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.code === 11000 ? 409 : err.name === 'ValidationError' ? 422 :
    (Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500);
  const code = err.publicCode || (status === 409 ? 'CONFLICT' : status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST');
  if([401,403].includes(status)){
    require('./models').AccessDenial.create({actor:req.user?._id,action:'denied.'+code,target:'authorization',requestId:req.id}).catch(()=>console.warn('Audit write unavailable'))
  }
  res.status(status).json({ success: false, code, message: code.replaceAll('_',' '), requestId: req.id });
}
module.exports = { fail, secret, digest, config, trace, guard, fields, errors };
