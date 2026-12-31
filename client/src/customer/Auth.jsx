import {useEffect,useState} from 'react'
import {Link,Navigate,useNavigate,useSearchParams} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {roleHome} from '../utils/auth'
import {Alert,Button,Field,Logo,Loader,useTask,useRead} from './ui'
import {submit} from './api'
const titles={login:'Welcome back',register:'Create account','google-account-type':'Choose account type','forgot-password':'Recover account','reset-password':'Set new password'}
const widgetId=import.meta.env.VITE_MSG91_WIDGET_ID,tokenAuth=import.meta.env.VITE_MSG91_TOKEN_AUTH
let sdk
async function otp(method,value){
  if(!widgetId||!tokenAuth)throw Error('otp')
  sdk??=new Promise((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://verify.msg91.com/otp-provider.js'
    script.onload=()=>{try{window.initSendOTP({widgetId,tokenAuth,identifier:'',exposeMethods:true,captchaRenderId:'msg91-captcha',success:()=>{},failure:()=>{}});resolve()}catch{reject(Error('otp'))}}
    script.onerror=()=>{sdk=null;reject(Error('otp'))}
    document.head.append(script)
  })
  await sdk
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('otp')),30000)
    window[method](value,d=>{clearTimeout(timeout);resolve(d)},()=>{clearTimeout(timeout);reject(Error('otp'))})
  })
}
export default function Auth({mode}){
  const {user,accept,checkingSession}=useAuth(),nav=useNavigate(),[params]=useSearchParams(),task=useTask()
  const caps=useRead('/capabilities')
  const login=mode==='login',google=mode==='google-account-type',signup=google||mode==='register',reset=mode==='reset-password',forgot=mode==='forgot-password'
  const [phoneMode,switchMode]=useState(signup),[sent,setSent]=useState(false),[notice,notify]=useState(''),[partner,setPartner]=useState(params.get('role')==='partner')
  const dest=params.get('redirect')
  const go=u=>['driver','admin','partner'].includes(u.role)?roleHome(u.role):/^\/(driver|vehicles|operators|places|favourites|tours|cases|rewards|dashboard|booking|booking-status|records|profile|notifications|trips)(\/|\?|$)/.test(dest)?dest:'/'
  if(mode==='google-success')return checkingSession?<main className="wrap"><h1 className="visually-hidden">Signing you in</h1><Loader label="Signing you in"/></main>:<Navigate replace to={user?go(user):'/login'}/>
  function send(e){
    e.preventDefault()
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    task.run(async()=>{
      let path=mode
      if(phoneMode){
        fields.phone='91'+fields.phone.replace(/^\+?91(?=\d{10}$)/,'')
        if(!sent){await otp('sendOtp',fields.phone);setSent(true);notify('Enter the code sent to your mobile.');return}
        const data=await otp('verifyOtp',fields.code)
        fields.msg91AccessToken=[data,data?.data,data?.result].flatMap(o=>[o?.accessToken,o?.access_token,o?.token,o?.jwt,o?.message]).find(s=>typeof s==='string'&&s.length>20)
        if(!fields.msg91AccessToken)throw Error('otp')
        delete fields.code
        if(login)path='phone-login'
        if(google)path='google/complete'
        if(signup)fields.role=partner?'partner':'customer'
      }
      const data=await submit('/auth/'+path,fields)
      if(forgot){notify(data.message);return}
      if(reset){nav('/login');return}
      accept(data.user);nav(go(data.user),{replace:true})
    })
  }
  return <main className="wrap auth"><div className="cover" aria-hidden="true"/><form aria-label={titles[mode]||'Account'} onSubmit={send}><Logo/><h1>{sent?'Verify your mobile':titles[mode]}</h1>
    {signup&&<p>We verify your mobile number with a one-time code. Your email and password are how you sign in afterwards.</p>}{signup&&<label>Account type<select disabled={sent} value={partner?'partner':'customer'} onChange={e=>setPartner(e.target.value==='partner')}><option value="customer">Customer</option><option value="partner">Partner</option></select></label>}
    {mode==='register'&&<div className="options"><Field title="First name" name="firstName" autoComplete="given-name"/><Field title="Last name" name="lastName" autoComplete="family-name"/></div>}
    {signup&&partner&&<><Field title="City" name="city" autoComplete="address-level2"/><Field title="Business address" name="address" autoComplete="street-address"/></>}
    {reset&&<Field title="Reset code from email" name="token" autoComplete="one-time-code"/>}
    {(mode==='register'||forgot||login&&!phoneMode)&&<Field title="Email" name="email" type="email" autoComplete="email"/>}
    {(mode==='register'||reset||login&&!phoneMode)&&<Field title="Password" name="password" type="password" minLength={login?1:8} autoComplete={login?'current-password':'new-password'}/>}
    {phoneMode&&<><Field title="Mobile number" name="phone" readOnly={sent} type="tel" autoComplete="tel" inputMode="tel" pattern="([+]?91)?[6-9][0-9]{9}" placeholder="10-digit mobile number"/><div id="msg91-captcha"/>
      {sent&&<><Field title="Verification code" name="code" autoComplete="one-time-code" inputMode="numeric"/><button type="button" onClick={()=>task.run(async()=>{await otp('retryOtp',11);notify('A new code has been requested.')})}>Resend code</button></>}
      {(!widgetId||!tokenAuth)&&<Alert>Mobile verification is not configured on this site.</Alert>}</>}
    {notice&&<p role="status" aria-live="polite">{notice}</p>}<Alert>{task.error}</Alert>
    <Button type="submit" disabled={task.busy||phoneMode&&(!widgetId||!tokenAuth)}>{phoneMode?sent?'Verify and continue':'Send code':login?'Sign in →':forgot?'Send reset code':'Save password'}</Button>
    {login&&<><button type="button" onClick={()=>{switchMode(!phoneMode);setSent(false);notify('')}}>{phoneMode?'Use email':'Use mobile OTP'}</button><Link to="/forgot-password">Forgot password?</Link>
    {caps.data?.google&&<a href="/api/auth/google">Continue with Google</a>}<Link to="/register">Create account</Link></>}
    {forgot&&<Link to="/reset-password">Enter a reset code</Link>}{!login&&<Link to="/login">Back to sign in</Link>}
  </form></main>
}
