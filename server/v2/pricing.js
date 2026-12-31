const { fail, digest } = require('./core');
const owner = require('./ownerPolicy');
const { isObjectIdOrHexString } = require('mongoose');
const check = (ok,code='INVALID_INPUT',status=422) => { if (!ok) fail(status,code); };
const integer = n => Number.isSafeInteger(n) && n >= 0;
const id = x => typeof x === 'string' && isObjectIdOrHexString(x);
function date(x) {
  check(typeof x==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{3})?)?(Z|[+-]\d\d:\d\d)$/.test(x));
  const d=new Date(x);
  check(Number.isFinite(+d) && Number.isFinite(Date.parse(x.slice(0,10))) && new Date(x.slice(0,10)).toISOString().slice(0,10)===x.slice(0,10));
  return d;
}
function policy(p) {
  const keys='quoteSec holdSec responseSec contactSec dutySec restSec turnaroundSec commissionBps pinAttempts'.split(' ');
  check(p?.version && keys.every(k=>integer(p[k])) && p.commissionBps<=10000 &&
    p.quoteSec && p.holdSec && p.responseSec && p.pinAttempts && p.dutySec &&
    ['instant','request'].includes(p.confirmation) && typeof p.cashEnabled==='boolean' &&
    Array.isArray(p.cancellation) && p.cancellation[0]?.minSec===0 &&
    p.cancellation.every((b,i)=>integer(b.minSec)&&integer(b.feePaise)&&(!i||b.minSec>p.cancellation[i-1].minSec)),
    'POLICY_UNAVAILABLE',503);
  // Tranche 3: an embedded ownerPolicy must validate and agree with the
  // booking policy's commission/duty fields, so a quote can never snapshot
  // two different commercial rules. Absent ownerPolicy = legacy policy.
  if (p.ownerPolicy !== undefined) {
    const op = owner.normalizeOwnerPolicy(p.ownerPolicy);
    check(p.commissionBps === owner.commissionRateBps(op) && p.dutySec <= op.duty.maxDutySec,
      'POLICY_UNAVAILABLE', 503);
  }
  return p;
}
// Approved, directed, versioned route matrix. Never infer a reverse route.
function price(p,v,input,now=Date.now()) {
  policy(p);
  const op = p.ownerPolicy !== undefined ? owner.normalizeOwnerPolicy(p.ownerPolicy) : undefined;
  check(p.cashEnabled&&p.features?.reservations!==false&&
    (input.timing!=='immediate'||p.features?.immediate!==false)&&
    (!op||op.scope.rides&&(input.timing!=='immediate'||op.scope.immediate))&&
    (!p.bookingTypes||p.bookingTypes.includes(input.trip)),'SERVICE_DISABLED',409);
  const {from,to,trip,riders,bags,kind,key,timing}=input;
  // Tranche 16: optional pickup/drop label + coordinates (India bounds).
  // Descriptive metadata snapshotted on the journey; pricing below still
  // requires an approved route-matrix leg for from>to.
  for(const side of ['from','to']){
    const label=input[side+'Label'],state=input[side+'State'];
    const lat=input[side+'Lat'],lng=input[side+'Lng'];
    check(label===undefined||(typeof label==='string'&&label.trim()&&label.length<=200));
    check(state===undefined||(typeof state==='string'&&state.trim()&&state.length<=60));
    check((lat===undefined)===(lng===undefined)&&
      (lat===undefined||(Number.isFinite(lat)&&Number.isFinite(lng)&&
        lat>=6&&lat<=38&&lng>=68&&lng<=98)));
  }
  check([from,to,key].every(x=>typeof x==='string'&&/^[\w-]{1,128}$/.test(x)) && from!==to &&
    ['one_way','round_trip','rental'].includes(trip) && ['scheduled','immediate'].includes(timing) &&
    integer(riders)&&riders>0&&integer(bags));
  check(v.seatCapacity>=riders && v.luggageCapacity>=bags &&
    ({exact:String(v._id),category:v.categoryKey,model:v.modelKey})[kind]===key,'UNSUITABLE',409);
  if(p.googlePairs)check(p.routeExpiresAt>now,'ROUTE_EXPIRED',503);
  const rate=p.rates?.[v._id];
  const validUntil=Date.parse(p.validUntil);
  check(rate && validUntil>now && rate.depot && p.matrixVersion,'PRICING_UNAVAILABLE',503);
  if (op) {
    // Partner fares need admin approval before publication; no surge and no
    // night charge at launch, whatever a rate row tries to carry.
    check(!op.fare.requireRateApproval || rate.approved===true,'RATE_NOT_APPROVED',409);
    check(!(rate.surgeBps>0||rate.surgePaise>0),'SURGE_DISABLED',409);
    check(!(rate.nightPaise>0||rate.nightChargePaise>0),'NIGHT_CHARGE_DISABLED',409);
  }
  const route=(a,b)=>{
    if(a===b)return {seconds:0,meters:0};
    const leg=p.routes?.[a+'>'+b];
    check(integer(leg?.meters)&&leg.meters>0&&integer(leg.seconds)&&leg.seconds>0,'ROUTE_UNAVAILABLE',503);
    return leg;
  };
  const stops=input.stops??[]
  check(Array.isArray(stops)&&stops.length<=8&&stops.every(k=>typeof k==='string'&&/^[\w-]{1,128}$/.test(k)))
  const points=[from,...stops,to],legs=[]
  const approach=route(rate.depot,from),out={meters:0,seconds:0}
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i]
    check(a!==b)
    const part=route(a,b)
    out.meters+=part.meters;out.seconds+=part.seconds
    legs.push({from:p.routeLabels?.[a]||a,to:p.routeLabels?.[b]||b,distanceMeters:part.meters,seconds:part.seconds})
  }
  check(integer(out.meters)&&integer(out.seconds))
  const round=trip==='round_trip',rental=trip==='rental';
  const back=round?route(to,from):{seconds:0,meters:0};
  if(round)legs.push({from:p.routeLabels?.[to]||to,to:p.routeLabels?.[from]||from,distanceMeters:back.meters,seconds:back.seconds})
  const home=route(round?from:to,rate.depot);
  const pickup=timing==='immediate'?now+1000*(approach.seconds+p.responseSec+p.holdSec):+date(input.pickupAt);
  check(timing!=='immediate'||!input.pickupAt);
  const start=pickup-1000*approach.seconds;
  check(start>now && round===Boolean(input.returnAt) && rental===(input.minutes!==undefined));
  const wait=input.waitMinutes??0;
  check(integer(wait));
  let finish=pickup+1000*(out.seconds+wait*60);
  if(round){
    const ret=+date(input.returnAt);
    check(ret>=finish);
    finish=ret+back.seconds*1000;
  }
  if(rental){
    check(integer(input.minutes)&&input.minutes*60>=out.seconds+wait*60);
    finish=pickup+input.minutes*60000;
  }
  const end=finish+1000*(home.seconds+p.turnaroundSec);
  check(end<=validUntil && end-start<=p.dutySec*1000,'OUTSIDE_POLICY',409);
  const meters=out.meters+back.meters;
  const lines=[];
  function add(label,n){
    check(integer(n),'PRICING_UNAVAILABLE',503);
    lines.push({label,amountPaise:n});
  }
  const fixed=stops.length?undefined:rate.fixed?.[trip+':'+from+'>'+to];
  if(rental){
    const r=rate.rental;
    check(r && [r.minutes,r.meters,r.extraKm,r.extraMinute].every(integer),'RENTAL_UNAVAILABLE',503);
    add('package',r.base);
    // Extra km/hour: block charging when the approved tariff is absent
    // (zero) instead of silently giving the overage away or inventing one.
    if(op){
      add('extra distance',owner.extraCharge({kind:'km',quantity:Math.max(0,meters-r.meters),tariffPaise:r.extraKm}));
      add('extra time',owner.extraCharge({kind:'minute',quantity:Math.max(0,input.minutes-r.minutes),tariffPaise:r.extraMinute}));
    }else{
      add('extra distance',Math.ceil(Math.max(0,meters-r.meters)*r.extraKm/1000));
      add('extra time',Math.max(0,input.minutes-r.minutes)*r.extraMinute);
    }
  } else if(fixed!==undefined) add('fixed',fixed);
  else {
    check(integer(rate.minimumKm)&&integer(rate.perKm)&&(!op||rate.perKm>0),'PRICING_UNAVAILABLE',503);
    // No universal minimum km: a vehicle/route minimum applies only when
    // specifically approved; otherwise the owner default (0) applies.
    const minimumKm=op&&rate.minimumKmApproved!==true?op.fare.minimumKmDefault:rate.minimumKm;
    add('distance',Math.ceil(Math.max(meters,minimumKm*1000)*rate.perKm/1000));
  }
  for(const name of ['allowance','tolls','parking','additional']) add(name,rate[name]);
  add('waiting',wait*rate.waitMinute);
  if(op)add('night',op.fare.nightChargePaise);
  const total=lines.reduce((n,l)=>n+l.amountPaise,0);
  check(integer(total)&&lines[0].amountPaise>0,'PRICING_UNAVAILABLE',503);
  const journey={...input,...(input.stops?{stops:[...input.stops]}:{}),pickupAt:new Date(pickup).toISOString()};
  return {legs,vehicle:v._id,branch:v.branch,partner:v.partner,journey,start:new Date(start),end:new Date(end),
    finish:new Date(finish),meters,seconds:out.seconds+back.seconds,promise:{kind,key},
    rateVersion:p.version,policyVersion:p.version,routeEvidence:p.matrixVersion,
    fingerprint:digest(JSON.stringify({journey,lines,version:p.version})),breakdown:lines,totalPaise:total,
    expiresAt:new Date(Math.min(start,now+p.quoteSec*1000,p.routeExpiresAt??Infinity)),terms:{
      version:p.version,allowPickupCash:p.allowPickupCash===true,cashEnabled:p.cashEnabled,commissionBps:p.commissionBps,
      // Snapshot copies, never references: later policy edits cannot mutate
      // a quote that was already sold under these terms.
      cancellation:structuredClone(p.cancellation),contactSec:p.contactSec,confirmation:p.confirmation,
      ...(op?{ownerPolicy:owner.snapshotOwnerPolicy(op),
        cancellationRule:structuredClone(op.cancellation),
        fare:owner.fareBreakdown(op,{totalPaise:total,lines})}:{})
    }};
}
module.exports={price,check,integer,id,date,policy};
