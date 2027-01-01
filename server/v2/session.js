const User = require('../models/User');
const { Session, Membership, Branch } = require('./models');
const { fail, digest, secret } = require('./core');
const accessLife = 15 * 60000;
const sessionLife = 7 * 86400000;
// Owner choice: with TRIPZOVA_ADMIN_LOGIN=password an admin needs no staff code
// and stays signed in for 30 days. Anything else keeps the code required.
const passwordOnly = user => user.role === 'admin' && process.env.TRIPZOVA_ADMIN_LOGIN === 'password';
function cookie(req, name) {
  return (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(name + '='))?.slice(name.length+1) || '';
}
function set(req, res, name, value, maxAge) {
  res.cookie(name, value, { path: '/', secure: req.app.locals.settingsV2.secure, httpOnly: true, sameSite: 'lax', maxAge });
}
function publicUser(user) {
  const { _id, firstName,lastName,email,phone,phoneVerified,contactPhone,city,address,role,partnerStatus,authProvider } = user;
  return { _id, id: _id, firstName,lastName,email,phone,phoneVerified,contactPhone,city,address,role,partnerStatus,authProvider };
}
function active(user, version) {
  if (!user || user.accountStatus !== 'active' || user.authVersion !== version) fail(401,'SESSION_INVALID');
}
function credentials(remaining) {
  const access = secret(), refresh = secret();
  return {
    stored:{ access:digest(access), refresh:digest(refresh), accessUntil:new Date(Date.now()+accessLife) },
    send(req,res) {
      set(req,res,'tz_access',access,Math.min(accessLife,remaining));
      set(req,res,'tz_refresh',refresh,remaining);
    }
  };
}
async function issue(req,res,user,redirect=false) {
  active(user,user.authVersion);
  const life = passwordOnly(user) ? 30 * 86400000 : sessionLife;
  const pair = credentials(life);
  await Session.create({ user:user._id, authVersion:user.authVersion,
    ...pair.stored, expiresAt:new Date(Date.now()+life) });
  pair.send(req,res);
  if (redirect) return;
  // Non-secret compatibility marker for old page guards. Never accepted as a credential.
  return res.json({ success:true, token:'cookie', user:publicUser(user) });
}
async function authenticate(req,res,next) {
  const now = new Date();
  const session = await Session.findOne({ access:digest(cookie(req,'tz_access')), revokedAt:null,
    expiresAt:{$gt:now}, accessUntil:{$gt:now} });
  if (!session) fail(401,'SESSION_INVALID');
  req.user = await User.findById(session.user).select('-password -resetPasswordToken -resetPasswordExpires');
  active(req.user,session.authVersion);
  req.sessionId=session._id;
  req.staffUntil=passwordOnly(req.user)?session.expiresAt:session.staffUntil;
  next();
}
// B6 refresh race choice (documented, deliberate): refresh tokens stay
// single-use with atomic rotation and NO reuse grace window. A grace window
// would need a previous-token field (schema change) and widens replay risk.
// The client coalesces refreshes across tabs with Web Locks
// (client/src/customer/api.js); where Web Locks are unavailable, the losing
// tab receives 401 and clears all actor state for a clean re-login rather
// than ending in a half-signed-in state.
async function refresh(req,res) {
  const filter = { refresh:digest(cookie(req,'tz_refresh')), revokedAt:null, expiresAt:{$gt:new Date()} };
  const record = await Session.findOne(filter);
  if (!record) fail(401,'SESSION_INVALID');
  const user = await User.findById(record.user);
  active(user,record.authVersion);
  const pair = credentials(record.expiresAt-Date.now());
  const updated = await Session.updateOne({ ...filter, expiresAt:{$gt:new Date()} },
    { $set:pair.stored });
  if (!updated.matchedCount) fail(401,'SESSION_INVALID');
  pair.send(req,res);
  res.json({success:true,user:publicUser(user)});
}
async function logout(req,res) {
  await Session.updateMany({ $or:[{ refresh:digest(cookie(req,'tz_refresh')) },{ access:digest(cookie(req,'tz_access')) }] },
    { $set:{revokedAt:new Date()} });
  for (const name of ['tz_access','tz_refresh','tz_signup','tz_state','tz_email']) set(req,res,name,'',0);
  res.sendStatus(204);
}
function authorize(user,roles,owner) {
  if (!user || user.accountStatus !== 'active' || !roles.includes(user.role) ||
    (user.role === 'partner' && user.partnerStatus !== 'approved') ||
    (owner !== undefined && (!owner || String(owner) !== String(user._id)))) fail(403,'FORBIDDEN');
}
const allow = (...roles) => (req,res,next) => { authorize(req.user,roles); next(); };
async function branchAccess(user, branch, roles) {
  authorize(user,['partner','driver']);
  if (!await Branch.exists({_id:branch,status:'active'}) ||
      !await Membership.exists({user:user._id,branch,status:'active',roles:{$in:roles}})) fail(403,'FORBIDDEN');
}
module.exports = { passwordOnly, authenticate, issue, logout, refresh, cookie, set, publicUser, allow, authorize, branchAccess };
