const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { sendPasswordResetEmail } = require('../services/emailService');
const providers = require('../services/providers');
const { validatePassword } = require('./authController');
const { digest,secret,fail } = require('../v2/core');

async function forgotPassword(req,res) {
  const token = secret();
  const user = await User.findOneAndUpdate({email:req.body.email.trim().toLowerCase(),authProvider:'local',accountStatus:'active'},
    {$set:{resetPasswordToken:digest(token),resetPasswordExpires:new Date(Date.now()+900000)}});
  if (user) {
    const resetUrl = req.app.locals.settingsV2.origins[0]+'/reset-password';
    // Provider boundary (A4): disabled outside test/live+allow, in which
    // case sendPasswordResetEmail is never invoked.
    providers.dispatch('mail-reset',()=>sendPasswordResetEmail({to:user.email,resetUrl,token}))
      .then(r=>{if(r.status==='failed')console.warn('{"event":"reset.delivery.failed"}')});
  }
  res.json({message:'If eligible, you will receive a reset code by email.'});
}
async function resetPassword(req,res) {
  const {token,password} = req.body;
  validatePassword(password);
  if (!/^[a-f0-9]{64}$/.test(token)) fail(400,'INVALID_RESET_CODE');
  const hash = await bcrypt.hash(password,12);
  const result = await User.updateOne({authProvider:'local',accountStatus:'active',resetPasswordToken:digest(token),
    resetPasswordExpires:{$gt:new Date()}},{$set:{password:hash},$unset:{resetPasswordToken:1,resetPasswordExpires:1},$inc:{authVersion:1}});
  if (!result.matchedCount) fail(400,'INVALID_RESET_CODE');
  res.json({success:true,message:'Password reset successfully'});
}
module.exports = {forgotPassword,resetPassword};
