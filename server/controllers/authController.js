const bcrypt = require('bcryptjs');
const passport = require('../config/passport');
const User = require('../models/User');
const { Challenge } = require('../v2/models');
const { fail, secret, digest } = require('../v2/core');
const { issue, cookie, set } = require('../v2/session');
const lifetime = 5 * 60000;
const invalid = () => fail(401,'INVALID_CREDENTIALS');
function phone(value) {
  const national = String(value).replace(/^\+?91(?=\d{10}$)/,'');
  if (!/^[6-9]\d{9}$/.test(national)) invalid();
  return '91'+national;
}
async function verifyPhone(token, expected, purpose) {
  const clean = token.trim();
  // Provider boundary (A4): no MSG91 call unless test/live + key present.
  const outcome = await require('../services/providers').verifyOtpToken(clean);
  if (outcome.status==='disabled') fail(503,'OTP_UNAVAILABLE');
  if (!outcome.result.ok) invalid();
  const data = outcome.result.data;
  if (data.type !== 'success' || data.success === false || data.hasError) invalid();
  const number = phone(data.data?.identifier || data.identifier || data.mobile || data.message);
  if (expected && phone(expected) !== number) invalid();
  // A verified provider proof is spent globally, not just within one endpoint.
  try {
    await Challenge.create({purpose,digest:digest('otp:'+clean),expiresAt:new Date(Date.now()+86400000),consumedAt:new Date()});
  } catch (err) { if (err.code === 11000) invalid(); throw err; }
  return number;
}
async function loginUser(req,res) {
  const {email,password} = req.body;
  const user = await User.findOne({email:email.trim().toLowerCase()});
  if (!user?.password || user.authProvider !== 'local' || !await bcrypt.compare(password,user.password)) invalid();
  return issue(req,res,user);
}
async function loginWithPhoneOTP(req,res) {
  const number = await verifyPhone(req.body.msg91AccessToken,req.body.phone,'login');
  const user = await User.findOne({phone:number,phoneVerified:true});
  if (!user || user.role === 'admin') invalid();
  return issue(req,res,user);
}
async function verifyPhoneOTP(req,res) {
  await verifyPhone(req.body.accessToken,req.body.phone,'verify');
  res.json({success:true});
}
function validatePassword(password) {
  if (password.length < 8 || Buffer.byteLength(password)>72) fail(422,'INVALID_PASSWORD_LENGTH');
}
async function register(req,res,google=false) {
  const {role='customer',city,address,password,msg91AccessToken} = req.body;
  if (!['customer','traveller','partner'].includes(role)) fail(403,'FORBIDDEN');
  if (role === 'partner' && (!city || !address)) fail(422,'PARTNER_ADDRESS_REQUIRED');
  let identity;
  if (google) {
    const proof = await Challenge.findOne({purpose:'signup',digest:digest(cookie(req,'tz_signup')),
      consumedAt:null,expiresAt:{$gt:new Date()}});
    if (!proof) invalid();
    identity = proof.toObject().identity;

  } else {
    validatePassword(password);
    const {firstName,lastName,email} = req.body;
    identity = {firstName,lastName,email:email.trim().toLowerCase()};
  }
  if (!identity.firstName || !identity.lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email) ||
      /[<>]/.test(identity.firstName+identity.lastName+identity.email)) fail(422,'INVALID_IDENTITY');
  const verified = await verifyPhone(msg91AccessToken,req.body.phone,'registration');
  if (google) {
    const consumed = await Challenge.updateOne({purpose:'signup',digest:digest(cookie(req,'tz_signup')),
      consumedAt:null,expiresAt:{$gt:new Date()}},{$set:{consumedAt:new Date()}});
    if (!consumed.matchedCount) invalid();
    set(req,res,'tz_signup','',0);
  }
  const user = await User.create({...identity,role,city,address,phone:verified,phoneVerified:true,
    partnerStatus:role==='partner'?'pending':'not_applicable',authProvider:google?'google':'local',
    password:google?undefined:await bcrypt.hash(password,12)});
  return issue(req,res,user);
}

// A private browser nonce never travels through Google. Only its digest is OAuth state.
// Finish on the frontend proxy origin so the API callback host need not share cookies.
async function googleAuth(req,res,next) {
  if (!req.app.locals.settingsV2.google) fail(503,'GOOGLE_UNAVAILABLE');
  const nonce = secret(), state = digest(nonce);
  await Challenge.create({purpose:'oauth',digest:state,expiresAt:new Date(Date.now()+lifetime)});
  set(req,res,'tz_state',nonce,lifetime);
  return passport.authenticate('google',{scope:['profile','email'],state,session:false})(req,res,next);
}
// A person is looking at these responses, so failures return to the sign-in
// page with a reason instead of raw JSON. API clients still get the error.
const toLogin=(req,res,reason)=>res.redirect(req.app.locals.settingsV2.origins[0]+'/login?google='+reason);
const page=handler=>async(req,res,next)=>{
  try { return await handler(req,res,next); }
  catch (err) {
    if (!req.get('accept')?.includes('text/html') || !err.publicCode) throw err;
    return toLogin(req,res,err.publicCode==='EXPLICIT_LINK_REQUIRED'?'existing':'failed');
  }
};
async function googleCallback(req,res,next) {
  if (req.query.error === 'access_denied') return toLogin(req,res,'cancelled');
  const {state,code} = req.query;
  if (!req.app.locals.settingsV2.google || typeof state !== 'string' || !/^[a-f0-9]{64}$/.test(state) ||
      typeof code !== 'string' || !code) invalid();
  const challenge = await Challenge.findOneAndUpdate({digest:state,purpose:'oauth',consumedAt:null,
    expiresAt:{$gt:new Date()}},{$set:{consumedAt:new Date()}});
  if (!challenge) invalid();
  return passport.authenticate('google',{session:false},(error,identity) => {
    if ((error || !identity) && req.get('accept')?.includes('text/html')) return toLogin(req,res,'failed');
    if (error || !identity) return next(Object.assign(Error(),{status:401}));
    // Require both the starting browser cookie and the callback browser's proof.
    // A forwarded authorization link alone must never let its sender log in.
    const proof = secret(), nonce = secret();
    const origin = req.app.locals.settingsV2.origins[0];
    Challenge.updateOne({_id:challenge._id},{$set:{identity,purpose:'verified',callbackProof:digest(proof)}})
      .then(()=>{
        res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action "+origin+"; script-src 'nonce-"+nonce+"'");
        res.set('Referrer-Policy','strict-origin');
        res.type('html').send('<!doctype html><title>Signing in</title><form method="post" action="'+origin+
          '/api/auth/google/finish"><input type="hidden" name="proof" value="'+proof+
          '"><button>Continue</button></form><script nonce="'+nonce+'">document.forms[0].submit()</script>');
      }).catch(next);
  })(req,res,next);
}
async function finish(req,res) {
  const origin = req.app.locals.settingsV2.origins[0];
  const proof = await Challenge.findOneAndUpdate({purpose:'verified',callbackProof:digest(req.body.proof),digest:digest(cookie(req,'tz_state')),
    expiresAt:{$gt:new Date()}},{$set:{purpose:'finished'}});
  if (!proof) invalid();
  set(req,res,'tz_state','',0);
  const identity = proof.toObject().identity;
  const user = await User.findOne({googleId:identity.googleId});
  if (user) {
    if (user.email !== identity.email || user.authProvider !== 'google') invalid();
    await issue(req,res,user,true);
    return res.redirect(origin+'/google-success');
  }
  if (await User.exists({email:identity.email})) fail(409,'EXPLICIT_LINK_REQUIRED');
  const nonce = secret();
  await Challenge.create({purpose:'signup',identity,digest:digest(nonce),expiresAt:new Date(Date.now()+lifetime)});
  set(req,res,'tz_signup',nonce,lifetime);
  res.redirect(origin+'/google-account-type');
}
module.exports = { loginUser,loginWithPhoneOTP,verifyPhoneOTP,register,validatePassword,googleAuth:page(googleAuth),googleCallback:page(googleCallback),finish:page(finish) };
