import {useEffect,useState,useRef,useId} from 'react'
import {Link,NavLink} from 'react-router-dom'
import {Banknote,Bell,CalendarDays,CarFront,Eye,EyeOff,Heart,HelpCircle,LifeBuoy,MapPin,ShieldCheck,UserRound,X} from 'lucide-react'
import Logo, {LogoMark} from '../components/Logo.jsx'
export {Logo, LogoMark}
import {get,message,money,label} from './api'
import {useStamp} from '../live'
import {useAuth} from '../context/AuthContext'
export function Alert({children}){return children?<p role="alert" aria-live="assertive" className="warning">{children}</p>:null}
export const Loader=({label='Loading'})=><div role="status" aria-live="polite" aria-busy="true" className="skeleton"><span className="skeleton-label">{label}…</span><span className="skeleton-bar" aria-hidden="true"/><span className="skeleton-bar short" aria-hidden="true"/></div>
// `live` names the areas (see live.js) whose changes reload this data at once.
export function useRead(path,ms=0,live=null){
  const [state,set]=useState({}),[tick,reload]=useState(0),stamp=useStamp(path?live:null),asked=useRef(0)
  useEffect(()=>{
    if(!path)return
    let live=true,timer,quiet=asked.current===tick
    asked.current=tick
    async function load(){
      try{const data=await get(path);if(live)set({path,data})}
      catch(e){
        // A missed background check keeps what is on screen; the next one tries again.
        const code=e.response?.status,passing=!code||code===429||code>=500
        if(live)set(old=>quiet&&passing&&old.path===path&&old.data?old:{path,error:message(e)})
      }
      quiet=true
      if(live&&ms)timer=setTimeout(load,ms)
    }
    load()
    return()=>{live=false;clearTimeout(timer)}
  },[path,tick,ms,stamp])
  const current=state.path===path?state:{}
  return {...current,loading:Boolean(path)&&!current.data&&!current.error,retry:()=>reload(n=>n+1)}
}
export function useTask(){
  const [busy,set]=useState(false),[error,warn]=useState(''),lock=useRef(false)
  async function run(fn){
    if(lock.current)return
    lock.current=true;set(true);warn('')
    try{await fn()}catch(e){warn(message(e))}finally{set(false);lock.current=false}
  }
  return {run,busy,error,warn}
}
export function Modal({title,close,children}){
  const ref=useRef(),titleId=useId()
  useEffect(()=>{
    const el=ref.current,opener=document.activeElement
    if(!el.open)el.showModal()
    return()=>{if(el.open)el.close();if(opener instanceof HTMLElement&&opener.isConnected)opener.focus({preventScroll:true})}
  },[])
  return <dialog ref={ref} aria-labelledby={titleId} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="line"><h2 id={titleId}>{title}</h2><button type="button" className="icon" onClick={close} aria-label={'Close '+title}><X aria-hidden="true"/></button></div>{children}</dialog>
}
// Default type="button": a primary action inside a form must opt into
// type="submit" explicitly (every current call site does).
export const Button=({children,type='button',...props})=><button type={type} className="primary" {...props}>{children}</button>
export const Field=({title,...props})=><label>{title}<input required {...props}/></label>
export function PasswordField(props){
  const [shown,show]=useState(false),Icon=shown?EyeOff:Eye
  return <div className="password-field"><Field title="Password" name="password" {...props} type={shown?'text':'password'}/>
    <button type="button" className="icon" aria-pressed={shown} aria-label="Show password" onClick={()=>show(!shown)}><Icon size={20} aria-hidden="true"/></button></div>
}
export const Card=({children,dark=false})=><section className={'box'+(dark?' dark':'')}>{children}</section>
export function Payment({cash,checked,onChange}){
  return <fieldset><legend>Payment method</legend>{cash&&<label className="inline"><input type="radio" name="pay" checked={checked} onChange={onChange}/><Banknote aria-hidden="true"/>Cash</label>}<label className="inline"><input type="radio" name="pay" disabled aria-describedby="pay-online-note"/><span id="pay-online-note">Online payments unavailable</span></label></fieldset>
}
export function PaymentStatus({trip}){
  return <><h3>Payment · {label(trip.paymentStatus)}</h3><p>{money((trip.collectedPaise||0)+(trip.onlinePaidPaise||0))} received · {money(Math.max(0,trip.duePaise-(trip.collectedPaise||0)-(trip.onlinePaidPaise||0)))} outstanding</p>{trip.refundObligations.map((item,i)=><p key={i}>Refund due: {money(item.amountPaise)}. Transfer not verified.</p>)}</>
}
export function Fare({quote,title='Fare breakdown'}){
  return <><h2>{title}</h2>{quote.breakdown.map((l,i)=><div className="line row" key={i}><span>{label(l.label)}</span><strong>{money(l.amountPaise)}</strong></div>)}<div className="line row"><b>Total</b><strong>{money(quote.totalPaise)}</strong></div><small>Includes the items shown above. {(quote.meters/1000).toLocaleString()} km · {Math.ceil(quote.seconds/60)} min driving time</small></>
}
const workspaceLinks=[['/','Book a ride',CarFront],['/dashboard','My trips',CalendarDays],['/places','Saved places',MapPin],['/favourites','Favourites',Heart],['/cases','Support history',LifeBuoy],['/notifications','Notifications',Bell],['/profile','Profile',UserRound],['/help','Help centre',HelpCircle]]
export function Workspace({title,children,side,className=''}){
  const {user}=useAuth(),rail=useRef()
  // On phone/tablet the account rail is a horizontal scroller; bring the
  // current section into view instead of leaving it off-screen.
  useEffect(()=>{
    const el=rail.current
    if(el&&el.scrollWidth>el.clientWidth)el.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'center'})
  },[title])
  const body=<div><h1>{title}</h1><div className={side?'columns':'stack'}><div className="stack">{children}</div>{side}</div></div>
  if(!user)return <main className={'wrap workspace workspace-solo '+className}>{body}</main>
  return <main className={'wrap workspace '+className}><aside ref={rail}><span className="workspace-brand" aria-hidden="true"><LogoMark size={26}/>TRIPZOVA</span><nav className="workspace-nav" aria-label="Account sections">{workspaceLinks.map(([to,text,Icon])=><NavLink key={to} to={to} end={to==='/'}><Icon size={18} aria-hidden="true"/>{text}</NavLink>)}</nav></aside>{body}</main>
}
export const Summary=({children,className=''})=><section className={'box dark '+className}><span className="inline"><ShieldCheck aria-hidden="true"/> Trip details</span>{children}</section>
