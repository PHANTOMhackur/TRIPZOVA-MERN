// Re-encodes an uploaded picture. This proves it really is a picture, drops
// hidden data (GPS position, comments, anything appended) and limits its size.
const sharp=require('sharp')
sharp.cache(false)
sharp.concurrency(1)
const FORMATS={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp'}
const MAX_BYTES=10*1024*1024

// Returns {bytes,media}. Throws when the file is not the picture it claims to be.
async function clean(bytes,media,{max=2600,to}={}){
  const options={limitInputPixels:50000000,failOn:'error'}
  const {format}=await sharp(bytes,options).metadata()
  if(!FORMATS[media]||format!==FORMATS[media])throw Error('not the declared picture type')
  const picture=sharp(bytes,options).rotate().resize({width:max,height:max,fit:'inside',withoutEnlargement:true})
  const jpeg=()=>picture.clone().flatten({background:'#fff'}).jpeg({quality:86}).toBuffer()
  if((to||media)==='image/png'){
    const png=await picture.clone().png().toBuffer()
    if(png.length<=MAX_BYTES/2)return {bytes:png,media:'image/png'}
  }
  return {bytes:await jpeg(),media:'image/jpeg'}
}
module.exports={clean,MAX_BYTES}
