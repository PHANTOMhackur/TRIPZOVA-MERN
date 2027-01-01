// Prints a new key pair for phone alerts. Run once, then put both lines in
// Render. Making a new pair later switches off alerts people already allowed.
const {generateKeyPairSync}=require('node:crypto')
const {x,y,d}=generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'})
console.log('VAPID_PUBLIC_KEY='+Buffer.concat([Buffer.from([4]),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64url'))
console.log('VAPID_PRIVATE_KEY='+d)
