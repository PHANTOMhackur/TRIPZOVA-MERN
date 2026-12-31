import test from 'node:test'
import assert from 'node:assert/strict'
import {resolvePrediction,placeParams} from './src/customer/places.js'
test('selected prediction fetches only location fields and retains its ID',async()=>{
 let country='IN'
 const prediction={toPlace:()=>({id:'verified',formattedAddress:'Station Road, Gujarat',location:{lat:()=>22,lng:()=>72},addressComponents:[{types:['country'],shortText:country}],fetchFields:async({fields})=>assert.deepEqual(fields,['formattedAddress','location','addressComponents'])})}
 const p=await resolvePrediction(prediction)
 assert.equal(placeParams('from',p).fromPlaceId,'verified')
 country='US'
 await assert.rejects(resolvePrediction(prediction))
})
