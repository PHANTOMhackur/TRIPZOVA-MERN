import {useEffect, useId, useRef, useState} from 'react'
import {MapPin, Plane, TrainFront, Building2, LoaderCircle} from 'lucide-react'
import {
  searchLocalPlaces, searchRemotePlaces, searchNominatim, matchCatalog, freeTextPlace,
  googlePlacesEnabled, resolvePrediction, loadGoogle, googlePin,
} from './places'

/*
 * India-wide location autocomplete (Tranche 16).
 *
 * - Instant suggestions from bookable catalog areas + the bundled India
 *   dataset, then OpenStreetMap Nominatim (countrycodes=in) for any
 *   city/area/address — or Google Places when VITE_GOOGLE_PLACES_KEY is
 *   configured (see places.js). Debounced 350ms, cached, abortable.
 * - Free text is always allowed: typing without picking emits a
 *   {source:'free-text', lat:null, lng:null} place so search never blocks.
 * - Accessible combobox: listbox/option roles, arrow keys, Enter, Escape.
 */
const TYPE_ICON = {airport: Plane, station: TrainFront, city: Building2}
const DEBOUNCE_MS = 350

export default function LocationInput({
  label, value, onChange, catalog = [], placeholder, icon: Icon = MapPin,
  required = false, autoComplete = 'off', className = '',
}) {
  const [text, setText] = useState(value?.label || '')
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [remoteFailed, setRemoteFailed] = useState(false)
  const session=useRef({}), dialog=useRef(), canvas=useRef(), map=useRef(), revision=useRef(0)
  const [pinError,error]=useState('')
  async function selectPin(){
    error('')
    dialog.current.showModal()
    try{
      const {maps}=await loadGoogle()
      if(!canvas.current)return
      const center=value?.lat!=null?{lat:value.lat,lng:value.lng}:{lat:22.5,lng:79}
      map.current=new maps.Map(canvas.current,{center,zoom:value?.lat!=null?15:5,streetViewControl:false,mapTypeControl:false,fullscreenControl:false})
      map.current.addListener('click',e=>map.current.panTo(e.latLng))
    }catch{error('Map unavailable. Search by address instead.')}
  }
  async function confirmPin(){
    const point=map.current?.getCenter()
    if(!point)return
    const id=++revision.current
    try{
      const place=await googlePin(point.lat(),point.lng())
      if(id===revision.current){choose(place);dialog.current.close()}
    }catch{error('Could not verify this address in India. Move the map and retry.')}
  }
  const boxRef = useRef(null)
  const abortRef = useRef(null)
  const timerRef = useRef(null)
  const listId = useId()
  const inputId = useId()

  /* Keep the text in sync when the parent swaps/sets the place. */
  useEffect(() => { if(value?.source!=='free-text'||document.activeElement?.id!==inputId)setText(value?.label || '') }, [value?.key, value?.label])

  useEffect(() => () => {
    revision.current++
    clearTimeout(timerRef.current)
    abortRef.current?.abort()
  }, [])

  useEffect(()=>{
    if(open&&catalog.length&&!loading&&!googlePlacesEnabled){
      const local=searchLocalPlaces(text,catalog)
      setItems(local);setActive(local.length?0:-1)
    }
  },[catalog.length])
  function suggest(query,manual=false) {
    const local = searchLocalPlaces(query, catalog)
    setItems(local)
    setActive(local.length ? 0 : -1)
    setOpen(true)
    clearTimeout(timerRef.current)
    abortRef.current?.abort()
    if ((!googlePlacesEnabled&&!manual)||query.trim().length < 3) { setLoading(false); return }
    setLoading(true)
    timerRef.current = setTimeout(async () => {
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const remote = manual ? await searchNominatim(query,controller.signal) : await searchRemotePlaces(query, controller.signal, session.current)
        if (controller.signal.aborted) return
        setRemoteFailed(false)
        if(remote.length)setActive(0)
        setItems(prev => {

          const merged = [...remote,...prev.filter(p=>!remote.some(r=>r.label===p.label))]
          return merged.slice(0, 8)
        })
      } catch (e) {
        if (!controller.signal.aborted && e?.name !== 'AbortError') setRemoteFailed(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, DEBOUNCE_MS)
  }

  async function choose(place) {
    const id=++revision.current
    clearTimeout(timerRef.current)
    abortRef.current?.abort()
    setLoading(false)
    if(place.prediction){
      session.current={}
      setLoading(true)
      try{place=await resolvePrediction(place.prediction)}
      catch{if(id===revision.current){setRemoteFailed(true);setOpen(true)}return}
      finally{if(id===revision.current)setLoading(false)}
      if(id!==revision.current)return
    }
    const picked = matchCatalog(place, catalog)
    setText(picked.label)
    setOpen(false)
    setActive(-1)
    onChange(picked)
  }

  function type(next) {
    revision.current++
    setText(next)
    /* Free-text fallback: emit immediately so the form can always submit;
       picking a suggestion replaces it with coordinates + state. */
    onChange(next.trim() ? matchCatalog(freeTextPlace(next), catalog) : null)
    suggest(next)
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) { suggest(text); return }
      setActive(i => {
        const next = i + (e.key === 'ArrowDown' ? 1 : -1)
        return Math.max(0, Math.min(items.length - 1, next))
      })
    } else if (e.key === 'Enter' && open && active >= 0 && items[active]) {
      e.preventDefault()
      choose(items[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return <div className={'location-input ' + className} ref={boxRef}
    onBlur={e => { if (!boxRef.current?.contains(e.relatedTarget)) setOpen(false) }}>
    <label className="picker location-picker" htmlFor={inputId}>
      <Icon size={20} aria-hidden="true"/>
      <span className="location-field">
        <span className="location-label">{label}</span>
        <input id={inputId} type="text" role="combobox" aria-expanded={open}
          aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          required={required} autoComplete={autoComplete} placeholder={placeholder}
          value={text}
          onChange={e => type(e.target.value)}
          onFocus={() => { if (text.trim().length >= 2 || catalog.length) suggest(text) }}
          onKeyDown={onKeyDown}/>
      </span>
      {loading && <LoaderCircle className="location-spinner" size={18} aria-hidden="true"/>}
    </label>
    {googlePlacesEnabled&&<>
      <button type="button" onClick={selectPin}>Choose on map</button>
      <dialog ref={dialog} aria-label={label+' map'} onClose={()=>{revision.current++;map.current=null}}>
        <p>Move the map to position the pin for {label}.</p>
        <div style={{position:'relative'}}><div ref={canvas} style={{width:'100%',height:'48vh'}}/>
          <MapPin style={{position:'absolute',left:'50%',top:'50%',transform:'translate(-50%,-100%)',pointerEvents:'none'}} fill="white"/>
        </div>
        {pinError&&<p role="alert">{pinError}</p>}
        <button type="button" className="primary" onClick={confirmPin}>Use pin</button>
        <button type="button" onClick={()=>dialog.current.close()}>Cancel</button>
      </dialog>
    </>}
    {open && (items.length > 0 || loading || remoteFailed || text.trim().length >= 3) &&
      <div className="location-menu">
        <ul className="location-list" role="listbox" id={listId} aria-label={label + ' suggestions'}>
          {items.map((place, i) => {
            const TypeIcon = TYPE_ICON[place.type] || MapPin
            return <li key={place.key + place.label} id={`${listId}-${i}`} role="option"
              aria-selected={i === active}
              className={'location-option' + (i === active ? ' active' : '')}
              onMouseDown={e=>e.preventDefault()} onClick={()=>choose(place)}
              onMouseEnter={() => setActive(i)}>
              <TypeIcon size={17} aria-hidden="true"/>
              <span className="location-option-text">
                <b>{place.name}</b>
                <small>{place.label}{place.source === 'catalog' ? ' · Bookable area' : ''}</small>
              </span>
            </li>
          })}
          {!items.length && !loading &&
            <li className="location-empty" role="option" aria-selected="false" aria-disabled="true">
              No matches — you can still search with the place as typed.
            </li>}
        </ul>
        {(!googlePlacesEnabled||remoteFailed)&&text.trim().length>=3&&<div className="location-more"><button type="button" disabled={loading} onMouseDown={e=>e.preventDefault()} onClick={()=>suggest(text,true)}>{loading?'Searching…':'Search more places'}</button></div>}
        {/* The open-data credit is a licence condition, shown with that data only. */}
        {(remoteFailed||googlePlacesEnabled||items.some(p=>p.source==='nominatim'))&&<p className="location-attribution">
          {remoteFailed
            ? 'Live place search unavailable — showing saved places. Free text still works.'
            : googlePlacesEnabled
              ? 'Google Maps'
              : <>Place data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</>}
        </p>}
      </div>}
  </div>
}
