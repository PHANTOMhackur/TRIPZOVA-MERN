const router = require('express').Router();
const mongoose = require('mongoose');
const session = require('./session');
const payments = require('./payments');
const { fail } = require('./core');
const { Command } = require('./models');

router.get('/live',(req,res)=>res.json({live:true}));
router.get('/ready',async (req,res)=>{
  if (mongoose.connection.readyState !== 1 || !req.app.locals.indexesReady) fail(503,'NOT_READY');
  const hello = await mongoose.connection.db.admin().command({hello:1}).catch(()=>fail(503,'NOT_READY'));
  if (!(hello.setName || hello.msg === 'isdbgrid') || !hello.isWritablePrimary) fail(503,'NOT_READY');
  res.json({ready:true,onlinePayments:payments.enabled});
});
// A2 version negotiation. No secrets: mode/version identifiers only.
// payments stays false until an owner-approved payments phase (D1).
router.get('/capabilities',async(req,res)=>{
  const fallback=req.app.locals.bookingPolicy;
  const live=fallback?await require('./policies').live(fallback):null;
  const ownerPolicy=live?.ownerPolicy?require('./ownerPolicy').normalizeOwnerPolicy(live.ownerPolicy):null;
  res.json({google:req.app.locals.settingsV2.google,emailCodes:require('../controllers/authController').emailCodes(),inventory:Boolean(fallback),
    apiVersion:2,inventoryMode:fallback?'v2':'legacy',policyVersion:live?.version||null,payments:payments.enabled,paymentMode:payments.mode,
    ownerPolicyVersion:ownerPolicy?.version||null,
    scope:ownerPolicy?{rides:ownerPolicy.scope.rides,tours:ownerPolicy.scope.tours,
      coupons:ownerPolicy.scope.coupons,rewards:ownerPolicy.scope.rewards}:null,
    safety:ownerPolicy?require('./ownerPolicy').safetyStatus(ownerPolicy):null});
});
router.use('/auth',require('../routes/authRoutes'));
router.get('/me',session.authenticate,(req,res)=>res.json({user:session.publicUser(req.user)}));
router.get('/commands/:key',session.authenticate,async (req,res)=>{
  const records = await Command.find({actor:req.user._id,key:req.params.key}).select('operation result -_id').sort({_id:-1}).limit(21).lean();
  const more=records.length>20; if(more)records.pop();
  if (!records.length) fail(404,'NOT_FOUND');
  res.json({items:records,more});
});
router.get('/branches/:id',session.authenticate,async (req,res)=>{
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(422,'INVALID_BRANCH');
  await session.branchAccess(req.user,req.params.id,['owner','manager','dispatcher','driver']);
  res.json({branch:await mongoose.model('Branch').findById(req.params.id).select('branchCode timezone zones')});
});
router.use(require('./paymentRoutes'));
router.use(['/refunds','/payouts'],(req,res)=>res.status(503).json({code:'ONLINE_PAYMENTS_DISABLED'}));
router.use(require('./contactChange'));
router.use(require('./push').router);
router.use(require('./pulse'));
router.use(require('./names'));
router.use(require('./governance').router);
router.use(require('./evidence'));
router.use(require('./onboarding').router);
// B5 photo staging/moderation. Mounted before help so /control/photos is
// governed by the content scope in photos.js, not the generic /control map.
router.use(require('./photos').router);
// Tranche 4 owner-policy operations (commission agreements, settlements,
// launch gates/metrics, cancellation reviews). Mounted before help/engine
// so its /control, /partner and /driver paths win over generic handlers.
router.use(require('./ownerOps').router);
router.use(require('./help'));
const engine=require('./engine');
router.use(async(req,res,next)=>{
  if(!req.app.locals.bookingPolicy)return next()
  req.bookingPolicy=await require('./policies').live(req.app.locals.bookingPolicy)
  next()
});
router.use(require('./customer').router)
router.use((req,res,next)=>req.bookingPolicy?require('./products').router(req,res,next):next())
router.use((req,res,next)=>req.bookingPolicy?engine(req,res,next):next())
module.exports = router;

