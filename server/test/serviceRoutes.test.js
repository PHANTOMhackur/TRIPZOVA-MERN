const test=require('node:test')
const assert=require('node:assert/strict')
const {resolveJourney}=require('../v2/serviceRoutes')
process.env.GOOGLE_PLACES_SERVER_KEY='fixture'
const mockPlace=url=>Response.json({id:url.split('/').pop(),formattedAddress:'Fixture address',location:{latitude:21,longitude:72},addressComponents:[{types:['country'],shortText:'IN'}]})
const points=Object.fromEntries(['A','B','C'].map(k=>[k,{placeId:'id'+k,address:'Area '+k}]))
const policy={version:'fixture',rates:{car:{approved:true,depot:'A'}},servicePoints:{car:points},routes:{'A>B':{meters:500,seconds:60}}}
const input={from:'x',to:'y',fromPlaceId:'idA',toPlaceId:'idC',stops:['z'],stopIds:['idB'],trip:'round_trip'}
test('approved stops, directed return, cache and immutable publication',async()=>{
 let calls=0
 const send=async url=>{if(url.startsWith('https://places.'))return mockPlace(url);calls++;return {ok:true,json:async()=>({routes:[{distanceMeters:1234,duration:'95s'}]})}}
 const result=await resolveJourney(policy,'car',input,send,'fixture')
 assert.deepEqual(result.input.stops,['B'])
 assert.equal(result.policy.routes['A>B'].meters,500)
 assert.equal(result.policy.routes['B>C'].seconds,95)
 assert.equal(result.policy.routes['C>A'].meters,1234)
 await resolveJourney(policy,'car',input,send,'fixture')
 assert.equal(calls,2)
 assert.equal(policy.routes['B>C'],undefined)
})
test('reject uncovered stops before provider calls and fail closed on outage',async()=>{
 let calls=0
 const fail=async url=>{if(url.startsWith('https://places.'))return mockPlace(url);calls++;throw Error('offline')}
 await assert.rejects(resolveJourney(policy,'car',{...input,stopIds:['unknown']},fail,'fixture'),{publicCode:'OUTSIDE_SERVICE_AREA'})
 assert.equal(calls,0)
 await assert.rejects(resolveJourney({...policy,version:'offline'},'car',input,fail,'fixture'),{publicCode:'ROUTING_UNAVAILABLE'})
 assert.equal(calls,1)
})
