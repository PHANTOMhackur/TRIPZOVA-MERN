// Tranche 16: shared professional dashboard shell for admin / partner /
// driver. Navigation restructure only — every route, tab and handler stays
// in Admin.jsx / Operations.jsx; this component just frames them with a
// grouped left sidebar, a topbar (role, user, section search, sign out),
// a mobile drawer (focus-trapped, Esc/scrim close, focus returns to the
// hamburger) and a mobile bottom nav.
import {useEffect,useMemo,useRef,useState} from 'react'
import {Link,useNavigate} from 'react-router-dom'
import {ChevronDown,LogOut,Menu,Search,X} from 'lucide-react'
import {Logo} from '../customer/ui'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import LiveNews from './LiveNews.jsx'
import {useAreas} from '../live'
import './dashboard.css'

const MOBILE='(max-width:900px)'

function initials(name){
  const parts=String(name||'').trim().split(/\s+/).filter(Boolean)
  if(!parts.length)return 'TZ'
  return parts.slice(0,2).map(p=>p[0].toUpperCase()).join('')
}

export default function DashboardShell({
  variant,            // 'control' | 'ops' — keeps existing scoped CSS working
  roleLabel,
  userLabel='',
  userSub='',
  title,
  groups=[],          // [{title, items:[{key,to,label,icon:Component}]}]
  activeKey,
  bottomKeys,         // item keys for the mobile bottom nav (max 4)
  onSignOut,
  signOutDisabled=false,
  headerExtra=null,
  news=null,          // {areaKey:{text,to}}: what to count and announce as it arrives
  children,
}){
  const [compact,collapse]=useState(false),areas=useAreas(Boolean(news))
  const waiting=key=>news?.[key]&&areas[key]?.wait||0
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState(''),[unfold,setUnfold]=useState(false)
  const [mobile,setMobile]=useState(()=>typeof window!=='undefined'&&window.matchMedia(MOBILE).matches)
  const navigate=useNavigate()
  const burgerRef=useRef(null),sideRef=useRef(null),closeRef=useRef(null)
  const wasOpen=useRef(false)

  useEffect(()=>{
    const mq=window.matchMedia(MOBILE)
    const update=()=>setMobile(mq.matches)
    update()
    mq.addEventListener('change',update)
    return()=>mq.removeEventListener('change',update)
  },[])

  // Route change: close the drawer and clear the section filter.
  useEffect(()=>{setOpen(false);setQuery('')},[activeKey])

  // Drawer open: lock body scroll, move focus in; close: return focus.
  useEffect(()=>{
    if(!mobile)return
    if(open){
      wasOpen.current=true
      const prev=document.body.style.overflow
      document.body.style.overflow='hidden'
      closeRef.current?.focus({preventScroll:true})
      return()=>{document.body.style.overflow=prev}
    }
    if(wasOpen.current){
      wasOpen.current=false
      burgerRef.current?.focus({preventScroll:true})
    }
  },[open,mobile])

  const items=useMemo(()=>groups.flatMap(g=>g.items),[groups])
  const q=query.trim().toLowerCase()
  const visibleGroups=useMemo(()=>!q?groups:groups
    .map(g=>({...g,items:g.items.filter(i=>i.label.toLowerCase().includes(q))}))
    .filter(g=>g.items.length),[groups,q])
  const matchCount=visibleGroups.reduce((n,g)=>n+g.items.length,0)
  const bottomItems=(bottomKeys?bottomKeys.map(k=>items.find(i=>i.key===k)).filter(Boolean):items.slice(0,4)).slice(0,4)

  function onSearchSubmit(e){
    e.preventDefault()
    const first=visibleGroups[0]?.items[0]
    if(first){setOpen(false);navigate(first.to)}
  }
  function onSideKeyDown(e){
    if(!mobile||!open)return
    if(e.key==='Escape'){e.preventDefault();setOpen(false);return}
    if(e.key!=='Tab')return
    const focusable=sideRef.current?.querySelectorAll('a[href],button:not([disabled]),input:not([disabled])')
    if(!focusable?.length)return
    const first=focusable[0],last=focusable[focusable.length-1]
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  }
  const searchField=(id,className)=>(
    <form className={className} role="search" onSubmit={onSearchSubmit}>
      <Search size={17} aria-hidden="true"/>
      <label className="sr-only" htmlFor={id}>Search sections</label>
      <input id={id} type="search" value={query} autoComplete="off"
        placeholder="Search sections…" onChange={e=>setQuery(e.target.value)}/>
      {query&&<button type="button" className="dash-search-clear" aria-label="Clear section search" onClick={()=>setQuery('')}><X size={15} aria-hidden="true"/></button>}
    </form>
  )

  return <div className={'tz '+variant+' dash'+(!mobile&&compact&&!q?' compact':'')}>
    <a className="dash-skip" href="#dash-content">Skip to content</a>
    {mobile&&open&&<button type="button" className="dash-scrim" aria-label="Close navigation menu" onClick={()=>setOpen(false)}/>}
    <aside ref={sideRef} id="dash-sidebar" className={'dash-side'+(open?' open':'')}
      aria-label={roleLabel+' dashboard'}
      aria-hidden={mobile&&!open?true:undefined}
      inert={mobile&&!open?true:undefined}
      onKeyDown={onSideKeyDown}>
      <div className="dash-brand">
        <Logo/>
        <span className="dash-role-chip">{roleLabel}</span>
        <button ref={closeRef} type="button" className="dash-close" aria-label="Close navigation menu" onClick={()=>setOpen(false)}>
          <X size={19} aria-hidden="true"/>
        </button>
      </div>
      {searchField('dash-search-side','dash-search dash-search-side')}
      <nav className="dash-nav" aria-label={roleLabel}>
        {visibleGroups.map(g=>{const shown=!g.folded||q||unfold||g.items.some(i=>i.key===activeKey);return <div className="dash-group" key={g.title}>
          {g.folded?<button type="button" className="dash-group-title dash-fold" aria-expanded={Boolean(shown)} onClick={()=>setUnfold(!shown)}>{g.title}<ChevronDown size={15} aria-hidden="true"/></button>:<p className="dash-group-title" aria-hidden="true">{g.title}</p>}
          {shown&&<ul className="dash-list">
            {g.items.map(item=>{
              const Icon=item.icon
              const active=item.key===activeKey
              return <li key={item.key}>
                <Link title={item.label} aria-label={item.label} to={item.to} className={'dash-link'+(active?' active':'')}
                  aria-current={active?'page':undefined} onClick={()=>setOpen(false)}>
                  {Icon&&<Icon size={19} strokeWidth={active?2.4:2} aria-hidden="true"/>}
                  <span>{item.label}</span>
                  {waiting(item.key)>0&&<b className="dash-count">{waiting(item.key)>99?'99+':waiting(item.key)}<span className="sr-only"> waiting</span></b>}
                </Link>
              </li>
            })}
          </ul>}
        </div>})}
        {q&&<p role="status" className="dash-search-status">
          {matchCount?matchCount+' section'+(matchCount===1?'':'s')+' match. Press Enter to open the first.':'No sections match “'+query.trim()+'”.'}
        </p>}
      </nav>
      <div className="dash-user">
        <span className="dash-avatar" aria-hidden="true">{initials(userLabel||roleLabel)}</span>
        <span className="dash-user-meta">
          <strong>{userLabel||roleLabel}</strong>
          {userSub&&<small>{userSub}</small>}
        </span>
      </div>
    </aside>
    <div className="dash-main">
      <header className="dash-top">
        {!mobile&&<button className="dash-collapse" aria-controls="dash-sidebar" aria-expanded={!compact||!!q} aria-label={compact?"Expand navigation":"Collapse navigation"} onClick={()=>{setQuery("");collapse(!compact)}}><Menu size={20}/></button>}
        <button ref={burgerRef} type="button" className="dash-burger"
          aria-label="Open navigation menu" aria-expanded={open} aria-controls="dash-sidebar"
          onClick={()=>setOpen(true)}>
          <Menu size={20} aria-hidden="true"/>
        </button>
        <div className="dash-title">
          <small>{roleLabel} / {groups.find(g=>g.items.some(i=>i.key===activeKey))?.title||"Dashboard"}</small>
          <strong>{title}</strong>
        </div>
        {searchField('dash-search-top','dash-search dash-search-top')}
        {headerExtra}
        <span className="dash-top-user">
          <span className="dash-avatar small" aria-hidden="true">{initials(userLabel||roleLabel)}</span>
          <span className="dash-top-user-meta">
            <strong>{userLabel||roleLabel}</strong>
            <small>{roleLabel}</small>
          </span>
        </span>
        <button type="button" className="dash-signout" disabled={signOutDisabled} onClick={onSignOut}>
          <LogOut size={17} aria-hidden="true"/><span>Sign out</span>
        </button>
      </header>
      <main id="dash-content" className="dash-content" tabIndex={-1}><ErrorBoundary where={activeKey}>{children}</ErrorBoundary></main>
    </div>
    {news&&<LiveNews areas={areas} news={news}/>}
    {bottomItems.length>0&&<nav className="dash-bottom" aria-label={roleLabel+' quick navigation'}>
      {bottomItems.map(item=>{
        const Icon=item.icon
        const active=item.key===activeKey
        return <Link key={item.key} to={item.to} className={'dash-bottom-link'+(active?' active':'')}
          aria-current={active?'page':undefined}>
          {Icon&&<Icon size={21} strokeWidth={active?2.4:2} aria-hidden="true"/>}
          <span>{item.shortLabel||item.label}</span>
        </Link>
      })}
      <button type="button" className="dash-bottom-link" aria-expanded={open} aria-controls="dash-sidebar"
        onClick={()=>setOpen(true)}>
        <Menu size={21} aria-hidden="true"/><span>Menu</span>
      </button>
    </nav>}
  </div>
}
