/*
 * India-wide location search (Tranche 16).
 *
 * Place object contract — carried through search state, the /offers query
 * string (flattened as fromLabel/fromLat/fromLng/fromState, to*, and
 * stopPlaces as JSON) and the POST /quotes body (fromPlace / toPlace /
 * stopPlaces objects):
 *
 *   { key, label, name, state, lat, lng, type, source }
 *
 *   key    stable slug. Catalog (bookable service-area) places keep their
 *          server key; every other Indian place is "in-<slug>[-<state>]".
 *   label  full human label, e.g. "Andheri West, Mumbai, Maharashtra".
 *   name   short name, e.g. "Andheri West".
 *   state  Indian state / UT name when known, else ''.
 *   lat/lng numbers, or null for free-text entries the user typed without
 *          picking a suggestion (free-text fallback is always allowed).
 *   type   city | area | airport | station | address | place
 *   source catalog | local | nominatim | google | geolocation | free-text
 *
 * Providers, in order:
 *   1. Bookable catalog places from GET /catalog (always first).
 *   2. Bundled local India dataset below — instant, offline, no key.
 *   3. OpenStreetMap Nominatim (countrycodes=in) for any city / area /
 *      address in India. Usage policy respected: debounced by the input,
 *      results cached, in-flight requests aborted, and requests spaced
 *      >=1.1s apart. Attribution is rendered by LocationInput.
 *   4. OPTIONAL Google Places plug-in: set VITE_GOOGLE_PLACES_KEY in the
 *      client build env (Vercel project env / client/.env.local) and the
 *      Google provider below activates automatically — no code change.
 *      It is NOT required; without the key nothing Google-related loads.
 *      (CSP must then allow maps.googleapis.com in script-src and
 *      connect-src — already added to client/index.html; the Vercel
 *      response-header CSP needs the same hosts. See tranche report.)
 */

const P = (name, state, lat, lng, type = 'city', aliases = []) =>
  ({name, state, lat, lng, type, aliases})

/* Bundled fallback dataset: major cities in every state/UT, key areas,
 * airports and railway stations. Coordinates are city-centre approximations
 * for search/quote purposes; Nominatim refines exact addresses. */
export const INDIA_PLACES = [
  // Gujarat (home market — areas first)
  P('Surat', 'Gujarat', 21.1702, 72.8311), P('Adajan, Surat', 'Gujarat', 21.1959, 72.7933, 'area'),
  P('Vesu, Surat', 'Gujarat', 21.1417, 72.7707, 'area'), P('Athwa, Surat', 'Gujarat', 21.1823, 72.8087, 'area'),
  P('Katargam, Surat', 'Gujarat', 21.2137, 72.8622, 'area'), P('Udhna, Surat', 'Gujarat', 21.1677, 72.8567, 'area'),
  P('Pal, Surat', 'Gujarat', 21.1857, 72.7756, 'area'), P('Piplod, Surat', 'Gujarat', 21.1628, 72.7764, 'area'),
  P('Surat Airport (STV)', 'Gujarat', 21.1141, 72.7418, 'airport', ['stv']),
  P('Surat Railway Station', 'Gujarat', 21.2056, 72.8410, 'station'),
  P('Ahmedabad', 'Gujarat', 23.0225, 72.5714), P('Vadodara', 'Gujarat', 22.3072, 73.1812, 'city', ['baroda']),
  P('Rajkot', 'Gujarat', 22.3039, 70.8022), P('Gandhinagar', 'Gujarat', 23.2156, 72.6369),
  P('Bhavnagar', 'Gujarat', 21.7645, 72.1519), P('Jamnagar', 'Gujarat', 22.4707, 70.0577),
  P('Junagadh', 'Gujarat', 21.5222, 70.4579), P('Anand', 'Gujarat', 22.5645, 72.9289),
  P('Nadiad', 'Gujarat', 22.6939, 72.8616), P('Bharuch', 'Gujarat', 21.7051, 72.9959),
  P('Navsari', 'Gujarat', 20.9467, 72.9520), P('Valsad', 'Gujarat', 20.5992, 72.9342),
  P('Vapi', 'Gujarat', 20.3893, 72.9106), P('Saputara', 'Gujarat', 20.5789, 73.7469),
  P('Dwarka', 'Gujarat', 22.2442, 68.9685), P('Somnath', 'Gujarat', 20.8880, 70.4013),
  P('Statue of Unity, Kevadia', 'Gujarat', 21.8380, 73.7191, 'place', ['ekta nagar']),
  P('Ahmedabad Airport (AMD)', 'Gujarat', 23.0734, 72.6347, 'airport', ['amd', 'sardar vallabhbhai patel']),
  P('Ahmedabad Railway Station', 'Gujarat', 23.0265, 72.6008, 'station'),
  P('Vadodara Railway Station', 'Gujarat', 22.3106, 73.1806, 'station'),
  // Maharashtra
  P('Mumbai', 'Maharashtra', 19.0760, 72.8777, 'city', ['bombay']),
  P('Andheri West, Mumbai', 'Maharashtra', 19.1363, 72.8277, 'area'),
  P('Bandra West, Mumbai', 'Maharashtra', 19.0596, 72.8295, 'area'),
  P('Powai, Mumbai', 'Maharashtra', 19.1176, 72.9060, 'area'),
  P('Thane', 'Maharashtra', 19.2183, 72.9781), P('Navi Mumbai', 'Maharashtra', 19.0330, 73.0297),
  P('Pune', 'Maharashtra', 18.5204, 73.8567), P('Nagpur', 'Maharashtra', 21.1458, 79.0882),
  P('Nashik', 'Maharashtra', 19.9975, 73.7898), P('Aurangabad', 'Maharashtra', 19.8762, 75.3433, 'city', ['chhatrapati sambhajinagar']),
  P('Kolhapur', 'Maharashtra', 16.7050, 74.2433), P('Solapur', 'Maharashtra', 17.6599, 75.9064),
  P('Lonavala', 'Maharashtra', 18.7546, 73.4062), P('Mahabaleshwar', 'Maharashtra', 17.9235, 73.6586),
  P('Mumbai Airport (BOM)', 'Maharashtra', 19.0896, 72.8656, 'airport', ['bom', 'csmia']),
  P('Pune Airport (PNQ)', 'Maharashtra', 18.5822, 73.9197, 'airport', ['pnq']),
  P('Mumbai Central Station', 'Maharashtra', 18.9690, 72.8194, 'station'),
  P('Pune Railway Station', 'Maharashtra', 18.5284, 73.8744, 'station'),
  // Delhi / NCR / north
  P('New Delhi', 'Delhi', 28.6139, 77.2090, 'city', ['delhi']),
  P('Connaught Place, New Delhi', 'Delhi', 28.6315, 77.2167, 'area', ['cp']),
  P('Gurugram', 'Haryana', 28.4595, 77.0266, 'city', ['gurgaon']),
  P('Noida', 'Uttar Pradesh', 28.5355, 77.3910), P('Ghaziabad', 'Uttar Pradesh', 28.6692, 77.4538),
  P('Faridabad', 'Haryana', 28.4089, 77.3178), P('Chandigarh', 'Chandigarh', 30.7333, 76.7794),
  P('Jaipur', 'Rajasthan', 26.9124, 75.7873), P('Udaipur', 'Rajasthan', 24.5854, 73.7125),
  P('Jodhpur', 'Rajasthan', 26.2389, 73.0243), P('Ajmer', 'Rajasthan', 26.4499, 74.6399),
  P('Kota', 'Rajasthan', 25.2138, 75.8648), P('Bikaner', 'Rajasthan', 28.0229, 73.3119),
  P('Jaisalmer', 'Rajasthan', 26.9154, 70.9083), P('Pushkar', 'Rajasthan', 26.4899, 74.5511),
  P('Lucknow', 'Uttar Pradesh', 26.8467, 80.9462), P('Kanpur', 'Uttar Pradesh', 26.4499, 80.3319),
  P('Agra', 'Uttar Pradesh', 27.1767, 78.0081), P('Varanasi', 'Uttar Pradesh', 25.3176, 82.9739, 'city', ['banaras', 'kashi']),
  P('Prayagraj', 'Uttar Pradesh', 25.4358, 81.8463, 'city', ['allahabad']),
  P('Meerut', 'Uttar Pradesh', 28.9845, 77.7064), P('Dehradun', 'Uttarakhand', 30.3165, 78.0322),
  P('Haridwar', 'Uttarakhand', 29.9457, 78.1642), P('Rishikesh', 'Uttarakhand', 30.0869, 78.2676),
  P('Nainital', 'Uttarakhand', 29.3919, 79.4542), P('Mussoorie', 'Uttarakhand', 30.4598, 78.0664),
  P('Shimla', 'Himachal Pradesh', 31.1048, 77.1734), P('Manali', 'Himachal Pradesh', 32.2396, 77.1887),
  P('Dharamshala', 'Himachal Pradesh', 32.2190, 76.3234), P('Amritsar', 'Punjab', 31.6340, 74.8723),
  P('Ludhiana', 'Punjab', 30.9010, 75.8573), P('Jalandhar', 'Punjab', 31.3260, 75.5762),
  P('Srinagar', 'Jammu and Kashmir', 34.0837, 74.7973), P('Jammu', 'Jammu and Kashmir', 32.7266, 74.8570),
  P('Leh', 'Ladakh', 34.1526, 77.5771),
  P('Delhi Airport (DEL)', 'Delhi', 28.5562, 77.1000, 'airport', ['del', 'igi', 'indira gandhi']),
  P('Jaipur Airport (JAI)', 'Rajasthan', 26.8242, 75.8122, 'airport', ['jai']),
  P('New Delhi Railway Station', 'Delhi', 28.6429, 77.2194, 'station', ['ndls']),
  // Central / east
  P('Indore', 'Madhya Pradesh', 22.7196, 75.8577), P('Bhopal', 'Madhya Pradesh', 23.2599, 77.4126),
  P('Jabalpur', 'Madhya Pradesh', 23.1815, 79.9864), P('Gwalior', 'Madhya Pradesh', 26.2183, 78.1828),
  P('Ujjain', 'Madhya Pradesh', 23.1765, 75.7885), P('Raipur', 'Chhattisgarh', 21.2514, 81.6296),
  P('Kolkata', 'West Bengal', 22.5726, 88.3639, 'city', ['calcutta']),
  P('Darjeeling', 'West Bengal', 27.0360, 88.2627), P('Siliguri', 'West Bengal', 26.7271, 88.3953),
  P('Durgapur', 'West Bengal', 23.5204, 87.3119), P('Patna', 'Bihar', 25.5941, 85.1376),
  P('Gaya', 'Bihar', 24.7914, 85.0002), P('Ranchi', 'Jharkhand', 23.3441, 85.3096),
  P('Jamshedpur', 'Jharkhand', 22.8046, 86.2029), P('Bhubaneswar', 'Odisha', 20.2961, 85.8245),
  P('Puri', 'Odisha', 19.8135, 85.8312), P('Cuttack', 'Odisha', 20.4625, 85.8830),
  P('Guwahati', 'Assam', 26.1445, 91.7362), P('Shillong', 'Meghalaya', 25.5788, 91.8933),
  P('Imphal', 'Manipur', 24.8170, 93.9368), P('Agartala', 'Tripura', 23.8315, 91.2868),
  P('Aizawl', 'Mizoram', 23.7271, 92.7176), P('Kohima', 'Nagaland', 25.6751, 94.1086),
  P('Itanagar', 'Arunachal Pradesh', 27.0844, 93.6053), P('Gangtok', 'Sikkim', 27.3389, 88.6065),
  P('Kolkata Airport (CCU)', 'West Bengal', 22.6547, 88.4467, 'airport', ['ccu']),
  P('Howrah Railway Station', 'West Bengal', 22.5839, 88.3424, 'station'),
  // South / west coast
  P('Bengaluru', 'Karnataka', 12.9716, 77.5946, 'city', ['bangalore']),
  P('Koramangala, Bengaluru', 'Karnataka', 12.9352, 77.6245, 'area'),
  P('Whitefield, Bengaluru', 'Karnataka', 12.9698, 77.7500, 'area'),
  P('Mysuru', 'Karnataka', 12.2958, 76.6394, 'city', ['mysore']),
  P('Mangaluru', 'Karnataka', 12.9141, 74.8560, 'city', ['mangalore']),
  P('Hubballi', 'Karnataka', 15.3647, 75.1240, 'city', ['hubli']),
  P('Coorg', 'Karnataka', 12.3375, 75.8069, 'place', ['madikeri']),
  P('Chennai', 'Tamil Nadu', 13.0827, 80.2707, 'city', ['madras']),
  P('Anna Nagar, Chennai', 'Tamil Nadu', 13.0850, 80.2101, 'area'),
  P('Coimbatore', 'Tamil Nadu', 11.0168, 76.9558), P('Madurai', 'Tamil Nadu', 9.9252, 78.1198),
  P('Tiruchirappalli', 'Tamil Nadu', 10.7905, 78.7047, 'city', ['trichy']),
  P('Salem', 'Tamil Nadu', 11.6643, 78.1460), P('Ooty', 'Tamil Nadu', 11.4102, 76.6950, 'place', ['udhagamandalam']),
  P('Pondicherry', 'Puducherry', 11.9416, 79.8083, 'city', ['puducherry']),
  P('Hyderabad', 'Telangana', 17.3850, 78.4867),
  P('Hitech City, Hyderabad', 'Telangana', 17.4435, 78.3772, 'area'),
  P('Warangal', 'Telangana', 17.9689, 79.5941),
  P('Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185, 'city', ['vizag']),
  P('Vijayawada', 'Andhra Pradesh', 16.5062, 80.6480), P('Tirupati', 'Andhra Pradesh', 13.6288, 79.4192),
  P('Kochi', 'Kerala', 9.9312, 76.2673, 'city', ['cochin']),
  P('Thiruvananthapuram', 'Kerala', 8.5241, 76.9366, 'city', ['trivandrum']),
  P('Kozhikode', 'Kerala', 11.2588, 75.7804, 'city', ['calicut']),
  P('Thrissur', 'Kerala', 10.5276, 76.2144), P('Munnar', 'Kerala', 10.0889, 77.0595),
  P('Alappuzha', 'Kerala', 9.4981, 76.3388, 'city', ['alleppey']),
  P('Panaji', 'Goa', 15.4909, 73.8278, 'city', ['panjim']),
  P('Calangute, Goa', 'Goa', 15.5439, 73.7553, 'area'), P('Margao, Goa', 'Goa', 15.2993, 73.9788, 'area'),
  P('Bengaluru Airport (BLR)', 'Karnataka', 13.1986, 77.7066, 'airport', ['blr', 'kempegowda']),
  P('Chennai Airport (MAA)', 'Tamil Nadu', 13.0600, 80.1700, 'airport', ['maa']),
  P('Hyderabad Airport (HYD)', 'Telangana', 17.2403, 78.4294, 'airport', ['hyd', 'rajiv gandhi']),
  P('Kochi Airport (COK)', 'Kerala', 10.1520, 76.4019, 'airport', ['cok']),
  P('Goa Airport (GOI)', 'Goa', 15.3808, 73.8314, 'airport', ['goi', 'dabolim']),
  P('Chennai Central Station', 'Tamil Nadu', 13.0827, 80.2755, 'station'),
  P('Bengaluru City Station', 'Karnataka', 12.9781, 77.5697, 'station', ['ksr']),
  P('Secunderabad Station', 'Telangana', 17.4344, 78.5014, 'station'),
]

export const slugify = s => String(s || '').toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)

export const placeKey = place => place?.key ||
  'in-' + slugify(place?.name || place?.label) + (place?.state ? '-' + slugify(place.state) : '')

const norm = s => slugify(s).replaceAll('-', ' ')

export function toPlace(p, source = 'local') {
  const place = {
    label: p.label || (p.state && !p.name.includes(p.state) ? `${p.name}, ${p.state}` : p.name),
    name: p.name, state: p.state || '',
    lat: p.lat ?? null, lng: p.lng ?? null,
    type: p.type || 'place', source,
  }
  place.key = p.key || placeKey(place)
  return place
}

export const freeTextPlace = text => {
  const label = String(text || '').trim().replace(/\s+/g, ' ')
  if (!label) return null
  return toPlace({name: label.split(',')[0].trim(), label, state: '', lat: null, lng: null, type: 'address'}, 'free-text')
}

/** Catalog places (server keys) in the shared place shape. */
export const catalogToPlace = p => toPlace({
  key: p.key, name: p.name, label: p.name,
  state: p.state || '', lat: p.coordinates?.lat ?? null, lng: p.coordinates?.lng ?? null,
  type: 'area',
}, 'catalog')

/** If a searched place is really a bookable catalog area, adopt its key. */
export function matchCatalog(place, catalog = []) {
  if (!place || !catalog.length || place.placeId) return place
  if(place.source==='free-text')return place
  const exact=catalog.find(p=>p.key===place.key||p.name.trim().toLowerCase()===place.label.trim().toLowerCase())
  return exact?catalogToPlace(exact):place
}

function score(query, p) {
  const q = norm(query), name = norm(p.name), label = norm(p.label || p.name)
  if (name === q) return 0
  if (name.startsWith(q)) return 1
  if ((p.aliases || []).some(a => norm(a).startsWith(q))) return 2
  if (name.split(' ').some(w => w.startsWith(q))) return 3
  if (label.includes(q)) return 4
  if (norm(p.state).startsWith(q)) return 5
  return -1
}

/** Instant local + catalog suggestions (no network). */
export function searchLocalPlaces(query, catalog = [], limit = 6) {
  const q = String(query || '').trim()
  if (q.length < 2) return catalog.slice(0, limit).map(catalogToPlace)
  const catalogHits = catalog
    .map(p => ({p: catalogToPlace(p), s: score(q, {...p, label: p.name})}))
    .filter(x => x.s >= 0)
  const seen = new Set(catalogHits.map(x => norm(x.p.name)))
  const localHits = INDIA_PLACES
    .map(p => ({p: toPlace(p), s: score(q, p)}))
    .filter(x => x.s >= 0 && !seen.has(norm(x.p.name)))
  const typeRank = {city: 0, area: 1, place: 2, airport: 3, station: 4, address: 5}
  return [...catalogHits, ...localHits]
    .sort((a, b) => a.s - b.s ||
      (typeRank[a.p.type] ?? 9) - (typeRank[b.p.type] ?? 9) ||
      a.p.label.localeCompare(b.p.label))
    .slice(0, limit).map(x => x.p)
}

/* ---------------- Nominatim (OpenStreetMap) ---------------- */
const cache = new Map()
const CACHE_MAX = 60
let lastRequestAt = 0
let queue = Promise.resolve()

function cached(key, load) {
  if (cache.has(key)) return Promise.resolve(cache.get(key))
  return load().then(value => {
    cache.set(key, value)
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
    return value
  })
}

/* Space Nominatim calls >=1.1s apart (their usage policy: max 1 req/s). */
function throttled(fn) {
  const run = queue.then(async () => {
    const wait = Math.max(0, lastRequestAt + 1100 - Date.now())
    if (wait) await new Promise(r => setTimeout(r, wait))
    lastRequestAt = Date.now()
    return fn()
  })
  queue = run.catch(() => {})
  return run
}

const NOMINATIM = 'https://nominatim.openstreetmap.org'

function nominatimPlace(item) {
  const a = item.address || {}
  const name = item.name || a.suburb || a.neighbourhood || a.city || a.town ||
    a.village || a.county || String(item.display_name || '').split(',')[0]
  const state = a.state || ''
  const type = item.class === 'aeroway' ? 'airport'
    : item.class === 'railway' ? 'station'
    : ['city', 'town', 'village', 'municipality'].includes(item.type) ? 'city'
    : ['suburb', 'neighbourhood', 'quarter'].includes(item.type) ? 'area'
    : item.class === 'building' || item.class === 'highway' ? 'address' : 'place'
  // Trim the long display_name to "Name, City, State" for the input.
  const city = a.city || a.town || a.village || a.county || ''
  const parts = [name, city !== name ? city : '', state].filter(Boolean)
  return toPlace({
    name, label: parts.join(', ') || item.display_name, state,
    lat: Number(item.lat), lng: Number(item.lon), type,
  }, 'nominatim')
}

export function searchNominatim(query, signal) {
  const q = String(query || '').trim()
  if (q.length < 3) return Promise.resolve([])
  return cached('search:' + norm(q), () => throttled(async () => {
    const url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=6` +
      `&countrycodes=in&dedupe=1&q=${encodeURIComponent(q)}`
    const res = await fetch(url, {signal, headers: {Accept: 'application/json'}})
    if (!res.ok) throw new Error('nominatim-' + res.status)
    const items = await res.json()
    return items.filter(i => i.address?.country_code === 'in')
      .map(nominatimPlace)
  }))
}

export function reverseGeocode(lat, lng, signal) {
  if(googlePlacesEnabled)return googlePin(lat,lng)
  return cached(`reverse:${lat.toFixed(4)},${lng.toFixed(4)}`, () => throttled(async () => {
    const url = `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&zoom=16` +
      `&lat=${lat}&lon=${lng}`
    const res = await fetch(url, {signal, headers: {Accept: 'application/json'}})
    if (!res.ok) throw new Error('nominatim-' + res.status)
    const item = await res.json()
    if (item?.address?.country_code !== 'in' || !item?.display_name) throw new Error('nominatim-empty')
    return {...nominatimPlace(item), lat, lng, source: 'geolocation'}
  }))
}

/* ---------------- Optional Google Places plug-in ----------------
 * Activates only when VITE_GOOGLE_PLACES_KEY is set at build time.
 * Uses the Places Autocomplete + Details services restricted to India.
 * Failures leave local suggestions available. */
const GOOGLE_KEY = import.meta.env?.VITE_GOOGLE_PLACES_KEY
export const googlePlacesEnabled = Boolean(GOOGLE_KEY)
let googleSdk

export function loadGoogle() {
  googleSdk ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://maps.googleapis.com/maps/api/js?libraries=places&key=' +
      encodeURIComponent(GOOGLE_KEY)
    script.async = true
    script.onload = () => window.google?.maps?.places ? resolve(window.google) : reject(new Error('google-places'))
    script.onerror = () => { googleSdk = null; reject(new Error('google-places')) }
    document.head.append(script)
  })
  return googleSdk
}

export async function searchGooglePlaces(query, session = {}) {
  const {maps} = await loadGoogle()
  const {AutocompleteSuggestion, AutocompleteSessionToken} = maps.places
  session.token ??= new AutocompleteSessionToken()
  const {suggestions} = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input: query.trim(), includedRegionCodes: ['in'], sessionToken: session.token
  })
  return suggestions.flatMap(({placePrediction:p}) => p ? [{
    key:p.placeId, label:p.text.toString(), name:p.mainText?.toString() || p.text.toString(),
    prediction:p, source:'google'
  }] : [])
}

function verified(id,label,location,components) {
  if (!id || !label || !location || !components?.some(c=>c.types.includes('country') && c.shortText==='IN'))
    throw Error('Choose an Indian address')
  return {...toPlace({key:'google-'+id.slice(0,100),name:label.split(',')[0],label,lat:location.lat(),lng:location.lng(),
    type:'address',state:components.find(c=>c.types.includes('administrative_area_level_1'))?.longText},'google'),placeId:id}
}

export async function resolvePrediction(prediction) {
  const place=prediction.toPlace()
  await place.fetchFields({fields:['formattedAddress','location','addressComponents']})
  return verified(place.id,place.formattedAddress,place.location,place.addressComponents)
}

export async function googlePin(lat,lng) {
  const {maps}=await loadGoogle()
  const {results}=await new maps.Geocoder().geocode({location:{lat,lng}})
  const result=results[0]
  return verified(result.place_id,result.formatted_address,{lat:()=>lat,lng:()=>lng},
    result.address_components.map(c=>({types:c.types,shortText:c.short_name,longText:c.long_name})))
}

export async function searchRemotePlaces(query, signal, session) {
  if(signal?.aborted || query.trim().length<3)return []
  return googlePlacesEnabled ? searchGooglePlaces(query,session) : []
}

export const samePlace = (a, b) => a?.placeId && b?.placeId ? a.placeId===b.placeId : Boolean(a && b) &&
  (a.key && a.key === b.key ||
   norm(a.label) === norm(b.label) || norm(a.name) === norm(b.name) ||
   (a.lat != null && b.lat != null &&
    Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lng - b.lng) < 0.001))

/** Flatten a place into offers/catalog query params (fromLabel, fromLat…). */
export function placeParams(prefix, place) {
  if (!place) return {}
  const params = {[prefix + 'Label']: place.label}
  if (place.placeId) params[prefix + "PlaceId"] = place.placeId
  if (place.state) params[prefix + 'State'] = place.state
  if (place.lat != null) params[prefix + 'Lat'] = place.lat
  if (place.lng != null) params[prefix + 'Lng'] = place.lng
  return params
}
