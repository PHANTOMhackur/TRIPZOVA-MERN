import {Navigation} from 'lucide-react'
import {Card} from './ui'
import {place} from './api'

// Same key as address search. VITE_GOOGLE_ROUTE_MAP=yes once Maps Embed API is on.
const KEY=import.meta.env.VITE_GOOGLE_PLACES_KEY||import.meta.env.VITE_GOOGLE_MAPS_API_KEY
const DRAW=Boolean(KEY)&&import.meta.env.VITE_GOOGLE_ROUTE_MAP==='yes'
const point=(j,side)=>Number.isFinite(j[side+'Lat'])&&Number.isFinite(j[side+'Lng'])?j[side+'Lat']+','+j[side+'Lng']:(j[side+'Label']||place(j[side]))+', India'

// The suggested road route, not live tracking. The button needs no key; the
// embedded map appears when the Maps Embed API is switched on for the key.
export default function RouteMap({journey:j}){
  const from=point(j,'from'),to=point(j,'to'),stops=j.stops||[],ids=j.stopIds||[]
  // A stop picked from Google is stored as a code (g-…) plus its place ID.
  const coded=s=>/^g-[a-f0-9]{16,}$/.test(s),byId=stops.length>0&&stops.every((_,i)=>ids[i])
  const named=byId?stops.map((s,i)=>coded(s)?'Stop '+(i+1):place(s)+', India'):stops.filter(s=>!coded(s)).map(s=>place(s)+', India')
  const query=(extra,via)=>new URLSearchParams({...extra,origin:from,destination:to,...(named.length&&{waypoints:(via||named).join('|')})})
  return <Card><h2>Route</h2>
    {DRAW&&<iframe className="route-map" title={'Map of the route from '+(j.fromLabel||place(j.from))+' to '+(j.toLabel||place(j.to))} loading="lazy" allowFullScreen
      src={'https://www.google.com/maps/embed/v1/directions?'+query({key:KEY,mode:'driving'},byId&&ids.map(i=>'place_id:'+i))}/>}
    <a className="map-link" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?'+query({api:1,travelmode:'driving',...(byId&&{waypoint_place_ids:ids.join('|')})})}><Navigation size={17} aria-hidden="true"/>Open route in Google Maps</a>
    <p><small>Google&rsquo;s suggested road route. This is not live tracking of your car.{named.length<stops.length&&' Some stops are not in this link; see the trip details.'}</small></p></Card>
}
