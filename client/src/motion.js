// Pointer feedback for every button and card: one set of passive listeners,
// no DOM changes. Styles are in styles/experience.css. Skipped entirely when
// the visitor prefers reduced motion.
const calm=matchMedia('(prefers-reduced-motion: reduce)')
const PRESS='.tz :is(button,a.primary,.ride-cta)',GLOW='.tz :is(.service,.metrics .box,.ride-option,.oo-rows .box)'

function place(el,e,x,y){
  const box=el.getBoundingClientRect()
  el.style.setProperty(x,e.clientX-box.left+'px');el.style.setProperty(y,e.clientY-box.top+'px')
}
addEventListener('pointerdown',e=>{
  const el=e.target.closest?.(PRESS)
  if(!el||el.disabled||calm.matches||getComputedStyle(el).getPropertyValue('--ripple')!=='1')return
  place(el,e,'--rx','--ry')
  el.animate([{opacity:.3,transform:'translate(-50%,-50%) scale(0)'},{opacity:0,transform:'translate(-50%,-50%) scale(1)'}],
    {duration:620,easing:'cubic-bezier(.2,.8,.2,1)',pseudoElement:'::after'})
},{passive:true})

let frame=0,last
addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||calm.matches)return
  last=e
  frame||=requestAnimationFrame(()=>{frame=0;const el=last.target.closest?.(GLOW);if(el)place(el,last,'--mx','--my')})
},{passive:true})
