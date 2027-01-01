const router = require('express').Router();
const { fields } = require('../v2/core');
const auth = require('../controllers/authController');
const session = require('../v2/session');
const password = require('../controllers/passwordController');
// Few codes per address, so nobody can flood an inbox or guess a code.
const codeLimit = require('express-rate-limit')({windowMs:900000,max:5,
  keyGenerator:req=>require('../v2/core').digest(req.body.email.trim().toLowerCase())});
router.post('/login',fields('email password'),auth.loginUser);
router.post('/phone-login',fields('phone msg91AccessToken'),auth.loginWithPhoneOTP);
router.post('/otp/verify',fields('accessToken','phone'),auth.verifyPhoneOTP);
router.get('/google',auth.googleAuth);
router.get('/google/callback',auth.googleCallback);
router.post('/google/finish',fields('proof'),auth.finish);
router.post(['/google/create','/google/complete'],fields('phone','msg91AccessToken role city address'),(req,res)=>auth.register(req,res,true));
router.post('/email-code',fields('email'),codeLimit,auth.sendEmailCode);
router.post('/verify-phone',session.authenticate,fields('phone msg91AccessToken'),auth.attachPhone);
router.post('/register',fields('firstName lastName email password phone','msg91AccessToken emailCode role city address'),(req,res)=>auth.register(req,res));
router.post('/forgot-password',fields('email'),password.forgotPassword);
router.post('/reset-password',fields('token password'),password.resetPassword);
router.post('/refresh',session.refresh);
router.post('/logout',session.logout);
router.get('/me',session.authenticate,(req,res)=>res.json({success:true,user:session.publicUser(req.user)}));
module.exports = router;
