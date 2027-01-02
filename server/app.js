const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { config, trace, guard, errors } = require('./v2/core');

module.exports = function createApp(adapters={}) {
  if(process.env.NODE_ENV!=='test')require('./config/isolation').verify()
  const settings = config(process.env);
  const app = express();
  app.locals.settingsV2 = settings;
  const {email,sms,whatsapp}=adapters
  // External message adapters are never installed by the development entry point.
  app.locals.providers=process.env.NODE_ENV==='production'||process.env.NODE_ENV==='test'?{email,sms,whatsapp}:{}
  if(adapters.scanner&&adapters.retentionSec){
    app.locals.scanEvidence=bytes=>adapters.scanner.scan(bytes)
    app.locals.retentionSec=adapters.retentionSec
    app.locals.evidenceStore=adapters.evidenceStore
  }
  if(adapters.photoStageProvider)app.locals.photoStageProvider=adapters.photoStageProvider
  if(process.env.TRIPZOVA_INVENTORY==='v2'){
    app.locals.bookingPolicy=require('./v2/pricing').policy(JSON.parse(process.env.TRIPZOVA_POLICY_JSON || '{}'));
  } else if(process.env.TRIPZOVA_INVENTORY && process.env.TRIPZOVA_INVENTORY!=='legacy')throw Error('Unknown inventory mode');
  app.set('trust proxy', 1);
  app.use(trace);
  app.use(helmet());
  app.use(cors({ origin:settings.origins, credentials:true }));
  app.use(express.json({limit:'1mb',verify:(req,res,buf)=>{req.rawBody=buf}}));
  app.use(express.urlencoded({extended:false,limit:'1mb'}));
  app.use(guard);
  app.use(require('./config/passport').initialize());
  // Every visitor reaches this server through the website's proxy, so the last
  // address is shared by all of them. Count each visitor by the first address
  // in the chain. That one can be faked by calling the server directly, so a
  // second, higher limit still counts the address that really connected.
  const visitor = req => {
    const first = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return rateLimit.ipKeyGenerator(require('node:net').isIP(first) ? first : req.ip || 'unknown');
  };
  const windowed = (max, keyGenerator) => rateLimit({windowMs:900000,max,standardHeaders:true,legacyHeaders:false,...(keyGenerator && {keyGenerator})});
  const limit = max => [windowed(max*10),windowed(max,visitor)];
  app.get('/',(req,res)=>res.json({success:true,health:'/api/health'}));
  // Starts a sleeping free server by a normal page visit (client/src/wake.js).
  app.get('/api/wake',(req,res)=>res.redirect(302,settings.origins[0]));
  app.get('/api/health',(req,res)=>res.json({success:true}));
  app.use('/api/contact',limit(12));
  // Open pages ask /pulse every few seconds (client/src/live.js). Many phones
  // share one address, so those small questions have their own, higher limit.
  const pulse=/^\/api\/v2\/pulse\/?$/,general=limit(600);
  app.use('/api/v2/pulse',limit(3000));
  app.use('/api',...general.map(run=>(req,res,next)=>pulse.test(req.originalUrl.split('?')[0])?next():run(req,res,next)));
  app.use(['/api/auth/login','/api/v2/auth/login','/api/auth/forgot-password','/api/v2/auth/forgot-password',
    '/api/auth/phone-login','/api/v2/auth/phone-login','/api/auth/reset-password','/api/v2/auth/reset-password'],
    rateLimit({windowMs:900000,max:10,keyGenerator:req=>{
      const identifier = req.body?.email || req.body?.phone || req.body?.token;
      return require('./v2/core').digest(String(typeof identifier === 'string' ? identifier.trim().toLowerCase() : 'invalid'));
    }}));
  app.use(['/api/auth','/api/v2/auth','/api/users/register'],limit(60));
  app.use('/api/v2',require('./v2/router'));
  // A2 writer fence: in V2 inventory mode every legacy mutating route is
  // refused so legacy and V2 writers can never run at the same time.
  // Explicit allowlist only: shared auth (including registration) and the
  // public contact intake. Legacy reads stay available for rollback checks.
  const legacyWriteAllowlist=[
    /^\/api\/v2(\/|$)/,
    /^\/api\/auth(\/|$)/,
    /^\/api\/users\/register$/,
    /^\/api\/contact\/?$/
  ];
  app.use('/api',(req,res,next)=>{
    if(!app.locals.bookingPolicy||['GET','HEAD','OPTIONS'].includes(req.method))return next();
    if(legacyWriteAllowlist.some(pattern=>pattern.test(req.originalUrl.split('?')[0])))return next();
    return res.status(409).json({code:'USE_V2_INVENTORY'});
  });
  app.use('/api/admin',(req,res,next)=>res.status(403).json({code:'USE_CONTROL'}));
  for (const [path,name] of Object.entries({auth:'auth',users:'user',admin:'admin',bookings:'booking',
    partners:'partner',vehicles:'vehicleSearch',contact:'contact'})) {
    app.use('/api/'+path,require('./routes/'+name+'Routes'));
  }
  app.use((req,res)=>res.status(404).json({code:'NOT_FOUND',requestId:req.id}));
  app.use(errors);
  return app;
};
