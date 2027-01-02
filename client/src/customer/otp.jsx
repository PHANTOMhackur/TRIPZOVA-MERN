import {useEffect,useRef,useState} from 'react'
// MSG91 sends and checks SMS codes. It insists on an hCaptcha box first, and it
// ignores a send request without an error while that box is not ticked.
const widgetId=import.meta.env.VITE_MSG91_WIDGET_ID,tokenAuth=import.meta.env.VITE_MSG91_TOKEN_AUTH
export const otpReady=Boolean(widgetId&&tokenAuth)
let sdk
const load=()=>sdk??=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='https://verify.msg91.com/otp-provider.js'
  script.onload=resolve
  script.onerror=()=>{sdk=null;script.remove();reject(Error('otp-blocked'))}
  document.head.append(script)
})
// The captcha box. Show it with the number, and give it a new key for each new
// send, because a ticked box works only once.
export function OtpCheck({hidden=false}){
  const box=useRef(),[state,set]=useState('loading')
  useEffect(()=>{
    if(!otpReady)return
    let alive=true,timer
    const fail=()=>{clearInterval(timer);if(alive)set('failed')}
    load().then(()=>{
      if(!alive)return
      window.initSendOTP({widgetId,tokenAuth,identifier:'',exposeMethods:true,captchaRenderId:'msg91-captcha',success:()=>{},failure:fail})
      const end=Date.now()+20000
      timer=setInterval(()=>{
        const data=window.getWidgetData?.()
        if(data&&(!data.captchaValidations||box.current?.childElementCount)){clearInterval(timer);set('ready')}
        else if(Date.now()>end)fail()
      },250)
    }).catch(fail)
    return()=>{alive=false;clearInterval(timer)}
  },[])
  if(!otpReady)return null
  return <div hidden={hidden}><div id="msg91-captcha" ref={box}/>
    {state==='loading'&&<p role="status">Loading the security check…</p>}
    {state==='failed'&&<p role="alert">The security check did not load. Turn off any ad blocker for this site, then reload the page.</p>}</div>
}
// MSG91's shared SMS does not name TRIPZOVA. Remove this note once our own
// sender and text are approved (DLT) and chosen in the MSG91 widget.
export const SmsNote=()=><p className="sms-note">The SMS comes from <b>CInfoS</b> and says <b>InfoT Portal</b>. That is your TRIPZOVA code.</p>
export async function otp(method,value){
  if(!otpReady||!window[method])throw Error('otp-blocked')
  if(method==='sendOtp'){
    const data=window.getWidgetData?.()
    if(!data)throw Error('otp-blocked')
    if(data.captchaValidations&&!window.isCaptchaVerified())throw Error('otp-captcha')
  }
  return new Promise((resolve,reject)=>{
    const fail=()=>{clearTimeout(timeout);reject(Error(method==='verifyOtp'?'otp':'otp-send'))}
    const timeout=setTimeout(fail,30000)
    window[method](value,d=>{clearTimeout(timeout);resolve(d)},fail)
  })
}
export function otpToken(data){
  const token=[data,data?.data,data?.result].flatMap(o=>[o?.accessToken,o?.access_token,o?.token,o?.jwt,o?.message]).find(s=>typeof s==='string'&&s.length>20)
  if(!token)throw Error('otp')
  return token
}
