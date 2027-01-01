import {useEffect,useState} from 'react'
import {Link,Navigate,useNavigate,useSearchParams} from 'react-router-dom'
import {useAuth} from '../context/AuthContext'
import {roleHome} from '../utils/auth'
import {Alert,Button,Field,PasswordField,Logo,Loader,useTask,useRead} from './ui'
import {submit} from './api'
const titles={login:'Welcome back',register:'Create account','google-account-type':'Choose account type','forgot-password':'Recover account','reset-password':'Set new password'}
const widgetId=import.meta.env.VITE_MSG91_WIDGET_ID,tokenAuth=import.meta.env.VITE_MSG91_TOKEN_AUTH
const googleNotices={cancelled:'Google sign-in was cancelled. Nothing was changed.',failed:'Google sign-in could not be completed. Please try again.',existing:'This email already has a TRIPZOVA account. Sign in with your email and password.'}
const GoogleMark=()=><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"/></svg>
let sdk
export const otpReady=Boolean(widgetId&&tokenAuth)
export async function otp(method,value){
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
export function otpToken(data){
  const token=[data,data?.data,data?.result].flatMap(o=>[o?.accessToken,o?.access_token,o?.token,o?.jwt,o?.message]).find(s=>typeof s==='string'&&s.length>20)
  if(!token)throw Error('otp')
  return token
}
export default function Auth({mode}){
  const {user,accept,checkingSession}=useAuth(),nav=useNavigate(),[params]=useSearchParams(),task=useTask()
  const caps=useRead('/capabilities')
  const login=mode==='login',google=mode==='google-account-type',signup=google||mode==='register',reset=mode==='reset-password',forgot=mode==='forgot-password'
  const [phoneMode,switchMode]=useState(signup),[sent,setSent]=useState(false),[notice,notify]=useState(login&&googleNotices[params.get('google')]||''),[partner,setPartner]=useState(params.get('role')==='partner')
  // Customers sign up free: Google has checked their email, or we send a code to it.
  const free=signup&&!partner&&(google||Boolean(caps.data?.emailCodes)),sms=phoneMode&&!free
  const dest=params.get('redirect')
  const go=u=>['driver','admin','partner'].includes(u.role)?roleHome(u.role):/^\/(driver|vehicles|operators|places|favourites|tours|cases|rewards|dashboard|booking|booking-status|records|profile|notifications|trips)(\/|\?|$)/.test(dest)?dest:'/'
  if(mode==='google-success')return checkingSession?<main className="wrap"><h1 className="visually-hidden">Signing you in</h1><Loader label="Signing you in"/></main>:<Navigate replace to={user?go(user):'/login'}/>
  function send(e){
    e.preventDefault()
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    task.run(async()=>{
      let path=mode
      if(free){
        fields.phone='91'+fields.phone.replace(/^\+?91(?=\d{10}$)/,'');fields.role='customer'
        if(google)path='google/complete'
        else if(!sent){const data=await submit('/auth/email-code',{email:fields.email});setSent(true);notify(data.message);return}
        else{fields.emailCode=fields.code.trim();delete fields.code}
      }else if(phoneMode){
        fields.phone='91'+fields.phone.replace(/^\+?91(?=\d{10}$)/,'')
        if(!sent){await otp('sendOtp',fields.phone);setSent(true);notify('Enter the code sent to your mobile.');return}
        const data=await otp('verifyOtp',fields.code)
        fields.msg91AccessToken=otpToken(data)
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
  return <main className="wrap auth"><div className="cover" aria-hidden="true"/><form aria-label={titles[mode]||'Account'} onSubmit={send}><Logo/><h1>{sent?free?'Check your email':'Verify your mobile':titles[mode]}</h1>
    {signup&&<p>{google&&free?'Google has confirmed your email. Add your mobile number so your driver can reach you.':free?'We send a free code to your email. Your driver uses your mobile number to reach you.':google?'We verify your mobile number with a one-time code.':'We verify your mobile number with a one-time code. Your email and password are how you sign in afterwards.'}</p>}{signup&&<label>Account type<select disabled={sent} value={partner?'partner':'customer'} onChange={e=>setPartner(e.target.value==='partner')}><option value="customer">Customer</option><option value="partner">Partner</option></select></label>}
    {mode==='register'&&<div className="options"><Field title="First name" name="firstName" autoComplete="given-name"/><Field title="Last name" name="lastName" autoComplete="family-name"/></div>}
    {signup&&partner&&<><Field title="City" name="city" autoComplete="address-level2"/><Field title="Business address" name="address" autoComplete="street-address"/></>}
    {reset&&<Field title="Reset code from email" name="token" autoComplete="one-time-code"/>}
    {(mode==='register'||forgot||login&&!phoneMode)&&<Field title="Email" name="email" type="email" autoComplete="email" readOnly={signup&&sent}/>}
    {(mode==='register'||reset||login&&!phoneMode)&&<PasswordField key={mode} minLength={login?1:8} autoComplete={login?'current-password':'new-password'}/>}
    {phoneMode&&<><Field title="Mobile number" name="phone" readOnly={sent&&!free} type="tel" autoComplete="tel" inputMode="tel" pattern="([+]?91)?[6-9][0-9]{9}" placeholder="10-digit mobile number"/><div id="msg91-captcha"/>
      {sent&&<><Field title="Verification code" name="code" autoComplete="one-time-code" inputMode="numeric"/><button type="button" onClick={e=>{const email=e.currentTarget.form.elements.email?.value;task.run(async()=>{if(free)notify((await submit('/auth/email-code',{email})).message);else{await otp('retryOtp',11);notify('A new code has been requested.')}})}}>Resend code</button>
      <button type="button" className="text" onClick={()=>{setSent(false);notify('')}}>Change details</button></>}
      {sms&&!otpReady&&<Alert>Mobile verification is not configured on this site.</Alert>}</>}
    {notice&&<p role="status" aria-live="polite">{notice}</p>}<Alert>{task.error}</Alert>
    <Button type="submit" disabled={task.busy||sms&&!otpReady}>{google&&free?'Create account':phoneMode?sent?'Verify and continue':'Send code':login?'Sign in →':forgot?'Send reset code':'Save password'}</Button>
    {(login||mode==='register')&&caps.data?.google&&<><p className="auth-or"><span>or</span></p><a className="google-button" href="/api/auth/google"><GoogleMark/>Continue with Google</a></>}
    {login&&<><button type="button" onClick={()=>{switchMode(!phoneMode);setSent(false);notify('')}}>{phoneMode?'Use email':'Use mobile OTP'}</button><Link to="/forgot-password">Forgot password?</Link>
    <Link to="/register">Create account</Link></>}
    {forgot&&<Link to="/reset-password">Enter a reset code</Link>}{!login&&<Link to="/login">Back to sign in</Link>}
  </form></main>
}
