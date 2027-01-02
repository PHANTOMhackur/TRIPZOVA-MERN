import {Link,useLocation} from 'react-router-dom'
import {useState} from 'react'
import {Alert,Button,Field,Workspace,Card,useTask} from './ui'
import {useAuth} from '../context/AuthContext'
import {ReportForm} from '../Help'
import axios from 'axios'
const pages={
  '/how-it-works':['How Tripzova works','Choose pickup and drop-off locations, set your travel time and compare offers. Review the itemised fare and hold a vehicle before you submit. A request is not confirmed until My trips says Confirmed.','/','Find rides'],
  '/about':['About Tripzova','Tripzova connects passengers with local operators for chauffeur-driven journeys. Compare the car, luggage space and total fare before choosing your ride.','/how-it-works','How it works'],
  '/partners':['Partner with us','Apply as a travel business or commercial owner. Provide your contact details, city and business address. Registration does not approve an operator or activate a vehicle.','/register?role=partner','Start a partner application'],
  '/terms':['Terms and conditions','Approved terms have not been published here. The information on this website describes the booking process and is not a final agreement. Contact the team before making a commitment.'],
  '/privacy':['Privacy policy','The final privacy notice is pending approval. The booking flow uses session cookies, contact details and trip information. Contact the team for data access or account requests. Never send a password, OTP or identity document in the contact form.'],
  '/cancellation-policy':['Cancellation and refunds','This is a process guide, not final legal terms. Check the quote for applicable fees. Before cancelling, review the current fee and refund due in My trips. A refund obligation is not a completed transfer.'],
  '/unavailable':['Service unavailable','This journey is not currently listed. Choose another supported destination or check again later.','/','Change journey'],
  '/tours':['Tours','Tripzova currently offers chauffeur-driven rides only. Tour packages are not available for online booking.','/','Book a ride']
}
function Contact(){
  const {user}=useAuth(),task=useTask(),[sent,set]=useState(false)
  const reference=new URLSearchParams(location.search).get('trip')
  // A signed-in person gets a tracked report, so the answer comes back here.
  if(user&&user.role!=='admin')return <Workspace title="Contact support"><Card>{sent?<><p role="status">Report saved. Our answer will appear {user.role==='customer'||user.role==='traveller'?'under Support history':'in the chat button, under Support cases'}.</p>{['customer','traveller'].includes(user.role)&&<Link className="primary" to="/cases">Open support history</Link>}</>
    :<><p>For questions and complaints. This form is not monitored for emergencies. If anyone is in immediate danger, call 112 (local emergency services) now.</p><ReportForm trip={reference||''} done={()=>set(true)}/></>}</Card></Workspace>
  return <Workspace title="Contact support"><Card>{sent?<p role="status">Your message was sent to our team. We answer by email.</p>:<form onSubmit={e=>{
    e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget))
    task.run(async()=>{await axios.post('/api/contact',body,{timeout:15000});set(true)})
  }}><p>For questions and complaints. Private safety reporting and tracked cases are not available here, and this form is not monitored for emergencies. If anyone is in immediate danger, call 112 (local emergency services) now.</p>
  <Field title="Name" name="name" autoComplete="name" defaultValue={user?.firstName}/><Field title="Email" type="email" name="email" autoComplete="email" defaultValue={user?.email}/><Field title="Subject" name="subject" defaultValue={reference?'Trip '+reference:''}/>
  <label>Message<textarea name="message" rows={5} required maxLength={1500}/></label><Alert>{task.error}</Alert><Button type="submit" disabled={task.busy}>Send enquiry</Button></form>}</Card></Workspace>
}
export default function Info(){
  const {pathname:path}=useLocation()
  if(['/contact','/support','/complaints'].includes(path))return <Contact/>
  if(['/faq','/help'].includes(path))return <Workspace title="Help centre"><Card>{[['Is my ride confirmed?','Check the current state in My trips. Held or requested rides are not confirmed.'],['Can I change my pickup?','On eligible trips, request a new quote and review it before accepting.'],['How can I pay?','Choose cash when shown at review. Online payment, where shown on your trip, is currently demo/test mode only — no real money moves.'],['When can I contact my driver?','Contact appears in the trip details only after acceptance and within the permitted time window.']].map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}<Link to="/contact">Contact support</Link></Card></Workspace>
  const [title,text,to,cta]=pages[path]||['Page not found','This page is unavailable.','/','Back home']
  return <Workspace title={title}><Card><p>{text}</p>{path==='/about'&&<p><small>Home page vehicle: “<a href="https://sketchfab.com/3d-models/toyota-kijang-innova-zenix-2023-highpoly-c8e1bbc9292b4e198dba839c32f02fa9" target="_blank" rel="noreferrer">Toyota Kijang Innova Zenix 2023 (highpoly)</a>” by <a href="https://sketchfab.com/3dshowroom" target="_blank" rel="noreferrer">3dShowroom</a>, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Simplified and unbadged, with adjusted paint and glass. It is an illustration only; Tripzova is not affiliated with Toyota.</small></p>}<Link className="primary" to={to||'/contact'}>{cta||'Contact us'}</Link></Card></Workspace>
}
