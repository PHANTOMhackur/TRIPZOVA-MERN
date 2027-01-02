import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {Link,NavLink,useLocation,useNavigate} from 'react-router-dom'
import {CarFront,MapPin,Plane,Clock3,CalendarDays,Route,Users,Search as Glass,ArrowUpRight,ArrowLeftRight,Headphones,ShieldCheck,ReceiptText,LocateFixed,ChevronRight,Luggage} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {Button,Loader,Card,Field,Alert,Payment,Fare,Summary,Workspace,useRead,useTask} from './ui'
import {Stops,Filters,Compare,Passenger,RoutePreview} from './Journey'
import {Stars} from './Explore'
import {command,money,when,submit,get,label,keyLabel,place,feeTiers} from './api'
import LocationInput from './LocationInput'
import DateTimePicker from './DateTimePicker'
import './ride-grid.css'
import {catalogToPlace,freeTextPlace,placeKey,placeParams,samePlace,searchLocalPlaces} from './places'
const tabs=[['City ride',CarFront,'/'],['Outstation',Route,'/outstation'],['Airport',Plane,'/airport'],['Rentals',Clock3,'/rentals']]
const names={category:'Category',model:'Specific model',exact:'Exact vehicle'}
function read(k){try{return JSON.parse(sessionStorage.getItem('tz.'+k))}catch{return null}}
const save=(k,v)=>sessionStorage.setItem('tz.'+k,JSON.stringify(v))
const HeroScene=lazy(()=>import('../scene/HeroScene'))
const journeys=[['Mumbai','The coast, the harbour, the city'],['Ahmedabad','Stepwells and old-city lanes'],['Vadodara','Palace gardens'],['Saputara','Hills, forest and a lake']]
const services=[[CarFront,'City ride','Pick-up now or later, within the areas operators cover.','/'],[Route,'Outstation','One way or round trip, with stops along the route.','/outstation'],[Plane,'Airport transfer','Schedule your pick-up around your flight.','/airport'],[Clock3,'Hourly rental','Keep the vehicle and driver for as long as you need.','/rentals']]
const steps=[['Tell us the journey','Pick-up, drop-off, any stops, and how many people and bags.'],['Compare real offers','See operators that serve your route, with the full fare laid out.'],['Book and travel','Reserve the vehicle, then follow your booking from your account.']]
const faqs=[['Do I drive the car myself?','No. Every TRIPZOVA trip comes with a driver from a local operator.'],['When do I see the price?','Before you book. Each offer shows its total and every charge that makes it up.'],['What does cancelling cost?','The cancellation fees for your trip are shown on the review page before you confirm.'],['How do I pay?','Your available payment options appear at checkout. Cash is offered when the operator accepts it.'],['I can’t find a vehicle for my route. Why?','You can search any address in India, but an operator has to serve that route at that time. Try another time or vehicle type.']]
// Google's own free route link: no key, opens Google Maps in a new tab.
const mapPoint=p=>p.lat!=null&&p.lng!=null?p.lat+','+p.lng:p.label+', India'
const mapsRoute=(a,b)=>'https://www.google.com/maps/dir/?'+new URLSearchParams({api:1,travelmode:'driving',origin:mapPoint(a),destination:mapPoint(b)})
function Picker({title,icon:Icon,value,change,items,placeholder}){
  return <label className="picker">{Icon&&<Icon size={20}/>}<span><span className="picker-title">{title}</span><select aria-label={title} required value={value} onChange={e=>change(e.target.value)}><option value="" disabled hidden>{placeholder||'Choose'}</option>{items.map(([v,text])=><option key={v} value={v}>{text}</option>)}</select></span></label>
}
export function Countdown({expiresAt,children}){
  const [now,set]=useState(Date.now)
  useEffect(()=>{const timer=setInterval(()=>set(Date.now()),500);return()=>clearInterval(timer)},[])
  const secs=Math.max(0,Math.ceil((Date.parse(expiresAt)-now)/1000))
  return secs?<><p role="timer">Expires in {Math.floor(secs/60)}:{String(secs%60).padStart(2,'0')}</p>{children}</>:<p role="alert">Expired. <Link to="/vehicles">Search again</Link></p>
}
const NO_CARS='No cars are open for booking yet. Please check back soon.'
function Planner({catalog,mode}){
  const {state}=useLocation(),{user}=useAuth()
  const nav=useNavigate(),places=catalog.data?.places||[],vehicles=catalog.data?.vehicles||[]
  const [f,set]=useState(()=>({timing:'immediate',trip:'one_way',...read('search'),...(mode==='/'?{}:{timing:'scheduled',trip:mode==='/rentals'?'rental':'one_way'}),...state?.plan}))
  const [more,show]=useState(mode!=='/'||Boolean(f.kind&&f.kind!=='category')),change=k=>value=>set(s=>({...s,[k]:value}))
  // One planner serves every journey tab. Changing tab adjusts it in place, so
  // typed places survive and the 3D hero is not rebuilt.
  const shownMode=useRef(mode)
  useEffect(()=>{
    if(shownMode.current===mode)return
    shownMode.current=mode
    set(s=>({...s,timing:mode==='/'?'immediate':'scheduled',trip:mode==='/rentals'?'rental':'one_way'}))
    show(mode!=='/')
  },[mode])
  const noNow=catalog.data?.immediate===false
  useEffect(()=>{if(noNow&&f.timing==='immediate')set(s=>({...s,timing:'scheduled'}))},[noNow,f.timing])
  const kind=f.kind||'category'
  const options=vehicles.map(v=>[kind==='exact'?v._id:v[kind+'Key'],kind==='exact'?v.vehicleName+' · '+v._id.slice(-5):keyLabel(v[kind+'Key'])]).filter(([v])=>v)
  // 'any' is offered only when the service says it accepts it.
  const choices=[...(catalog.data?.anyVehicle&&kind==='category'&&options.length?[['any','Any vehicle']]:[]),...new Map(options)]
  const resolvePlace=(place,key)=>place||(key?(places.find(p=>p.key===key)?catalogToPlace(places.find(p=>p.key===key)):freeTextPlace(label(key))):null)
  const fromPlace=resolvePlace(f.fromPlace,f.from),toPlace=resolvePlace(f.toPlace,f.to)
  const setPlace=(field,placeField)=>place=>set(s=>({...s,[field]:place?placeKey(place):'',[placeField]:place||undefined}))
  const sameLocations=Boolean(fromPlace&&toPlace&&samePlace(fromPlace,toPlace))
  const noCars=Boolean(catalog.data&&!choices.length)
  const missing=noCars?NO_CARS:!catalog.data?catalog.error?'We could not load the cars. Press Retry below, then search again.':'Cars are still loading. Try again in a moment.':!fromPlace?'Choose where to pick you up.':!toPlace?'Choose where you want to go.':sameLocations?'Choose two different locations.':''
  const [asked,ask]=useState(false),problem=sameLocations?'Choose two different locations.':asked?missing:''
  // The button always answers: it says what is missing instead of staying grey.
  function explain(e){
    ask(Boolean(missing))
    if(!missing)return
    e.preventDefault()
    if(catalog.data&&!noCars&&(!fromPlace||!toPlace))e.currentTarget.form.querySelectorAll('[role=combobox]')[fromPlace?1:0]?.focus()
  }
  function search(e){
    e.preventDefault()
    if(missing){ask(true);return}
    const x={from:f.from,to:f.to,fromPlace,toPlace,timing:f.timing,trip:f.trip,riders:f.riders||1,bags:f.bags??0,kind,key:f.key||choices[0]?.[0]}
    if(x.timing==='scheduled')x.pickupAt=new Date(f.pickupAt).toISOString()
    if(x.trip==='round_trip')x.returnAt=new Date(f.returnAt).toISOString()
    if(x.trip==='rental')x.minutes=Number(f.minutes||60)
    if(f.stops?.length){x.stops=f.stops;if(f.stopPlaces?.length)x.stopPlaces=f.stopPlaces}
    if(f.operator)x.operator=f.operator
    if(user&&['customer','traveller'].includes(user.role))for(const key of [x.from,x.to])if(places.some(p=>p.key===key))submit('/me/saved',{kind:'recent',places:[key]}).catch(()=>{})
    save('search',x);nav('/vehicles')
  }
  const local=d=>d&&Number.isFinite(+new Date(d))?new Date(+new Date(d)-new Date(d).getTimezoneOffset()*60000).toISOString().slice(0,16):''
  return <main>
    <div className="hero"><Suspense fallback={null}><HeroScene/></Suspense><div className="wrap hero-copy"><small className="inline hero-eyebrow"><MapPin size={14} aria-hidden="true"/> CHAUFFEUR-DRIVEN TRAVEL</small><h1>Your next ride,<br/><em>your way.</em></h1><p>Search anywhere in India. Compare vehicles and fares where local operators serve your route.</p></div></div>
    <div className="wrap">
    <form className="panel" aria-label="Plan your journey" onSubmit={search}>
      <nav className="tabs" aria-label="Journey type">{tabs.map(([name,Icon,path])=><NavLink className={mode===path?'selected':''} key={path} to={path} end><Icon size={18} aria-hidden="true"/>{name}</NavLink>)}</nav>
      <div className="searchbar">
        <LocationInput label="Pick-up" icon={LocateFixed} catalog={places} value={fromPlace} onChange={setPlace('from','fromPlace')} placeholder="City, area or address" required/>
        <button type="button" aria-label="Swap locations" className="swap icon" onClick={()=>set({...f,from:f.to,to:f.from,fromPlace:f.toPlace,toPlace:f.fromPlace,stops:[...(f.stops||[])].reverse(),stopPlaces:[...(f.stopPlaces||[])].reverse()})}><ArrowLeftRight size={16}/></button>
        <LocationInput label="Drop-off" icon={MapPin} catalog={places} value={toPlace} onChange={setPlace('to','toPlace')} placeholder="Where to?" required/>
        <Picker title="When" icon={CalendarDays} value={f.timing} items={[...(noNow?[]:[['immediate','Now']]),['scheduled','Schedule']]} change={v=>{change('timing')(v);show(true)}}/>
        <Picker title="Passengers" icon={Users} value={f.riders||1} items={Array.from({length:16},(_,i)=>[i+1,(i+1)+' rider'+(i?'s':'')])} change={v=>change('riders')(Number(v))}/>
        <Button type="submit" onClick={explain}><Glass size={18} aria-hidden="true"/>Find rides</Button>
      </div>
      {problem?<Alert>{problem}</Alert>:noCars&&<p role="status" className="empty-state">{NO_CARS}</p>}
      <div className="plan-line"><button type="button" className="text" aria-expanded={more} onClick={()=>show(!more)}>{more?'Fewer options':'Journey, luggage & vehicle options'} <ChevronRight size={15}/></button>
      {!fromPlace||!toPlace||sameLocations?<span>See route on Google Maps</span>:<a target="_blank" rel="noreferrer" href={mapsRoute(fromPlace,toPlace)}>See route on Google Maps <ArrowUpRight size={15} aria-hidden="true"/></a>}</div>
      <div className="options">
        {f.timing==='scheduled'&&<DateTimePicker title="Pickup time" min={local(Date.now())} value={local(f.pickupAt)} onChange={e=>change('pickupAt')(e.target.value)}/>}
        {more&&<Picker title="Journey" value={f.trip} change={change('trip')} items={[['one_way','One way'],['round_trip','Round trip'],['rental','Hourly rental']]}/>}
        {f.trip==='round_trip'&&<DateTimePicker title="Return time" min={local(f.pickupAt||Date.now())} value={local(f.returnAt)} onChange={e=>change('returnAt')(e.target.value)}/>}
        {f.trip==='rental'&&<Field title="Rental minutes" type="number" min="1" value={f.minutes??60} onChange={e=>change('minutes')(e.target.value)}/>}
        {more&&<><Field title="Bags" type="number" min="0" value={f.bags??0} onChange={e=>change('bags')(e.target.value===''?'':Number(e.target.value))}/>
        <Picker title="Vehicle promise" items={Object.entries(names)} value={kind} change={v=>set({...f,kind:v,key:''})}/>
        <Picker title="Vehicle" items={choices} value={f.key||choices[0]?.[0]||''} change={change('key')}/></>}
      </div>
      <Stops {...{f,set,places}}/>
      {catalog.error?<><Alert>We could not load bookable rides. Check your connection and try again.</Alert><button type="button" className="text" onClick={catalog.retry}>Retry</button></>:!catalog.data?<Loader label="Loading bookable rides"/>:null}
    </form>
    <section className="services" aria-labelledby="services-title"><h2 id="services-title">One place for every kind of trip</h2><div className="service-grid">{services.map(([Icon,name,text,to],i)=><Link key={name} to={to} className="service" style={{"--i":i}} onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}><span className="service-icon"><Icon size={24} aria-hidden="true"/></span><b>{name}</b><span>{text}</span><ArrowUpRight className="service-go" size={20} aria-hidden="true"/></Link>)}</div></section>
    <section className="destinations"><div className="line"><div><h2>Popular destinations</h2><p>Plan your next outstation trip, anywhere in India.</p></div><Link to="/outstation">All trips →</Link></div>
    <div className="photos">{journeys.map(([name,note],i)=><button type="button" key={name} aria-label={'Plan a trip to '+name} onClick={()=>{
      const place=searchLocalPlaces(name,places,1)[0]
      if(place){set({...f,to:placeKey(place),toPlace:place,timing:'scheduled'});show(true);document.querySelector('.panel')?.scrollIntoView({behavior:'smooth'})}
      else nav('/unavailable?city='+name)
    }}><img src={'/travel/'+(i+1)+'.jpg'} alt="" aria-hidden="true" loading="lazy"/><span className="line"><span><b>{name}</b><small>{note}</small></span><ArrowUpRight size={18} aria-hidden="true"/></span></button>)}</div></section></div>
    <section className="journey-steps" aria-labelledby="steps-title"><div className="wrap"><h2 id="steps-title">How a booking works</h2><ol>{steps.map(([name,text],i)=><li key={name} style={{"--i":i}}><span className="step-dot" aria-hidden="true">{i+1}</span><b>{name}</b><p>{text}</p></li>)}</ol></div></section>
    <section className="trust"><div className="wrap line">{[[ShieldCheck,'Check before booking','Review the operator and vehicle.'],[ReceiptText,'See the fare upfront','Compare the full fare breakdown.'],[Headphones,'Help on your trip','Contact support from your account.']].map(([Icon,a,b])=><div key={a} className="inline"><Icon aria-hidden="true"/><div><strong>{a}</strong><small>{b}</small></div></div>)}</div></section>
    <section className="wrap faq" aria-labelledby="faq-title"><div><h2 id="faq-title">Good to know</h2><p>Something else on your mind?</p><Link to="/help">Visit the help centre <ArrowUpRight size={16} aria-hidden="true"/></Link></div><div>{faqs.map(([q,a])=><details key={q} name="faq"><summary>{q}</summary><p>{a}</p></details>)}</div></section>
    <section className="wrap"><div className="partner-band"><div><h2>Run a travel business?</h2><p>List your vehicles, manage drivers and take bookings from one dashboard.</p></div><Link className="primary" to="/partners">Partner with us</Link></div></section>
  </main>
}
function RidePhoto({vehicle}){
  const [broken,setBroken]=useState(false)
  return vehicle.photos?.[0]&&!broken?<img className="ride-photo" loading="lazy" alt={vehicle.name} src={vehicle.photos[0]} onError={()=>setBroken(true)}/>:<span className="ride-photo ride-blank"><CarFront size={40} aria-hidden="true"/><small>No photo yet</small></span>
}
function Offers({x:original}){
  const [x,journey]=useState(original),[filters,filter]=useState({}),[selected,compare]=useState([])
  const [sort,orderBy]=useState('recommended')
  const {operator,...request}=x
  const [after,set]=useState(''),{user}=useAuth(),nav=useNavigate(),task=useTask()
  const {fromPlace,toPlace,stopPlaces,...flat}=x
  const offerParams={...flat,...placeParams('from',fromPlace),...placeParams('to',toPlace),
    ...(stopPlaces?.some(p=>p?.placeId)?{stopIds:JSON.stringify(stopPlaces.map(p=>p?.placeId||null))}:{}),...filters,...(after?{after}:{})}
  const {data,error,retry}=useRead('/offers?'+new URLSearchParams(offerParams))
  function select(v){
    if(!user)return nav('/login?redirect=/vehicles')
    task.run(async()=>{
      const{fromPlace:fp,toPlace:tp,stopPlaces:sp,...flatReq}=request;const quote=await command('/quotes',{...flatReq,...(flatReq.key==='any'?{key:v.category}:{}),...placeParams('from',fp),...placeParams('to',tp),...(sp?.some(p=>p?.placeId)?{stopIds:sp.map(p=>p?.placeId||null)}:{}),vehicleId:v.vehicleId},user.id)
      save('checkout',{actor:user.id,quote,v});nav('/booking')
    })
  }
  return <Workspace title="Compare rides" className="workspace-results" side={<Summary><h2>{x.fromPlace?.label||label(x.from)} → {x.toPlace?.label||label(x.to)}</h2><p>{x.pickupAt?when(x.pickupAt):'As soon as available'} · {x.riders} {x.riders===1?'rider':'riders'} · {x.bags} {x.bags===1?'bag':'bags'}</p><p>{names[x.kind]}: {keyLabel(x.key)}</p><Link className="primary" to="/">Edit journey</Link></Summary>}>
    <Filters x={original} apply={(plan,f)=>{set('');journey(plan);filter(f);compare([])}}/>
    <Compare items={selected}/>{data?.items?.length>1&&<label className="ride-sort">Sort this page<select value={sort} onChange={e=>orderBy(e.target.value)}><option value="recommended">Original order</option><option value="low">Lowest fare</option><option value="high">Highest fare</option><option value="seats">Most seats</option></select></label>}
    <Alert>{error||task.error}</Alert>{error?<button type="button" onClick={retry}>Retry search</button>:!data?<Loader label="Loading rides"/>:<Card><h2 className="visually-hidden">Available rides</h2><p role="status">{data.items.length?data.items.length+' ride'+(data.items.length===1?'':'s')+' on this page':''}</p>
    {!data.items.length&&<p role="status" className="empty-state">{data.nextCursor?'No matches on this page. Continue to more rides.':data.reason==='OUTSIDE_SERVICE_AREA'?'No operator on this page covers all stops. Try a different pickup or destination.':'No cars available for this journey. Try another time or vehicle.'}</p>}
    {data.items.length>0&&<div className="ride-grid">{[...data.items].sort((a,b)=>sort==='low'?a.totalPaise-b.totalPaise:sort==='high'?b.totalPaise-a.totalPaise:sort==='seats'?b.seats-a.seats:0).map(v=><article className="ride-option" key={v.vehicleId}><button type="button" className="offer line" disabled={task.busy} onClick={()=>select(v)}><RidePhoto vehicle={v}/><span className="ride-info"><b>{v.name}</b><small>{v.operator||'Operator name unavailable'} · {keyLabel(v.category||v.model)}</small><span className="chips"><i><Users size={14} aria-hidden="true"/>{v.seats} seats</i><i><Luggage size={14} aria-hidden="true"/>{v.bags} bags</i>{v.ac&&<i>{v.ac==='ac'?'AC':label(v.ac)}</i>}{v.features.filter(f=>f.toLowerCase()!==v.ac?.toLowerCase()).map(f=><i key={f}>{label(f)}</i>)}</span></span><span className="ride-price"><strong>{money(v.totalPaise)}</strong><small>total fare</small><span className="ride-cta">Choose</span></span></button>
    <Stars rating={v.rating}/><div className="inline">
    <Link to={'/vehicles/'+v.vehicleId}>Vehicle details</Link><Link to={'/operators/'+v.partner}>Operator profile</Link>
    <label className="inline"><input type="checkbox" aria-label={'Compare '+v.name} checked={selected.some(r=>r.vehicleId===v.vehicleId)} disabled={selected.length>=3&&!selected.some(r=>r.vehicleId===v.vehicleId)} onChange={e=>compare(e.target.checked?[...selected,v]:selected.filter(r=>r.vehicleId!==v.vehicleId))}/>Compare</label></div>
    <details><summary>Route &amp; charges</summary><RoutePreview legs={v.legs}/><Fare quote={v} title="Quoted charges"/></details></article>)}</div>}
    {data.unverified>0&&<p role="status" className="warning">{data.unverified} more vehicle{data.unverified===1?'':'s'} could not be checked because route information is temporarily unavailable. <button type="button" onClick={retry}>Check again</button></p>}
    {data.nextCursor&&<button type="button" onClick={()=>set(data.nextCursor)}>More rides</button>}{after&&<button type="button" onClick={()=>set('')}>First page</button>}</Card>}
  </Workspace>
}
function Review({user}){
  const [order,set]=useState(()=>read('checkout')),[cash,choose]=useState(false)
  const task=useTask(),nav=useNavigate(),[passenger,details]=useState({}),prefs=useRead('/me/preferences'),[coupon,code]=useState('')
  useEffect(()=>{
    if(order?.actor!==user.id||!order?.hold)return
    let live=true
    get('/me/holds/'+order.hold.id+'/booking').then(b=>{
      if(live&&b?.id){sessionStorage.removeItem('tz.checkout');nav('/trips/'+b.id,{replace:true})}
    }).catch(()=>{if(live)task.warn('Unable to check your last request. Check My trips before starting again.')})
    return()=>{live=false}
  },[order,user.id,nav])
  if(!order||order.actor!==user.id)return <Workspace title="No current quote"><Link to="/">Find rides</Link></Workspace>
  const {quote:q,v,hold}=order,j=q.journey
  async function next(){
    if(!hold){
      const h=await command('/holds',{quoteId:q.id},user.id)
      const updated={...order,hold:h};save('checkout',updated);set(updated)
    }else{
      const fields=Object.fromEntries(Object.entries(passenger).filter(([,v])=>v?.trim()))
      const b=await command('/bookings',{holdId:hold.id,...fields},user.id)
      sessionStorage.removeItem('tz.checkout');nav('/trips/'+b.id,{replace:true})
    }
  }
  return <Workspace title="Review and pay" side={<Summary><h2>{money(q.totalPaise)}</h2><p>{hold?'Vehicle held':'Quote only'} · {q.confirmation==='request'?'Partner approval required':'Instant confirmation'}</p>
    <Countdown expiresAt={hold?.expiresAt||q.expiresAt}><Button form="passengers" type="submit" disabled={task.busy||!cash}>{hold?'Submit booking':'Hold vehicle'}</Button>{!cash&&<p>{q.cashEnabled?'Select Cash under Payment method to continue.':'Cash is not available for this quote and online payment is unavailable, so this booking cannot be completed here.'}</p>}</Countdown>
    <Alert>{task.error}</Alert><Link to={q.tour?'/tours/'+q.tour.id:'/vehicles'}>Back to offers</Link></Summary>}>
    <Card><p className="checkout-step" role="status">{hold?"3 of 3 - Confirm your booking":"2 of 3 - Check your fare"}</p><h2>{j.fromLabel||place(j.from)} &rarr; {j.toLabel||place(j.to)}</h2><p>{when(j.pickupAt)} · {v.name} · {v.operator||'Operator name unavailable'}</p><p>{j.kind==='exact'||!j.key?names[j.kind]:names[j.kind]+': '+keyLabel(j.key)} · {j.riders} {j.riders===1?'rider':'riders'} · {j.bags} {j.bags===1?'bag':'bags'}</p>
    <RoutePreview legs={q.legs}/><Fare quote={q}/>
    {q.tour&&<p>Included: {q.tour.inclusions.join(', ')} · Excluded: {q.tour.exclusions.join(', ')}</p>}
    {/* Coupon sales control: only rendered when the server promotions flag is on (off outside test fixtures); rides-only launch keeps it hidden. */}
    {!q.tour&&!hold&&prefs.data?.promotions&&<form onSubmit={e=>{
      e.preventDefault()
      task.run(async()=>{
        const input={...j,vehicleId:v.vehicleId}
        if(input.timing==='immediate')delete input.pickupAt
        if(coupon.trim())input.coupon=coupon.trim().toUpperCase()
        const quote=await command('/quotes',input,user.id)
        const updated={...order,quote};set(updated);save('checkout',updated);choose(false)
      })
    }}><label>Coupon<input value={coupon} autoComplete="off" onChange={e=>code(e.target.value)}/></label><button type="submit" disabled={task.busy}>{coupon?'Apply coupon':'Continue without offer'}</button></form>}
    <Payment cash={q.cashEnabled} checked={cash} onChange={()=>choose(true)}/></Card>
    <form id="passengers" onSubmit={e=>{e.preventDefault();if(cash)task.run(next)}}><Passenger value={passenger} set={details}/></form>
    <Card><h3>Cancellation fees</h3>{feeTiers(q.cancellation).map(t=><p key={t.minSec}>{t.text}: {money(t.feePaise)}</p>)}<Link to="/cancellation-policy">How refunds work</Link></Card>
  </Workspace>
}
export default function Search(){
  const {pathname}=useLocation(),{user}=useAuth(),catalog=useRead(pathname==='/booking'?null:'/catalog')
  const x=read('search')
  if(pathname==='/booking')return <Review user={user}/>
  if(pathname==='/vehicles'&&x)return <Offers x={x}/>
  return <Planner mode={pathname} catalog={catalog}/>
}
