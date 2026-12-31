const {check,integer}=require('./pricing');
const {digest}=require('./core');

// Only the operator-defined graph can cause provider calls. Never route arbitrary
// client text or contact a provider inside a retryable booking transaction.
async function resolveRoutes(policy,apiKey,send=fetch){
  if(!policy?.googlePairs)return policy;
  check(apiKey && Array.isArray(policy.googlePairs) && policy.googlePairs.length &&
    integer(policy.routeLifetimeSec) && policy.routeLifetimeSec>0,'ROUTING_CONFIG',503);
  const routes={};
  for(const pair of policy.googlePairs){
    check(typeof pair==='string' && /^[\w-]+>[\w-]+$/.test(pair),'ROUTING_CONFIG',503);
    const [from,to]=pair.split('>');
    const origin=policy.placeIds?.[from], destination=policy.placeIds?.[to];
    check(typeof origin==='string'&&origin&&typeof destination==='string'&&destination,'ROUTING_CONFIG',503);
    const response=await send('https://routes.googleapis.com/directions/v2:computeRoutes',{
      method:'POST',signal:AbortSignal.timeout(8000),
      headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,
        'X-Goog-FieldMask':'routes.distanceMeters,routes.duration'},
      body:JSON.stringify({origin:{placeId:origin},destination:{placeId:destination},travelMode:'DRIVE'})
    });
    check(response.ok,'ROUTING_UNAVAILABLE',503);
    const leg=(await response.json()).routes?.[0];
    check(integer(leg?.distanceMeters)&&leg.distanceMeters>0&&/^\d+(\.\d+)?s$/.test(leg.duration),'ROUTING_UNAVAILABLE',503);
    const seconds=Math.ceil(parseFloat(leg.duration));
    check(integer(seconds)&&seconds>0,'ROUTING_UNAVAILABLE',503);
    routes[pair]={meters:leg.distanceMeters,seconds};
  }
  return {...policy,routes,matrixVersion:digest(JSON.stringify(routes)),
    routeExpiresAt:Date.now()+policy.routeLifetimeSec*1000};
}
async function prepare(app){
  const settings=app.locals.bookingPolicy;
  if(!settings?.googlePairs)return;
  const refresh=async()=>{
    app.locals.bookingPolicy=await resolveRoutes(settings,process.env.GOOGLE_ROUTES_SERVER_KEY);
  };
  await refresh();
  async function tick(){
    try{await refresh();}catch{console.warn('{"event":"routes.refresh.failed"}');}
    setTimeout(tick,Math.min(2147483647,settings.routeLifetimeSec*500)).unref();
  }
  setTimeout(tick,Math.min(2147483647,settings.routeLifetimeSec*500)).unref();
}
module.exports={prepare,resolveRoutes};
