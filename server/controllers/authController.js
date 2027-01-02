const bcrypt = require('bcryptjs');
const passport = require('../config/passport');
const User = require('../models/User');
const { Challenge } = require('../v2/models');
const { fail, secret, digest } = require('../v2/core');
const { issue, cookie, set, publicUser } = require('../v2/session');
const { randomInt } = require('node:crypto');
const providers = require('../services/providers');
const { sendMail, mailConfigured } = require('../services/emailService');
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
  // Codes only: a refusal here is usually MSG91 settings, not the visitor.
  if (!outcome.result.ok || outcome.result.data?.type !== 'success') console.warn('OTP_REFUSED',Number(outcome.result.data?.code)||0);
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
// Free sign-up for customers: a six-digit code by email. The code only works
// in the browser that asked for it, five tries at most.
const emailCodes = (e=process.env) => providers.enabled('mail-code',e) && mailConfigured(e);
const emailProof = (nonce,email,code) => digest('email-code:'+nonce+':'+email+':'+code);
async function sendEmailCode(req,res) {
  const email = req.body.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(422,'INVALID_IDENTITY');
  if (!emailCodes()) fail(503,'EMAIL_UNAVAILABLE');
  const nonce = secret(), code = String(randomInt(1000000)).padStart(6,'0');
  await Challenge.create({purpose:'email-signup',digest:digest(nonce),callbackProof:emailProof(nonce,email,code),
    attempts:0,expiresAt:new Date(Date.now()+2*lifetime)});
  // The reply is the same either way; only the inbox owner learns of an account.
  const known = await User.exists({email});
  const result = await providers.dispatch('mail-code',()=>sendMail('mail-code',known
    ?{to:email,subject:'You already have a TRIPZOVA account',text:'Someone tried to create a TRIPZOVA account with this email, but you already have one. Sign in, or use "Forgot password" on the sign-in page. If this was not you, ignore this email.'}
    :{to:email,subject:code+' is your TRIPZOVA code',text:'Your TRIPZOVA sign-up code is '+code+'. It works for 10 minutes. If you did not ask for it, ignore this email.'}));
  if (result.status !== 'sent' || !result.result.sent) fail(503,'EMAIL_UNAVAILABLE');
  set(req,res,'tz_email',nonce,2*lifetime);
  res.json({message:'We sent a code to your email. Check the spam folder too.'});
}
async function checkEmailCode(req,res,email,code) {
  const nonce = cookie(req,'tz_email'), live = {purpose:'email-signup',digest:digest(nonce),consumedAt:null,expiresAt:{$gt:new Date()}};
  const row = nonce && /^\d{6}$/.test(code||'') && await Challenge.findOneAndUpdate({...live,attempts:{$lt:5}},{$inc:{attempts:1}});
  if (!row || row.callbackProof !== emailProof(nonce,email,code)) fail(422,'EMAIL_CODE_INVALID');
  if (!(await Challenge.updateOne(live,{$set:{consumedAt:new Date()}})).modifiedCount) fail(422,'EMAIL_CODE_INVALID');
  set(req,res,'tz_email','',0);
}
// A signed-in person verifies their own mobile later (needed to become a driver).
async function attachPhone(req,res) {
  const number = await verifyPhone(req.body.msg91AccessToken,req.body.phone,'attach');
  const user = await User.findOneAndUpdate({_id:req.user._id,accountStatus:'active',phoneVerified:{$ne:true}},
    {$set:{phone:number,phoneVerified:true},$unset:{contactPhone:1}},{returnDocument:'after'});
  if (!user) fail(409,'PHONE_ALREADY_VERIFIED');
  res.json({success:true,user:publicUser(user)});
}
async function register(req,res,google=false) {
  const {role='customer',city,address,password,msg91AccessToken,emailCode} = req.body;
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
  // Customers may prove an email instead of a mobile: by code, or by Google,
  // which has already checked it. Partners always verify their mobile.
  const free = !msg91AccessToken;
  if (free && role === 'partner') fail(422,'PHONE_VERIFICATION_REQUIRED');
  if (free && !/^(\+?91)?[6-9]\d{9}$/.test(req.body.phone)) fail(422,'INVALID_PHONE');
  if (free && !google) await checkEmailCode(req,res,identity.email,emailCode);
  const number = free ? phone(req.body.phone) : await verifyPhone(msg91AccessToken,req.body.phone,'registration');
  if (google) {
    const consumed = await Challenge.updateOne({purpose:'signup',digest:digest(cookie(req,'tz_signup')),
      consumedAt:null,expiresAt:{$gt:new Date()}},{$set:{consumedAt:new Date()}});
    if (!consumed.matchedCount) invalid();
    set(req,res,'tz_signup','',0);
  }
  const user = await User.create({...identity,role,city,address,...(free?{contactPhone:number}:{phone:number,phoneVerified:true}),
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
module.exports = { emailCodes,sendEmailCode,attachPhone,loginUser,loginWithPhoneOTP,verifyPhoneOTP,register,validatePassword,googleAuth:page(googleAuth),googleCallback:page(googleCallback),finish:page(finish) };
