import {useEffect,useRef,useState} from 'react'
import './scene.css'

const POSTER='/travel/hero-vehicle.webp',MODEL='/travel/hero-car.glb'
// The static picture is the default. WebGL only replaces it when the device,
// connection and motion preference all allow it, and only once it has drawn.
function canAnimate(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return false
  const net=navigator.connection
  if(net?.saveData||/(^|-)2g$/.test(net?.effectiveType||''))return false
  if((navigator.deviceMemory||4)<3||(navigator.hardwareConcurrency||4)<4)return false
  return ['IntersectionObserver','ResizeObserver'].every(k=>k in window)
}
export default function HeroScene(){
  const canvas=useRef(),[live,setLive]=useState(false),[allowed]=useState(canAnimate)
  useEffect(()=>{
    if(!allowed)return
    let stop,gone=false
    const abort=new AbortController()
    const model=()=>fetch(MODEL,{signal:abort.signal}).then(r=>{if(!r.ok)throw Error('model');return r.arrayBuffer()})
    const load=()=>gone||Promise.all([import('./vehicle.js'),model()]).then(async([{start},model])=>{
      if(gone||!canvas.current)return
      const end=await start(canvas.current,{model,signal:abort.signal,onReady:()=>setLive(true),onLost:()=>setLive(false)})
      if(gone)end?.();else stop=end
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
