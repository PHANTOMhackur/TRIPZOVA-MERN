import {Suspense,lazy,useEffect,useState} from 'react'
import {Link,NavLink,Routes,Route,useLocation,Navigate} from 'react-router-dom'
import {Bell,Menu,X,MessageCircle,CarFront,UserRound,HelpCircle,CalendarDays} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {Logo,Alert,Loader,Modal,useTask} from './ui'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import './customer.css'
const pages={Explore:()=>import('./Explore'),Search:()=>import('./Search'),Auth:()=>import('./Auth'),Trips:()=>import('./Trips'),Info:()=>import('./Info')}
const Explore=lazy(pages.Explore),Search=lazy(pages.Search),Auth=lazy(pages.Auth),Trips=lazy(pages.Trips),Info=lazy(pages.Info)
const aliases={'/user':'/','/user/':'/','/user/index.html':'/','/index.html':'/','/vehicle-list.html':'/vehicles','/customer-dashboard.html':'/dashboard'}
import Help from '../Help'
// Trips, notices and profile here belong to customers; other roles have their own area.
const areas={admin:['/admin/overview','/admin/notices','/admin/overview'],partner:['/partner/overview','/partner/notifications','/partner/profile'],driver:['/driver/overview','/driver/notifications','/driver/profile']}
const area=user=>areas[user?.role]||['/dashboard','/notifications','/profile']
function Private({children}){
  const {user,checkingSession}=useAuth(),loc=useLocation()
  if(checkingSession)return <main className="wrap"><h1 className="visually-hidden">Checking your session</h1><Loader label="Checking your session"/></main>
  if(!user)return <Navigate replace to={'/login?redirect='+encodeURIComponent(loc.pathname+loc.search)}/>
  if(!['customer','traveller'].includes(user.role))return <main className="wrap"><h1>Customer account required</h1>{areas[user.role]&&<><Link to={areas[user.role][0]}>Open your dashboard</Link> · </>}<Link to="/">Return home</Link></main>
  return children
}
export default function Customer(){
  const {pathname,search}=useLocation(),{user,logout}=useAuth()
  const [menu,open]=useState(false),[home,notices,profile]=area(user),homeText=areas[user?.role]?'Dashboard':'My trips',[offline,set]=useState(!navigator.onLine),task=useTask()
  useEffect(()=>{
    const update=()=>set(!navigator.onLine)
    window.addEventListener('online',update);window.addEventListener('offline',update)
    return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}
  },[])
  // Fetch the other pages once this one is settled, so opening them is instant.
  useEffect(()=>{
    if(navigator.connection?.saveData)return
    const timer=setTimeout(()=>Object.values(pages).forEach(load=>load().catch(()=>{})),2500)
    return()=>clearTimeout(timer)
  },[])
  useEffect(()=>{
    if(!menu)return
    const onKey=e=>{if(e.key==='Escape')open(false)}
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)
  },[menu])
  useEffect(()=>{
    document.body.classList.add('tripzova-page-ready');document.body.removeAttribute('aria-busy')
    const section=pathname.slice(1).split('/')[0].replaceAll('-',' ');document.title='Tripzova · '+(section?section[0].toUpperCase()+section.slice(1):'Book a ride')
    open(false);window.scrollTo({top:0,behavior:'instant'});document.querySelector('#customer-content')?.focus({preventScroll:true})
  },[pathname,search])
  const redirect=aliases[pathname]||(pathname.endsWith('.html')?pathname.slice(0,-5):null)
  if(redirect)return <Navigate to={redirect+search} replace/>
  return <div className="tz">
    <a className="skip-link" href="#customer-content">Skip to main content</a>
    <header><div className="wrap line"><Logo size={32}/><nav id="primary-nav" aria-label="Primary" className={menu?'expanded':''}><NavLink to="/" end>Book a ride</NavLink><NavLink to={home}>{homeText}</NavLink><NavLink to="/how-it-works">How it works</NavLink><NavLink to="/help">Help</NavLink><NavLink to="/partners">Partner with us</NavLink>{user&&<button type="button" disabled={task.busy} onClick={()=>task.run(async()=>{await logout();location.assign('/')})}>Sign out</button>}</nav>
    <div className="inline">{user&&<Link className="icon" aria-label="Notifications" to={notices}><Bell size={19} aria-hidden="true"/></Link>}{user?<Link className="avatar" to={profile} aria-label={'Your profile'+(user.firstName?' ('+user.firstName+')':'')}><span aria-hidden="true">{(user.firstName||'?')[0]}</span></Link>:<Link to="/login">Sign in</Link>}<button type="button" className="icon mobile" aria-label={menu?'Close navigation menu':'Open navigation menu'} aria-expanded={menu} aria-controls="primary-nav" onClick={()=>open(!menu)}>{menu?<X aria-hidden="true"/>:<Menu aria-hidden="true"/>}</button></div></div></header>
    <Alert>{offline?'You are offline. Reconnect to check live availability.':task.error}</Alert>
    <div id="customer-content" tabIndex="-1"><ErrorBoundary where={pathname+search}><Suspense fallback={<Loader/>}><Routes>
      {['/','/vehicles','/scheduled','/outstation','/rentals','/airport'].map(path=><Route key={path} path={path} element={<Search/>}/>)}
      {['vehicles/:id','operators/:id','tours','tours/:id','shared'].map(path=><Route key={path} path={'/'+path} element={<Explore key={pathname}/>}/>)}
      {['places','favourites','cases','rewards'].map(path=><Route key={path} path={'/'+path} element={<Private><Explore key={pathname}/></Private>}/>)}
      <Route path="/booking" element={<Private><Search/></Private>}/>
      {['login','register','google-account-type','google-success','forgot-password','reset-password'].map(mode=><Route key={mode} path={'/'+mode} element={<Auth key={mode} mode={mode}/>}/>)}
      {['dashboard','trips','trips/:id','booking-status','records','profile','notifications'].map(path=><Route key={path} path={'/'+path} element={<Private><Trips key={pathname}/></Private>}/>)}
      <Route path="*" element={<Info key={pathname}/>}/>
    </Routes></Suspense></ErrorBoundary></div>
    <footer><div className="wrap line"><Logo size={30}/><nav className="footer-nav" aria-label="Footer"><div className="inline">{Object.entries({'/about':'About','/partners':'Partners','/terms':'Terms','/privacy':'Privacy','/cancellation-policy':'Cancellations','/contact':'Contact'}).map(([url,text])=><Link key={url} to={url}>{text}</Link>)}</div></nav></div>{document.documentElement.dataset.preview&&<div className="wrap"><small>Preview site with sample cars and prices. <a href="/cars/credits.html">Photo credits</a></small></div>}</footer>
    <nav className="dock" aria-label="Quick navigation">{[[CarFront,'/','Book'],[CalendarDays,home,homeText],[HelpCircle,'/help','Help'],[UserRound,profile,'Account']].map(([Icon,to,text])=><NavLink key={text} to={to} end={to==='/'}><Icon size={19} aria-hidden="true"/>{text}</NavLink>)}</nav>
    <Help/>
  </div>
}
