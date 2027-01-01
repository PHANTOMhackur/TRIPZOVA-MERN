// Public car photos on the existing Cloudinary account. A photo is re-encoded
// first and shown to customers only after staff approve it (v2/photos.js).
const {createHash}=require('node:crypto')
const providers=require('./providers')
const images=require('./images')
const {cloudinary,configureCloudinary}=require('../config/cloudinary')
const DAYS=30

// The same request always gives the same name, so a retry never uploads twice.
const nameOf=({owner,vehicle,requestKey},e)=>(e.CLOUDINARY_VEHICLE_FOLDER||'tripzova/vehicles').replace(/^\/+|\/+$/g,'')+'/'+
  createHash('sha256').update([owner,vehicle,requestKey].join(':')).digest('hex').slice(0,40)

function adapters(e=process.env,uploader=cloudinary.uploader){
  if(!providers.enabled('photos',e)||!configureCloudinary(e))return {}
  return {photoStageProvider:{needsFile:true,
    prepare:file=>images.clean(file.buffer,file.mimetype,{max:1600,to:'image/jpeg'}),
    async stage({bytes,...request}){
      const result=await new Promise((done,fail)=>uploader.upload_stream(
        {public_id:nameOf(request,e),resource_type:'image',overwrite:true,timeout:30000},
        (error,value)=>error?fail(error):done(value)).end(bytes))
      return {url:result.secure_url,expiresAt:new Date(Date.now()+DAYS*86400000)}
    },
    remove:request=>uploader.destroy(nameOf(request,e),{resource_type:'image',invalidate:true})
  }}
}
module.exports={adapters}
