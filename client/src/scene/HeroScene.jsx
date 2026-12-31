import {useEffect,useRef,useState} from 'react'
import './scene.css'

const POSTER='/travel/hero-vehicle.webp',MODEL='/travel/hero-car.bin'
// The static picture is the default. WebGL only replaces it when the device,
// connection and motion preference all allow it, and only once it has drawn.
function canAnimate(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return false
  const net=navigator.connection
  if(net?.saveData||/(^|-)2g$/.test(net?.effectiveType||''))return false
  if((navigator.deviceMemory||4)<3||(navigator.hardwareConcurrency||4)<4)return false
  return ['IntersectionObserver','ResizeObserver','DecompressionStream'].every(k=>k in window)
}
export default function HeroScene(){
  const canvas=useRef(),[live,setLive]=useState(false),[allowed]=useState(canAnimate)
  useEffect(()=>{
    if(!allowed)return
    let stop,gone=false
    const abort=new AbortController()
    // Stored gzipped, so its size does not depend on the host's settings.
    const model=()=>fetch(MODEL,{signal:abort.signal}).then(r=>{
      if(!r.ok)throw Error('model')
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    })
    const load=()=>gone||Promise.all([import('./vehicle.js'),model()]).then(([{start},model])=>{
      if(!gone&&canvas.current)stop=start(canvas.current,{model,onReady:()=>setLive(true),onLost:()=>setLive(false)})
    }).catch(()=>{})
    // Let the booking form paint and become interactive first.
    const idle=window.requestIdleCallback?requestIdleCallback(load,{timeout:1800}):setTimeout(load,400)
    return()=>{gone=true;abort.abort();window.cancelIdleCallback?cancelIdleCallback(idle):clearTimeout(idle);stop?.()}
  },[allowed])
  return <div className={'hero-scene'+(live?' live':'')} aria-hidden="true">
    <img src={POSTER} alt="" width="1200" height="816" fetchPriority="high" decoding="async"/>
    {allowed&&<canvas ref={canvas}/>}
  </div>
}
