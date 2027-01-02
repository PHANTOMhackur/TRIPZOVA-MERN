// TRIPZOVA preview DEMO API (Tranche 13, extended Tranche 14; routed via
// client/api/v2.js + vercel.json rewrite since Tranche 15 — see v2.js).
// Self-contained Vercel serverless function so the preview deployment is
// functional without a staging host or any production data. Synthetic demo
// data only, demo payments only, state in an HttpOnly cookie (resets are
// acceptable). Hard-disabled in production deployments: if this code is
// ever deployed to production it refuses every request, so the live site
// can never serve demo accounts or demo bookings.
//
// Tranche 16: arbitrary India pickup/drop locations. Catalog/offers/quote/
// hold/booking accept any Indian city/area as a place key, a free-text
// label, or {label,lat,lng,state} (flat fromLabel/fromLat/fromLng/... and
// pickup*/drop* aliases too). Fares are synthetic demo estimates:
// haversine x 1.25 road factor when both ends have coordinates (bundled
// dataset or caller-supplied), otherwise a deterministic hash-based
// fallback distance for free text. GET /locations/suggest?q= searches the
// bundled India dataset below (prefix before substring). Production
// plug-in point: replace suggestPlaces()/resolveLocation() lookup with a
// geocoder (Nominatim self-hosted, or Google Places Autocomplete +
// Place Details for lat/lng) and price() distance with a routing API
// (OSRM/Google Directions); keep the response shapes and demo labelling.
// Tranche 14: demo admin/partner/driver roles. Accounts (password
// TripzovaDemo@2026), all @tripzova.test: customer, customer2-3, partner,
// partner2-6, newpartner (waiting for approval), driver, driver2-6, admin and
// admin2, plus the older demo-<role>@example.invalid names. The demo admin is
// auto-elevated for staff scopes on login (preview only; there is no real
// authenticator to enrol), and the staff verification form accepts the
// demo code 123456. Seed rows for the admin/partner/driver surfaces are
// generated in code on each request; only mutations are stored in the
// state cookie as a small overlay, so the cookie stays well under browser
// size limits.
import {createHash, randomUUID} from 'node:crypto';
import {brotliCompressSync, brotliDecompressSync} from 'node:zlib';

const PLACES = {
  'surat-depot': 'Surat City Centre', 'surat-station': 'Surat Railway Station',
  'surat-airport': 'Surat Airport', adajan: 'Adajan', vesu: 'Vesu', athwa: 'Athwa',
  surat: 'Surat', mumbai: 'Mumbai', ahmedabad: 'Ahmedabad', vadodara: 'Vadodara', saputara: 'Saputara',
};
const LEGS = {
  'surat-depot|surat-station': [6000, 1200], 'surat-depot|surat-airport': [14000, 2100],
  'surat-depot|adajan': [7000, 1500], 'surat-depot|vesu': [9000, 1800],
  'surat-depot|athwa': [5000, 1100], 'surat-station|surat-airport': [16000, 2400],
  'surat-station|adajan': [8000, 1700], 'surat-station|vesu': [11000, 2000],
  'surat-station|athwa': [4500, 1000], 'surat-airport|adajan': [18000, 2700],
  'surat-airport|vesu': [13000, 2100], 'surat-airport|athwa': [15000, 2300],
  'adajan|vesu': [12000, 2200], 'adajan|athwa': [6000, 1300], 'vesu|athwa': [7000, 1400],
};

// Bundled India places for the demo: [key, name, state, lat, lng, type,
// aliases?]. Coordinates are approximate city/airport/station centres —
// good enough for demo fare estimates, never for navigation. Original
// Surat keys stay first so existing journeys/defaults keep working.
const INDIA_PLACES = [
  ['surat-depot','Surat City Centre','Gujarat',21.1702,72.8311,'depot'],
  ['surat-station','Surat Railway Station','Gujarat',21.2049,72.8400,'station'],
  ['surat-airport','Surat Airport','Gujarat',21.1141,72.7418,'airport'],
  ['adajan','Adajan, Surat','Gujarat',21.1959,72.7933,'area'],
  ['vesu','Vesu, Surat','Gujarat',21.1417,72.7733,'area'],
  ['athwa','Athwa, Surat','Gujarat',21.1817,72.8050,'area'],
  ['surat','Surat','Gujarat',21.1702,72.8311,'city'],
  ['mumbai','Mumbai','Maharashtra',19.0760,72.8777,'city'],
  ['mumbai-airport','Mumbai Airport (BOM)','Maharashtra',19.0896,72.8656,'airport','bom,csmia'],
  ['mumbai-central','Mumbai Central Station','Maharashtra',18.9696,72.8194,'station'],
  ['bandra','Bandra, Mumbai','Maharashtra',19.0596,72.8295,'area'],
  ['andheri','Andheri, Mumbai','Maharashtra',19.1136,72.8697,'area'],
  ['thane','Thane','Maharashtra',19.2183,72.9781,'city'],
  ['navi-mumbai','Navi Mumbai','Maharashtra',19.0330,73.0297,'city'],
  ['pune','Pune','Maharashtra',18.5204,73.8567,'city'],
  ['pune-airport','Pune Airport (PNQ)','Maharashtra',18.5822,73.9197,'airport','pnq'],
  ['nashik','Nashik','Maharashtra',19.9975,73.7898,'city'],
  ['nagpur','Nagpur','Maharashtra',21.1458,79.0882,'city'],
  ['aurangabad','Chhatrapati Sambhajinagar (Aurangabad)','Maharashtra',19.8762,75.3433,'city','aurangabad'],
  ['lonavala','Lonavala','Maharashtra',18.7547,73.4062,'town'],
  ['mahabaleshwar','Mahabaleshwar','Maharashtra',17.9235,73.6586,'town'],
  ['ahmedabad','Ahmedabad','Gujarat',23.0225,72.5714,'city'],
  ['ahmedabad-airport','Ahmedabad Airport (AMD)','Gujarat',23.0733,72.6347,'airport','amd'],
  ['vadodara','Vadodara','Gujarat',22.3072,73.1812,'city','baroda'],
  ['rajkot','Rajkot','Gujarat',22.3039,70.8022,'city'],
  ['gandhinagar','Gandhinagar','Gujarat',23.2156,72.6369,'city'],
  ['bhavnagar','Bhavnagar','Gujarat',21.7645,72.1519,'city'],
  ['jamnagar','Jamnagar','Gujarat',22.4707,70.0577,'city'],
  ['saputara','Saputara','Gujarat',20.5786,73.7469,'town'],
  ['dwarka','Dwarka','Gujarat',22.2442,68.9685,'town'],
  ['somnath','Somnath','Gujarat',20.8880,70.4013,'town'],
  ['statue-of-unity','Statue of Unity, Kevadia','Gujarat',21.8380,73.7191,'landmark','kevadia,ektanagar'],
  ['delhi','Delhi','Delhi',28.6139,77.2090,'city','new delhi'],
  ['delhi-airport','Delhi Airport (DEL)','Delhi',28.5562,77.1000,'airport','del,igi'],
  ['new-delhi-station','New Delhi Railway Station','Delhi',28.6431,77.2197,'station','ndls'],
  ['gurugram','Gurugram','Haryana',28.4595,77.0266,'city','gurgaon'],
  ['noida','Noida','Uttar Pradesh',28.5355,77.3910,'city'],
  ['ghaziabad','Ghaziabad','Uttar Pradesh',28.6692,77.4538,'city'],
  ['faridabad','Faridabad','Haryana',28.4089,77.3178,'city'],
  ['jaipur','Jaipur','Rajasthan',26.9124,75.7873,'city'],
  ['jaipur-airport','Jaipur Airport (JAI)','Rajasthan',26.8242,75.8122,'airport','jai'],
  ['udaipur','Udaipur','Rajasthan',24.5854,73.7125,'city'],
  ['jodhpur','Jodhpur','Rajasthan',26.2389,73.0243,'city'],
  ['jaisalmer','Jaisalmer','Rajasthan',26.9154,70.9083,'town'],
  ['ajmer','Ajmer','Rajasthan',26.4499,74.6399,'city'],
  ['lucknow','Lucknow','Uttar Pradesh',26.8467,80.9462,'city'],
  ['kanpur','Kanpur','Uttar Pradesh',26.4499,80.3319,'city'],
  ['agra','Agra','Uttar Pradesh',27.1767,78.0081,'city'],
  ['varanasi','Varanasi','Uttar Pradesh',25.3176,82.9739,'city','banaras,kashi'],
  ['prayagraj','Prayagraj','Uttar Pradesh',25.4358,81.8463,'city','allahabad'],
  ['meerut','Meerut','Uttar Pradesh',28.9845,77.7064,'city'],
  ['ayodhya','Ayodhya','Uttar Pradesh',26.7922,82.1998,'town'],
  ['mathura','Mathura','Uttar Pradesh',27.4924,77.6737,'city'],
  ['indore','Indore','Madhya Pradesh',22.7196,75.8577,'city'],
  ['indore-airport','Indore Airport (IDR)','Madhya Pradesh',22.7218,75.8011,'airport','idr'],
  ['bhopal','Bhopal','Madhya Pradesh',23.2599,77.4126,'city'],
  ['ujjain','Ujjain','Madhya Pradesh',23.1765,75.7885,'city'],
  ['jabalpur','Jabalpur','Madhya Pradesh',23.1815,79.9864,'city'],
  ['gwalior','Gwalior','Madhya Pradesh',26.2183,78.1828,'city'],
  ['kolkata','Kolkata','West Bengal',22.5726,88.3639,'city','calcutta'],
  ['kolkata-airport','Kolkata Airport (CCU)','West Bengal',22.6547,88.4467,'airport','ccu'],
  ['howrah-station','Howrah Station','West Bengal',22.5839,88.3426,'station'],
  ['darjeeling','Darjeeling','West Bengal',27.0360,88.2627,'town'],
  ['siliguri','Siliguri','West Bengal',26.7271,88.3953,'city'],
  ['patna','Patna','Bihar',25.5941,85.1376,'city'],
  ['gaya','Gaya','Bihar',24.7914,85.0002,'city'],
  ['ranchi','Ranchi','Jharkhand',23.3441,85.3096,'city'],
  ['jamshedpur','Jamshedpur','Jharkhand',22.8046,86.2029,'city'],
  ['bhubaneswar','Bhubaneswar','Odisha',20.2961,85.8245,'city'],
  ['puri','Puri','Odisha',19.8135,85.8312,'town'],
  ['cuttack','Cuttack','Odisha',20.4625,85.8830,'city'],
  ['guwahati','Guwahati','Assam',26.1445,91.7362,'city'],
  ['shillong','Shillong','Meghalaya',25.5788,91.8933,'town'],
  ['imphal','Imphal','Manipur',24.8170,93.9368,'city'],
  ['agartala','Agartala','Tripura',23.8315,91.2868,'city'],
  ['aizawl','Aizawl','Mizoram',23.7271,92.7176,'city'],
  ['kohima','Kohima','Nagaland',25.6751,94.1086,'town'],
  ['itanagar','Itanagar','Arunachal Pradesh',27.0844,93.6053,'town'],
  ['gangtok','Gangtok','Sikkim',27.3389,88.6065,'town'],
  ['chandigarh','Chandigarh','Chandigarh',30.7333,76.7794,'city'],
  ['ludhiana','Ludhiana','Punjab',30.9010,75.8573,'city'],
  ['amritsar','Amritsar','Punjab',31.6340,74.8723,'city'],
  ['jalandhar','Jalandhar','Punjab',31.3260,75.5762,'city'],
  ['shimla','Shimla','Himachal Pradesh',31.1048,77.1734,'town'],
  ['manali','Manali','Himachal Pradesh',32.2396,77.1887,'town'],
  ['dharamshala','Dharamshala','Himachal Pradesh',32.2190,76.3234,'town'],
  ['dehradun','Dehradun','Uttarakhand',30.3165,78.0322,'city'],
  ['haridwar','Haridwar','Uttarakhand',29.9457,78.1642,'town'],
  ['rishikesh','Rishikesh','Uttarakhand',30.0869,78.2676,'town'],
  ['nainital','Nainital','Uttarakhand',29.3919,79.4542,'town'],
  ['srinagar','Srinagar','Jammu and Kashmir',34.0837,74.7973,'city'],
  ['jammu','Jammu','Jammu and Kashmir',32.7266,74.8570,'city'],
  ['leh','Leh','Ladakh',34.1526,77.5771,'town'],
  ['raipur','Raipur','Chhattisgarh',21.2514,81.6296,'city'],
  ['bengaluru','Bengaluru','Karnataka',12.9716,77.5946,'city','bangalore'],
  ['bengaluru-airport','Bengaluru Airport (BLR)','Karnataka',13.1986,77.7066,'airport','blr'],
  ['mysuru','Mysuru','Karnataka',12.2958,76.6394,'city','mysore'],
  ['mangaluru','Mangaluru','Karnataka',12.9141,74.8560,'city','mangalore'],
  ['hubballi','Hubballi','Karnataka',15.3647,75.1240,'city','hubli'],
  ['coorg','Coorg (Madikeri)','Karnataka',12.4244,75.7382,'town','madikeri'],
  ['chennai','Chennai','Tamil Nadu',13.0827,80.2707,'city','madras'],
  ['chennai-airport','Chennai Airport (MAA)','Tamil Nadu',13.0600,80.1700,'airport','maa'],
  ['coimbatore','Coimbatore','Tamil Nadu',11.0168,76.9558,'city'],
  ['madurai','Madurai','Tamil Nadu',9.9252,78.1198,'city'],
  ['tiruchirappalli','Tiruchirappalli','Tamil Nadu',10.7905,78.7047,'city','trichy'],
  ['salem','Salem','Tamil Nadu',11.6643,78.1460,'city'],
  ['ooty','Ooty','Tamil Nadu',11.4102,76.6950,'town','udhagamandalam'],
  ['pondicherry','Puducherry','Puducherry',11.9416,79.8083,'city','pondicherry'],
  ['kochi','Kochi','Kerala',9.9312,76.2673,'city','cochin'],
  ['kochi-airport','Kochi Airport (COK)','Kerala',10.1520,76.4019,'airport','cok,cochin airport'],
  ['thiruvananthapuram','Thiruvananthapuram','Kerala',8.5241,76.9366,'city','trivandrum'],
  ['kozhikode','Kozhikode','Kerala',11.2588,75.7804,'city','calicut'],
  ['thrissur','Thrissur','Kerala',10.5276,76.2144,'city'],
  ['munnar','Munnar','Kerala',10.0889,77.0595,'town'],
  ['alleppey','Alappuzha (Alleppey)','Kerala',9.4981,76.3388,'town','alleppey'],
  ['hyderabad','Hyderabad','Telangana',17.3850,78.4867,'city'],
  ['hyderabad-airport','Hyderabad Airport (HYD)','Telangana',17.2403,78.4294,'airport','hyd'],
  ['secunderabad-station','Secunderabad Station','Telangana',17.4337,78.5016,'station'],
  ['warangal','Warangal','Telangana',17.9689,79.5941,'city'],
  ['vijayawada','Vijayawada','Andhra Pradesh',16.5062,80.6480,'city'],
  ['visakhapatnam','Visakhapatnam','Andhra Pradesh',17.6868,83.2185,'city','vizag'],
  ['tirupati','Tirupati','Andhra Pradesh',13.6288,79.4192,'city'],
  ['goa','Goa (Panaji)','Goa',15.4909,73.8278,'city','panaji,panjim'],
  ['goa-airport','Goa Airport (GOI)','Goa',15.3808,73.8314,'airport','goi,dabolim'],
  ['port-blair','Port Blair','Andaman and Nicobar',11.6234,92.7265,'town'],
].map(([key,name,state,lat,lng,type,aliases]) => ({key,name,label:name,state,lat,lng,type,
  aliases: aliases ? aliases.split(',') : [], coordinates:{lat,lng}}));
const placeByKey = new Map(INDIA_PLACES.map(p => [p.key, p]));
const normText = x => String(x ?? '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const slugify = x => normText(x).replaceAll(' ','-').slice(0,80) || 'location';
const placeByText = new Map();
for (const p of INDIA_PLACES) {
  for (const t of [p.key, p.name, p.name.split(',')[0], ...p.aliases]) {
    const n = normText(t); if (n && !placeByText.has(n)) placeByText.set(n, p);
  }
}
// India bounding box (generous, incl. islands) for caller coordinates.
const inIndia = (lat,lng) => Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;
// Resolve one journey end from any accepted shape: place key, free-text
// label, {key|label|name,lat,lng,state,city}, or flat side fields
// (fromLabel/fromLat/... plus pickup*/drop* aliases) on the journey.
// Unknown free text is kept verbatim (source 'free_text', no coords) so
// any Indian town/area/address still books in the demo.
function resolveLocation(journey, side) {
  const j = journey || {};
  const alias = side === 'from' ? 'pickup' : 'drop';
  let raw = j[side] ?? j[side + 'Location'] ?? j[alias] ?? j[alias + 'Location'];
  const flat = {};
  for (const [field, names] of Object.entries({
    label: [side+'Label', alias+'Label', side+'Name', alias+'Name'],
    lat: [side+'Lat', alias+'Lat'], lng: [side+'Lng', alias+'Lng', side+'Lon', alias+'Lon'],
    state: [side+'State', alias+'State'], city: [side+'City', alias+'City']})) {
    for (const n of names) if (j[n] !== undefined && j[n] !== '') { flat[field] = j[n]; break; }
  }
  if (raw && typeof raw === 'object') raw = {...raw, ...Object.fromEntries(
    Object.entries(flat).filter(([,v]) => v !== undefined))};
  else if (Object.keys(flat).length) raw = {label: typeof raw === 'string' ? raw : undefined, ...flat};
  if (raw && typeof raw === 'object') {
    const lat = Number(raw.lat ?? raw.latitude ?? raw.coordinates?.lat);
    const lng = Number(raw.lng ?? raw.lon ?? raw.longitude ?? raw.coordinates?.lng ?? raw.coordinates?.lon);
    const known = placeByKey.get(String(raw.key || '')) ||
      placeByText.get(normText(raw.label || raw.name || raw.key || ''));
    const label = String(raw.label || raw.name || known?.name || raw.key || '').trim().slice(0,200);
    if (inIndia(lat, lng)) return {key: slugify(raw.key || label), label, name: label,
      state: String(raw.state || known?.state || '').slice(0,60) || null,
      city: String(raw.city || '').slice(0,80) || null,
      lat, lng, coordinates:{lat,lng}, type: raw.type || known?.type || 'place',
      source: known && Math.abs(known.lat-lat) < 0.001 ? 'catalog' : 'coordinates'};
    if (known) return {...known, label: label || known.name, name: label || known.name, source:'catalog'};
    return {key: slugify(label), label, name: label, state: raw.state || null,
      city: raw.city || null, lat: null, lng: null, coordinates: null,
      type: raw.type || 'place', source: 'free_text'};
  }
  const text = String(raw ?? '').trim().slice(0,200);
  const known = placeByKey.get(text) || placeByText.get(normText(text));
  if (known) return {...known, source:'catalog'};
  return {key: slugify(text), label: text, name: text, state: null, city: null,
    lat: null, lng: null, coordinates: null, type: 'place', source: 'free_text'};
}
// Normalise a journey in place: from/to become stable slugs (back-compat
// with key-based UI), full locations ride alongside for labels/fares.
function normalizeJourney(journey) {
  const j = {...(journey || {})};
  const from = resolveLocation(j, 'from'), to = resolveLocation(j, 'to');
  j.from = from.key; j.to = to.key;
  j.fromLocation = from; j.toLocation = to;
  j.fromLabel = from.label; j.toLabel = to.label;
  j.pickupLabel = from.label; j.dropLabel = to.label;
  if (from.lat != null) { j.fromLat = from.lat; j.fromLng = from.lng; }
  if (to.lat != null) { j.toLat = to.lat; j.toLng = to.lng; }
  if (from.state) j.fromState = from.state;
  if (to.state) j.toState = to.state;
  const stops = Array.isArray(j.stops) ? j.stops
    : typeof j.stops === 'string' && j.stops ? j.stops.split(',') : [];
  j.stopLocations = stops.slice(0,8).map(s => resolveLocation({from: s}, 'from'));
  if (stops.length) j.stops = j.stopLocations.map(s => s.key);
  return j;
}
function haversineMeters(a, b) {
  const rad = d => d * Math.PI / 180, R = 6371000;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng/2)**2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Demo leg distance: seeded Surat legs keep their exact old values;
// coordinate pairs use haversine x 1.25 road factor (capped 3,500 km);
// free-text pairs get a deterministic 8-60 km hash distance so the same
// journey always quotes the same demo fare.
function legBetween(a, b) {
  const hit = LEGS[a.key + '|' + b.key] || LEGS[b.key + '|' + a.key];
  if (hit) return {meters: hit[0], seconds: hit[1], basis: 'seeded_route'};
  if (a.lat != null && b.lat != null) {
    const meters = Math.min(3500000, Math.max(1000, Math.round(haversineMeters(a, b) * 1.25)));
    const kmh = meters < 30000 ? 28 : meters < 150000 ? 40 : 50;
    return {meters, seconds: Math.round(meters / 1000 / kmh * 3600), basis: 'haversine_estimate'};
  }
  const seed = [normText(a.label), normText(b.label)].sort().join('|');
  const hash = parseInt(createHash('sha256').update(seed).digest('hex').slice(0,8), 16);
  const meters = 8000 + (hash % 52001);
  return {meters, seconds: Math.round(meters / 1000 / 30 * 3600), basis: 'free_text_estimate'};
}
function suggestPlaces(q, limit = 10) {
  const n = normText(q), cap = Math.min(25, Math.max(1, Number(limit) || 10));
  const pub = p => ({key:p.key, label:p.name, name:p.name, state:p.state,
    lat:p.lat, lng:p.lng, coordinates:p.coordinates, type:p.type});
  if (!n) return INDIA_PLACES.filter(p => p.type === 'city').slice(0, cap).map(pub);
  const scored = [];
  for (const p of INDIA_PLACES) {
    const texts = [p.name, p.name.split(',')[0], p.key, p.state, ...p.aliases].map(normText);
    let score = -1;
    for (const t of texts) {
      if (t === n) score = Math.max(score, 4);
      else if (t.startsWith(n)) score = Math.max(score, 3);
      else if (t.split(' ').some(w => w.startsWith(n))) score = Math.max(score, 2);
      else if (t.includes(n)) score = Math.max(score, 1);
    }
    if (score >= 0) scored.push({p, score});
  }
  return scored.sort((x,y) => y.score - x.score || x.p.name.localeCompare(y.p.name))
    .slice(0, cap).map(({p}) => pub(p));
}

// Sample fleet for the preview: [name, category, model key, seats, bags,
// Rs per km, rental base Rs, fuel, extra features, partner number]. Names are
// real models, but the listings and prices are samples. Ids run on from
// ...1221, and photos are /cars/<model key>.jpg (credits in
// public/cars/credits.html).
const vehicleRow = i => '65f0000000000000000' + (i < 2 ? '0122' + (i + 1) : '013' + String(i).padStart(2, '0'));
const CARS = [
  ['Maruti Suzuki Dzire', 'sedan', 'maruti-dzire', 4, 2, 18, 1500, 'cng', ['Phone charger'], 0],
  ['Mahindra XUV700', 'suv', 'mahindra-xuv700', 6, 3, 24, 2200, 'diesel', ['Sunroof', 'Rear AC vents'], 0],
  ['Hyundai Aura', 'sedan', 'hyundai-aura', 4, 2, 17, 1450, 'cng', ['Phone charger'], 1],
  ['Honda City', 'sedan', 'honda-city', 4, 3, 21, 1800, 'petrol', ['Rear AC vents', 'Extra legroom'], 1],
  ['Hyundai Verna', 'sedan', 'hyundai-verna', 4, 3, 22, 1900, 'petrol', ['Rear AC vents', 'Sunroof'], 2],
  ['Maruti Suzuki Wagon R', 'hatchback', 'maruti-wagon-r', 4, 1, 13, 1100, 'cng', ['Phone charger'], 3],
  ['Maruti Suzuki Swift', 'hatchback', 'maruti-swift', 4, 1, 14, 1200, 'petrol', ['Phone charger'], 3],
  ['Hyundai Creta', 'compact-suv', 'hyundai-creta', 4, 3, 22, 1950, 'petrol', ['Rear AC vents', 'Sunroof'], 1],
  ['Toyota Fortuner', 'suv', 'toyota-fortuner', 6, 4, 38, 4200, 'diesel', ['Leather seats', 'Rear AC vents'], 2],
  ['Maruti Suzuki Ertiga', 'muv', 'maruti-ertiga', 6, 3, 19, 1700, 'cng', ['Rear AC vents', 'Phone charger'], 0],
  ['Kia Carens', 'muv', 'kia-carens', 6, 3, 21, 1850, 'diesel', ['Rear AC vents', 'Phone charger'], 3],
  ['Toyota Innova Crysta', 'muv', 'toyota-innova-crysta', 7, 4, 25, 2400, 'diesel', ['Captain seats', 'Rear AC vents'], 0],
  ['Toyota Innova Hycross', 'muv', 'toyota-innova-hycross', 7, 4, 27, 2600, 'hybrid', ['Captain seats', 'Sunroof'], 2],
  ['Mercedes-Benz E-Class', 'luxury', 'mercedes-e-class', 4, 3, 75, 9000, 'diesel', ['Leather seats', 'Extra legroom'], 2],
  ['Force Traveller 12 seater', 'tempo-traveller', 'force-traveller', 12, 10, 30, 3800, 'diesel', ['Pushback seats', 'Music system'], 4],
];
// A second listing of a model above: [row it copies, Rs per km, rental base Rs, partner number].
const COPIES = [[0, 17, 1450, 4], [9, 18, 1650, 4], [1, 23, 2100, 4], [11, 24, 2300, 5], [6, 15, 1250, 5],
  [7, 21, 1900, 5], [14, 29, 3700, 5], [2, 16, 1400, 3], [9, 20, 1750, 1]];
const VEHICLES = [...CARS, ...COPIES.map(([from, perKm, rental, owner]) =>
  [...CARS[from].slice(0, 5), perKm, rental, ...CARS[from].slice(7, 9), owner])]
  .map(([vehicleName, categoryKey, modelKey, seatCapacity, luggageCapacity, perKm, rental, fuelType, extras, owner], i) => ({
    _id: vehicleRow(i), vehicleName, categoryKey, modelKey, seatCapacity, luggageCapacity, fuelType, owner,
    features: ['AC', ...extras], photos: ['/cars/' + modelKey + '.jpg'],
    perKmPaise: perKm * 100, rentalBasePaise: rental * 100}));
const oid = seed => createHash('sha256').update(String(seed)).digest('hex').slice(0, 24);
const iso = ms => new Date(Date.now() + ms).toISOString();
const DAY = 86400000, HOUR = 3600000;
const PARTNER_ID = '65f000000000000000001202';
const DRIVER_ID = '65f000000000000000001203';
const ADMIN_ID = '65f000000000000000001204';
const CUSTOMER_ID = '65f000000000000000001201';
const BRANCH_ID = '65f000000000000000001210';
const BOOKING_ID = '65f000000000000000001283';
const STAFF_SCOPES = ['access', 'operations', 'content', 'finance', 'support', 'safety', 'settings'];
// Sample operators, all in Surat like the pilot. trips and gross describe one
// settled week of cash trips; drivers[0] can sign in as driver, driver2, ...
const PARTNERS = [
  {id: PARTNER_ID, branch: BRANCH_ID, name: 'Tapti Breeze Travels', owner: ['Rohan', 'Desai'], area: 'Ring Road', trips: 3, gross: 90000, settlement: 'due',
   drivers: ['Imran Shaikh', 'Suresh Patel', 'Mahesh Rathod', 'Farhan Pathan', 'Vikram Solanki']},
  {name: 'Diamond City Cabs', owner: ['Kavita', 'Patel'], area: 'Varachha', trips: 5, gross: 240000, settlement: 'paid',
   drivers: ['Jignesh Vasava', 'Salim Mansuri', 'Dinesh Chauhan']},
  {name: 'Sahyadri Premium Rides', owner: ['Arjun', 'Kulkarni'], area: 'Vesu', trips: 4, gross: 680000, settlement: 'disputed',
   drivers: ['Prakash More', 'Nilesh Gamit', 'Anil Yadav']},
  {name: 'Athwa Family Cabs', owner: ['Farida', 'Contractor'], area: 'Athwa', trips: 6, gross: 150000, settlement: 'due',
   drivers: ['Ramesh Tandel', 'Yusuf Malek', 'Kiran Parmar']},
  {name: 'Narmada Group Tours', owner: ['Devang', 'Trivedi'], area: 'Adajan', trips: 2, gross: 310000, settlement: 'partly',
   drivers: ['Bharat Ahir', 'Santosh Patil', 'Iqbal Memon']},
  {name: 'Dumas Coast Travels', owner: ['Meera', 'Nair'], area: 'Dumas Road', trips: 4, gross: 275000, settlement: 'paid',
   drivers: ['Ganesh Koli', 'Rajesh Mistry', 'Asif Qureshi']},
].map((p, i) => ({...p, index: i, id: p.id || oid('partner-' + i), branch: p.branch || oid('branch-' + i),
  code: 'SURAT-' + String(i + 1).padStart(2, '0'), phone: '9190000012' + (i ? 10 + i : '02')}));
const DRIVERS = PARTNERS.flatMap(p => p.drivers.map((name, i) => ({name, partner: p.id, branch: p.branch,
  _id: p.index || i ? (p.index ? oid('driver-' + p.index + '-' + i) : oid('driver-' + (i - 1))) : DRIVER_ID,
  team: p.index || i ? (p.index ? oid('team-' + p.index + '-' + i) : oid('team-' + (i - 1))) : '65f000000000000000001212',
  phone: '9190000' + (p.index || i ? 13000 + p.index * 100 + i : '01203'), until: 120 + i * 30})));
const NEW_PARTNER_ID = oid('partner-new'), ADMIN2_ID = oid('admin-2');
const CUSTOMERS = [[CUSTOMER_ID, 'Asha', 'Mehta'], [oid('customer-2'), 'Vivek', 'Shah'], [oid('customer-3'), 'Priya', 'Iyer']];
const numbered = (role, i) => role + (i ? i + 1 : '') + '@tripzova.test';
// Sample sign-ins. The older demo-<role>@example.invalid names open the first of each role.
const ACCOUNTS = Object.fromEntries([
  ...CUSTOMERS.map(([id, firstName, lastName], i) => [numbered('customer', i), {id, role: 'customer', firstName, lastName, phone: '91900000' + (1201 + i * 20)}]),
  ...PARTNERS.map((p, i) => [numbered('partner', i), {id: p.id, role: 'partner', partnerStatus: 'approved', firstName: p.owner[0], lastName: p.owner[1], phone: p.phone}]),
  ['newpartner@tripzova.test', {id: NEW_PARTNER_ID, role: 'partner', partnerStatus: 'pending', firstName: 'Hardik', lastName: 'Modi', phone: '919000001290'}],
  ...PARTNERS.map((p, i) => { const d = DRIVERS.find(x => x.partner === p.id); const [firstName, lastName] = d.name.split(' ');
    return [numbered('driver', i), {id: d._id, role: 'driver', firstName, lastName, phone: d.phone}]; }),
  ['admin@tripzova.test', {id: ADMIN_ID, role: 'admin', firstName: 'Neha', lastName: 'Joshi', phone: '919000001204'}],
  ['admin2@tripzova.test', {id: ADMIN2_ID, role: 'admin', firstName: 'Sameer', lastName: 'Rao', phone: '919000001205'}],
]);
const accountOf = email => ACCOUNTS[email] || ACCOUNTS[(/^demo-(customer|partner|driver|admin)@example\.invalid$/.exec(email) || [])[1] + '@tripzova.test'];
const DEMO_PASSWORD = 'TripzovaDemo@2026';
const DEMO_MFA_CODE = '123456';

function price(vehicle, journey) {
  const j = journey.fromLocation && journey.toLocation ? journey : normalizeJourney(journey);
  const points = [j.fromLocation, ...(j.stopLocations || []), j.toLocation];
  const legs = []; let meters = 0, seconds = 0, basis = 'seeded_route';
  for (let i = 1; i < points.length; i++) {
    const part = legBetween(points[i-1], points[i]);
    meters += part.meters; seconds += part.seconds;
    if (part.basis !== 'seeded_route') basis = part.basis;
    legs.push({from: points[i-1].key, to: points[i].key,
      fromLabel: points[i-1].label, toLabel: points[i].label,
      meters: part.meters, distanceMeters: part.meters, seconds: part.seconds});
  }
  let totalPaise;
  if (j.trip === 'rental') totalPaise = vehicle.rentalBasePaise;
  else {
    totalPaise = Math.max(14900, Math.round(meters / 1000) * vehicle.perKmPaise);
    if (j.trip === 'round_trip') totalPaise *= 2;
    totalPaise = Math.min(totalPaise, 15000000); // demo fare cap Rs 1,50,000
  }
  return {meters, seconds, totalPaise, legs, fareBasis: basis, demo: true,
    fareLabel: 'Fare estimate',
    breakdown: [{label: j.trip === 'rental' ? 'rental_base' : 'distance_fare', amountPaise: totalPaise}]};
}
const cancellationTiers = total => [{minSec: 0, feePaise: Math.min(10000, Math.round(total * .1))}, {minSec: 21600, feePaise: 0}];
// One booking. assignment: null (no driver yet), 'offered' or 'accepted'.
function makeBooking({id, number, customer, vehicle, partner, branch, quote, state, assignment = null, driverId = null, done = false}) {
  const due = quote.totalPaise, at = quote.journey.pickupAt, past = iso(-HOUR);
  return {id, _id: id, bookingNumber: number, state, version: 1, pickupAt: at, duePaise: due,
    collectedPaise: done ? due : 0, ...(done ? {reportedCash: due, completedAt: iso(Date.parse(at) - Date.now() + 2 * HOUR)} : {}),
    onlinePaidPaise: 0, advancePaidPaise: 0, paymentStatus: done ? 'paid' : 'unpaid',
    refundObligations: [], bookedVehicle: {vehicleName: vehicle.vehicleName},
    pickup: quote.journey.fromLabel, drop: quote.journey.toLabel,
    pickupLabel: quote.journey.fromLabel, dropLabel: quote.journey.toLabel,
    fromLocation: quote.journey.fromLocation, toLocation: quote.journey.toLocation, demo: true,
    customer, partner, branch, vehicle: vehicle._id, assignmentState: assignment, driverId,
    dispatchDue: iso(HOUR), deadline: iso(HOUR / 2), pin: '1234', quote,
    events: [{sequence: 1, type: state === 'requested' ? 'booking_requested' : 'booking_confirmed', createdAt: past},
      ...(['requested', 'confirmed', 'assigned'].includes(state) ? [] : [{sequence: 2, type: 'booking_' + state, createdAt: past}])]};
}
// [id, customer, car, from, to, days from now, state, assignment, driver of that partner]
const SEED_BOOKINGS = [
  [BOOKING_ID, 0, 0, 'surat-station', 'vesu', 1, 'assigned', 'accepted'],
  [oid('booking-2'), 1, 1, 'adajan', 'surat-airport', 2, 'requested', null],
  [oid('booking-3'), 2, 3, 'surat', 'vadodara', 3, 'confirmed', null],
  [oid('booking-4'), 1, 8, 'vesu', 'saputara', 4, 'assigned', 'offered'],
  [oid('booking-5'), 2, 5, 'athwa', 'surat-station', 0, 'in_progress', 'accepted'],
  [oid('booking-6'), 1, 14, 'surat', 'statue-of-unity', -2, 'completed', 'accepted'],
  [oid('booking-7'), 2, 18, 'surat-airport', 'adajan', -1, 'cancelled', null],
  [oid('booking-8'), 0, 2, 'surat-station', 'surat-airport', -4, 'completed', 'accepted'],
];
function seedBookings() {
  return SEED_BOOKINGS.map(([id, customer, car, from, to, days, state, assignment], i) => {
    const vehicle = VEHICLES[car], p = PARTNERS[vehicle.owner];
    const journey = normalizeJourney({from, to, timing: 'scheduled', trip: 'one_way', riders: 2, bags: 1,
      kind: 'category', key: vehicle.categoryKey, pickupAt: iso(days * DAY - (days ? 0 : HOUR))});
    const q = price(vehicle, journey);
    return makeBooking({id, number: 'TZ-' + String(i + 1).padStart(4, '0'), customer: CUSTOMERS[customer][0],
      vehicle, partner: p.id, branch: p.branch, state, assignment, done: state === 'completed',
      driverId: assignment ? DRIVERS.find(d => d.partner === p.id)._id : null,
      quote: {id: oid('demo-quote-' + i), journey, vehicleId: vehicle._id, totalPaise: q.totalPaise, breakdown: q.breakdown,
        legs: q.legs, meters: q.meters, seconds: q.seconds, cashEnabled: true, confirmation: 'instant',
        expiresAt: iso(900000), cancellation: cancellationTiers(q.totalPaise)}});
  });
}
// Last six calendar months in India time. Counts whole months from the 1st,
// so the 29th-31st cannot skip or repeat one.
export function lastMonths(now = Date.now(), n = 6) {
  const ist = new Date(now + 330 * 60000);
  return Array.from({length: n}, (_, i) =>
    new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - (n - 1 - i), 1)).toISOString().slice(0, 7));
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers?.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      const raw = part.slice(i + 1).trim();
      try { out[part.slice(0, i).trim()] = decodeURIComponent(raw); }
      catch { out[part.slice(0, i).trim()] = raw; }
    }
  }
  return out;
}
function freshOps() {
  return {extra: {}, patch: {}, gone: [], rates: {}, profiles: {}, menu: null, menuDraft: null,
    menuRevision: 1, settings: null, published: null, settingsRevision: 1, settingsStage: 'published',
    settingsLog: [], notifRead: [], privacy: {}};
}
function loadState(req) {
  let state = null;
  try {
    const jar = parseCookies(req);
    if (jar.tz_demo_state) state = unpackState(jar.tz_demo_state + (jar.tz_demo_state1 || ''));
  } catch { /* fresh demo state */ }
  if (!state || typeof state !== 'object') state = {};
  const kept = Array.isArray(state.bookings) ? state.bookings : [];
  for (const k of ['quotes', 'holds', 'shares', 'reviews']) state[k] = state[k] || {};
  state.payments = state.payments || []; state.saved = state.saved || [];
  state.ops = {...freshOps(), ...(state.ops || {})};
  // Backfill bookings stored by older cookies.
  for (const b of kept) {
    b.branch = b.branch || BRANCH_ID; b.partner = b.partner || PARTNER_ID;
    b.customer = b.customer || CUSTOMER_ID; b.vehicle = b.vehicle || VEHICLES[0]._id;
    if (b.assignmentState === undefined) b.assignmentState = 'accepted';
    if (b.driverId === undefined) b.driverId = DRIVER_ID;
    if (b.state === 'confirmed' && b.assignmentState === 'accepted') b.state = 'assigned';
    b.events = b.events || []; b.refundObligations = b.refundObligations || [];
  }
  // Sample bookings live in code; only the ones someone changed are stored.
  const seeds = seedBookings().filter(s => !kept.some(b => b.id === s.id));
  state.bookings = [...kept, ...seeds];
  Object.defineProperty(state, 'pristine', {value: new Map(seeds.map(s => [s.id, JSON.stringify(s)]))});
  return state;
}
function userOf(req) {
  const raw = parseCookies(req).tz_demo_user;
  if (!raw) return null;
  const [email, role] = raw.split('|');
  const known = accountOf(email);
  if (known) return {...known, email};
  const r = role === 'partner' ? 'partner' : 'customer';
  return {id: oid(email), role: r, ...(r === 'partner' ? {partnerStatus: 'pending'} : {}),
    firstName: 'Guest', lastName: 'User', email, phone: ''};
}

// ---- synthetic seed rows for admin/partner/driver surfaces ----------------
// Generated per request (dates stay fresh); mutations overlay via cookie.
const seedFleet = () => VEHICLES.map((v, i) => ({
  _id: v._id, vehicleName: v.vehicleName, vehicleNumber: 'GJ05TZ' + String(i + 1).padStart(3, '0'),
  modelKey: v.modelKey, categoryKey: v.categoryKey,
  vehicleType: v.categoryKey, fuelType: v.fuelType,
  seatCapacity: v.seatCapacity, luggageCapacity: v.luggageCapacity,
  vehicleStatus: 'active', adminApproval: 'approved', availabilityStatus: 'available',
  documentsUntil: iso(180 * DAY), branch: PARTNERS[v.owner].branch, partner: PARTNERS[v.owner].id,
  version: 1, vehiclePhotos: v.photos, createdAt: iso(-30 * DAY),
}));
const commissionOf = paise => Math.round(paise * 0.05);
const seedSettlement = (p = PARTNERS[0]) => {
  const due = commissionOf(p.gross);
  const paid = p.settlement === 'paid' ? due : p.settlement === 'partly' ? Math.round(due / 2) : 0;
  return {_id: p.index ? oid('settlement-' + p.index) : '65f000000000000000001290', partner: p.id,
    weekStart: iso(-14 * DAY), weekEnd: iso(-7 * DAY), statementAt: iso(-7 * DAY),
    dueBy: iso(-5 * DAY), graceUntil: iso(-3 * DAY), bookingCount: p.trips,
    commissionPaise: due, cashCollectedPaise: p.gross, earningsPaise: p.gross - due,
    adjustmentsPaise: 0, amountDuePaise: due, paidPaise: paid, outstandingPaise: due - paid,
    status: paid === due ? 'paid' : paid ? 'partially_paid' : 'due', restrictNewBookings: false,
    disputeStatus: p.settlement === 'disputed' ? 'requested' : 'none',
    disputeReason: p.settlement === 'disputed' ? 'One trip looks counted twice' : null,
    createdAt: iso(-7 * DAY), updatedAt: iso(-7 * DAY)};
};
const seedCancelReview = () => ({
  _id: '65f000000000000000001291', booking: BOOKING_ID, customer: CUSTOMER_ID,
  partner: PARTNER_ID, kind: 'no_show', status: 'pending', feePaise: 0,
  documentedArrival: true, arrivedAt: iso(-2 * DAY), contactAttempted: true,
  validReason: false, exemption: null, requestedBy: PARTNER_ID, decidedBy: null,
  decisionReason: null, createdAt: iso(-2 * DAY), updatedAt: iso(-2 * DAY),
  history: [{status: 'pending', actor: PARTNER_ID, reason: 'No-show report', at: iso(-2 * DAY)}],
});
const SEEDS = {
  fleet: seedFleet,
  branches: () => PARTNERS.map(p => ({id: p.branch, _id: p.branch, name: p.name + ' - ' + p.area,
    branchCode: p.code, status: 'active', roles: ['owner'],
    membership: p.index ? oid('membership-' + p.index) : '65f000000000000000001211', partner: p.id, createdAt: iso(-30 * DAY)})),
  team: () => DRIVERS.map(d => ({_id: d.team, name: d.name, phone: d.phone, status: 'active', branch: d.branch,
    partner: d.partner, version: 1, driver: {_id: d._id, status: 'approved', documentsUntil: iso(d.until * DAY)}})),
  staffList: () => [{_id: '65f000000000000000001213', user: '65f000000000000000001214',
    status: 'active', branch: BRANCH_ID, partner: PARTNER_ID, createdAt: iso(-20 * DAY)}],
  shifts: () => PARTNERS.map(p => ({_id: p.index ? oid('shift-' + p.index) : '65f000000000000000001215', branch: p.branch,
    driver: DRIVERS.find(d => d.partner === p.id)._id, start: iso(-HOUR), end: iso(7 * HOUR), createdAt: iso(-DAY)})),
  // Waiting reviews first, so Admin sees the work to do at the top.
  docReviews: () => [
    {_id: '65f000000000000000001250', kind: 'partner', status: 'pending', applicant: 'Hardik Modi', user: NEW_PARTNER_ID,
     reference: 'NEW-PARTNER-01', documentsUntil: iso(200 * DAY), decisionReason: null, version: 1, createdAt: iso(-DAY)},
    {_id: '65f000000000000000001251', kind: 'pricing', status: 'pending', applicant: PARTNERS[1].name, user: PARTNERS[1].id,
     vehicle: VEHICLES[2]._id, rates: {perKmPaise: 1900, rentalBasePaise: 155000}, documentsUntil: null,
     decisionReason: null, version: 1, createdAt: iso(-DAY)},
    ...PARTNERS.map(p => ({_id: p.index ? oid('review-' + p.index) : '65f000000000000000001216', kind: 'partner', status: 'approved',
      applicant: p.name, user: p.id, createdAt: iso(-25 * DAY), documentsUntil: iso(180 * DAY),
      decisionReason: 'Documents approved', version: 1}))],
  ledger: () => PARTNERS.flatMap(p => [['earnings', p.gross - commissionOf(p.gross)], ['commission', -commissionOf(p.gross)], ['cash', p.gross]]
    .map(([kind, amountPaise]) => ({_id: oid('ledger-' + p.index + kind), kind, amountPaise,
      booking: p.index ? oid('past-trip-' + p.index) : BOOKING_ID, partner: p.id, createdAt: iso(-10 * DAY)}))),
  notifications: () => [
    {_id: '65f000000000000000001220', type: 'booking/confirmed', readAt: null,
     message: 'Booking TZ-0001 is confirmed.', createdAt: iso(-3600000)},
    {_id: '65f00000000000000000122a', type: 'settlement/due', readAt: null,
     message: 'Weekly settlement statement is due.', createdAt: iso(-2 * 3600000)},
  ],
  cases: () => [
    {_id: '65f000000000000000001230', kind: 'support', category: 'Trip enquiry',
     status: 'open', priority: 'normal', version: 1, owner: CUSTOMER_ID, agent: null,
     booking: BOOKING_ID, targetAt: iso(DAY), createdAt: iso(-DAY),
     events: [{at: iso(-DAY), status: 'open', internal: false,
       message: 'Where is my driver?'}]},
    {_id: '65f000000000000000001231', kind: 'safety', category: 'Safety report',
     status: 'acknowledged', priority: 'high', version: 1, owner: CUSTOMER_ID, agent: null,
     booking: BOOKING_ID, targetAt: iso(DAY), createdAt: iso(-2 * DAY),
     events: [{at: iso(-2 * DAY), status: 'acknowledged', internal: false,
       message: 'Sample report for testing. Not a real incident.'}]},
  ],
  agreements: () => PARTNERS.map(p => ({_id: p.index ? oid('agreement-' + p.index) : '65f000000000000000001240', partner: p.id, bps: 500,
    agreementRef: 'AGR-' + String(p.index + 1).padStart(3, '0'), status: 'approved', author: ADMIN_ID, approver: ADMIN2_ID,
    effectiveFrom: iso(-30 * DAY), expiresAt: null, reason: 'Standard commission',
    createdAt: iso(-30 * DAY), updatedAt: iso(-30 * DAY),
    history: [{status: 'approved', actor: ADMIN2_ID, reason: 'Approved', at: iso(-30 * DAY)}]})),
  settlements: () => PARTNERS.map(seedSettlement),
  reversals: () => [{_id: '65f000000000000000001241', booking: BOOKING_ID, partner: PARTNER_ID,
    status: 'recorded', refundedEligiblePaise: 10000, commissionReversalPaise: 500,
    reason: 'Partial refund reversal', actor: ADMIN_ID,
    createdAt: iso(-4 * DAY), updatedAt: iso(-4 * DAY)}],
  cancelReviews: () => [seedCancelReview()],
  invites: () => PARTNERS.map(p => ({_id: p.index ? oid('invite-' + p.index) : '65f000000000000000001242', partner: p.id, branch: null,
    city: 'Surat', serviceAreas: ['Surat'], status: 'approved',
    invitedBy: ADMIN_ID, approvedBy: ADMIN2_ID, reason: 'Surat pilot invite',
    createdAt: iso(-30 * DAY), updatedAt: iso(-30 * DAY),
    history: [{status: 'approved', actor: ADMIN2_ID, reason: 'Approved', at: iso(-30 * DAY)}]})),
  freezes: () => [],
  declared: () => [{_id: '65f000000000000000001243', driver: DRIVER_ID,
    start: iso(-DAY), end: iso(-DAY + 4 * 3600000), kind: 'offline',
    drivingSec: 3 * 3600, note: 'Declared work', version: 1,
    createdAt: iso(-DAY), updatedAt: iso(-DAY)}],
  blocks: () => [],
};
const defaultMenu = () => ({
  greeting: 'Hi! How can TRIPZOVA help?',
  fallback: 'Contact support for anything else.',
  escalate: true,
  nodes: [
    {id: 'help-node-1', question: 'How do I book a ride?',
     answer: 'Pick pickup and drop on the home page, choose a vehicle and confirm. Pay with cash or a test payment.',
     parent: '', roles: ['customer', 'partner', 'driver'], enabled: true, archived: false},
    {id: 'help-node-2', question: 'How do I cancel?',
     answer: 'Open your trip and choose cancel. Free cancellation up to 6 hours before pickup.',
     parent: '', roles: ['customer', 'partner', 'driver'], enabled: true, archived: false},
  ],
});
const defaultPolicy = () => ({
  quoteSec: 900, holdSec: 600, responseSec: 300, contactSec: 1800,
  dutySec: 28800, restSec: 28800, turnaroundSec: 900, commissionBps: 500,
  supportSec: 86400, pinAttempts: 3, cashEnabled: true, allowPickupCash: true,
  bookingTypes: ['one_way', 'round_trip', 'rental'],
  features: {immediate: true, reservations: true},
  notifications: {enabled: true, templates: {}},
  vehicleCategories: ['Hatchback', 'Sedan', 'Compact SUV', 'SUV', 'MUV', 'Luxury', 'Tempo Traveller', 'Minibus']
    .map(name => ({key: name.toLowerCase().replaceAll(' ', '-'), label: name, active: true})),
});

// Browsers silently drop a cookie above 4096 bytes, which lost the quote and
// hold between checkout steps. Compress the state and shed the oldest demo
// records until it fits. Two cookies hold the state, each under the limit. 'z.' marks the compressed form; older cookies still load.
const COOKIE_PART = 3700, COOKIE_BUDGET = COOKIE_PART * 2;
const pack = state => 'z.' + brotliCompressSync(Buffer.from(JSON.stringify(state))).toString('base64url');
function unpackState(raw) {
  return JSON.parse(raw.startsWith('z.')
    ? brotliDecompressSync(Buffer.from(raw.slice(2), 'base64url'), {maxOutputLength: 1 << 20}).toString()
    : Buffer.from(raw, 'base64url').toString());
}
function packState(full) {
  const state = {...full, bookings: full.bookings.filter(b => full.pristine.get(b.id) !== JSON.stringify(b))};
  const dropOldest = (map, keep = 1) => { const keys = Object.keys(map || {}); if (keys.length > keep) { delete map[keys[0]]; return true; } return false; };
  let text = pack(state);
  while (text.length > COOKIE_BUDGET) {
    const {extra, patch} = state.ops;
    if (!dropOldest(state.quotes) && !dropOldest(state.holds) &&
        !(state.bookings.length > 1 && state.bookings.pop()) &&
        !(state.payments.length > 1 && state.payments.shift()) &&
        !Object.values(extra).some(rows => rows.length > 1 && rows.shift()) &&
        !dropOldest(patch)) break;
    text = pack(state);
  }
  return text;
}

export default function handler(req, res) {
  const send = (status, body, cookies = []) => {
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(status).json(body);
  };
  if (process.env.VERCEL_ENV === 'production') {
    return send(503, {code: 'DEMO_API_DISABLED', message: 'This API is disabled in production.'});
  }
  const url = new URL(req.url || '/', 'http://preview.local');
  // Tranche 15 routing: vercel.json rewrites /api/v2/:path* to
  // /api/v2?__tz_path=:path* (the old [...path].js catch-all only matched
  // one segment on Vercel, so /auth/login and /control/me 404'd). Accept
  // that shape first, then the legacy req.query.path array/string, then
  // the raw pathname (direct function hit / local tests).
  const routed = req.query?.__tz_path ?? url.searchParams.get('__tz_path');
  const parts = (routed != null && routed !== ''
    ? String([].concat(routed).join('/')).split('/')
    : [].concat(req.query?.path || []).flatMap(p => String(p).split('/')))
    .map(p => { try { return decodeURIComponent(p); } catch { return p; } })
    .filter(Boolean);
  const path = parts.length ? '/' + parts.join('/')
    : url.pathname.replace(/^\/api\/v2/, '') || '/';
  const method = req.method || 'GET';
  let body = (req.body && typeof req.body === 'object') ? req.body : {};
  if (typeof req.body === 'string' && req.body.trim()) {
    try { body = JSON.parse(req.body); } catch { body = {}; }
    if (!body || typeof body !== 'object') body = {};
  }
  const query = {...Object.fromEntries(url.searchParams), ...(req.query || {})};
  delete query.path; delete query.__tz_path;
  const state = loadState(req);
  const ops = state.ops;
  // Admin decisions on sample accounts (approve, block, rename) overlay here.
  const withChanges = (u, email) => u && {...u, email, ...(ops.patch['accounts:' + u.id] || {})};
  const signedIn = userOf(req);
  const account = withChanges(signedIn, signedIn?.email);
  const user = account && !['blocked', 'suspended'].includes(account.state) ? account : null;
  const stateCookies = () => {
    const text = packState(state), life = '; Path=/; HttpOnly; SameSite=Lax; Max-Age=';
    return ['tz_demo_state=' + text.slice(0, COOKIE_PART) + life + 86400,
      'tz_demo_state1=' + text.slice(COOKIE_PART) + life + (text.length > COOKIE_PART ? 86400 : 0)];
  };
  const needUser = () => user || (send(401, {code: 'UNAUTHORIZED'}), null);
  const needRole = (...roles) => {
    if (!needUser()) return null;
    if (!roles.includes(user.role)) { send(403, {code: 'FORBIDDEN'}); return null; }
    return user;
  };
  // Collection overlay: code seeds + cookie extras, minus deletions, with
  // cookie patches merged over seed/extra rows by id.
  const rowId = r => r._id || r.id;
  const coll = name => [...(SEEDS[name] ? SEEDS[name]() : []), ...(ops.extra[name] || [])]
    .filter(r => !ops.gone.includes(name + ':' + rowId(r)))
    .map(r => ({...r, ...(ops.patch[name + ':' + rowId(r)] || {})}));
  const addRow = (name, row) => {
    const full = {_id: oid(randomUUID()), createdAt: iso(0), updatedAt: iso(0), ...row};
    (ops.extra[name] = ops.extra[name] || []).push(full);
    return full;
  };
  const patchRow = (name, id, patch) => {
    const key = name + ':' + id;
    ops.patch[key] = {...(ops.patch[key] || {}), ...patch, updatedAt: iso(0)};
    return coll(name).find(r => rowId(r) === id) || {_id: id, ...ops.patch[key]};
  };
  const dropRow = (name, id) => { ops.gone.push(name + ':' + id); };
  const pageOf = rows => {
    const page = Math.max(1, Number(query.page || 1) || 1);
    const size = 20;
    return {rows: rows.slice((page - 1) * size, page * size),
      more: rows.length > page * size, demo: true};
  };
  const sendCsv = (rows, filename) => {
    if (typeof res.send !== 'function') return send(200, {rows, demo: true});
    const keys = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const cell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send([keys.join(','),
      ...rows.map(r => keys.map(k => cell(typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k])).join(','))].join('\n'));
  };
  const staffUntil = () => iso(8 * 3600000);
  const mine = name => coll(name).filter(r => r.partner === user.id);
  const published = () => ops.published || defaultPolicy();
  const categories = () => (published().vehicleCategories || []).filter(c => c.active);
  const partnerAccount = id => withChanges(Object.values(ACCOUNTS).find(a => a.id === id));
  const profileOf = id => {
    const p = PARTNERS.find(x => x.id === id);
    return ops.profiles[id] || (p ? {displayName: p.name, businessName: p.name, city: 'Surat',
      address: p.area + ', Surat', phone: p.phone, __v: 1} : null);
  };
  const operatorName = id => profileOf(id)?.businessName || 'New partner';
  const driverOf = id => coll('team').find(m => m.driver?._id === id);
  const ownReview = r => r.user === user.id;
  // Cars customers can book: approved, active, priced, and the partner is open.
  const cars = () => coll('fleet').map(v => {
    const base = VEHICLES.find(x => x._id === v._id);
    return {features: ['AC'], ...base, ...v, photos: v.vehiclePhotos || [], ...ops.rates[v._id]};
  });
  const market = pickupAt => {
    const time = Date.parse(pickupAt || '') || null, blocks = time ? coll('blocks') : [];
    return cars().filter(v => {
      const owner = partnerAccount(v.partner);
      return v.vehicleStatus === 'active' && v.adminApproval === 'approved' && v.perKmPaise > 0 &&
        owner?.partnerStatus === 'approved' && !['blocked', 'suspended'].includes(owner.state) &&
        !blocks.some(b => b.vehicleId === v._id && Date.parse(b.start) <= time && Date.parse(b.end) > time);
    });
  };
  const discover = (kind, target) => {
    if (kind === 'operator') {
      const profile = partnerAccount(target)?.partnerStatus === 'approved' && profileOf(target);
      return profile ? {partner: target, name: profile.businessName, city: profile.city} : null;
    }
    const v = market().find(x => x._id === target);
    return v ? {partner: v.partner, name: v.vehicleName, operator: operatorName(v.partner), city: 'Surat',
      category: v.categoryKey, model: v.modelKey, seats: v.seatCapacity, bags: v.luggageCapacity,
      features: v.features, photos: v.photos, ac: 'ac', available: true} : null;
  };
  // Each role only sees its own trips; drivers see a trip once it is offered.
  const canSee = b => user.role === 'admin' || (user.role === 'partner' ? b.partner === user.id
    : user.role === 'driver' ? b.driverId === user.id : b.customer === user.id);
  const trips = () => user ? state.bookings.filter(canSee) : [];
  const present = b => {
    const accepted = b.assignmentState === 'accepted', d = accepted && driverOf(b.driverId), out = {...b};
    delete out.driver;
    // Pickup notes are for the assigned driver only, as checkout promises.
    delete out.passenger;
    if (b.passenger && d && user.role === 'driver') out.pickupDetails = {instructions: b.passenger.instructions || 'None', requirements: b.passenger.requirements || 'None'};
    if (d) out.driver = {firstName: d.name, phone: d.phone || '919000001203'};
    if (['partner', 'driver', 'admin'].includes(user.role) || !accepted || !['assigned', 'arrived'].includes(b.state)) delete out.pin;
    if (b.proposal) {
      const v = cars().find(x => x._id === b.proposal.vehicle);
      out.proposal = {...b.proposal, vehicleDetails: v && {vehicleName: v.vehicleName, seatCapacity: v.seatCapacity, luggageCapacity: v.luggageCapacity},
        quote: {...b.quote, journey: {...b.quote.journey, pickupAt: b.proposal.pickupAt, ...(b.proposal.returnAt ? {returnAt: b.proposal.returnAt} : {})}, expiresAt: b.proposal.expiresAt}};
    }
    return out;
  };
  const paidPaise = b => (b.collectedPaise || 0) + (b.onlinePaidPaise || 0);
  // Ledger = the seeded settled week plus every trip completed here.
  const ledger = () => [...state.bookings.filter(b => b.state === 'completed').flatMap(b => {
    const commission = commissionOf(b.duePaise);
    return [['earnings', b.duePaise - commission], ['commission', -commission], ['cash', b.collectedPaise || 0]]
      .filter(([, amount]) => amount).map(([kind, amountPaise]) => ({_id: oid('entry-' + b.id + kind), kind, amountPaise,
        booking: b.id, partner: b.partner, createdAt: b.completedAt || b.pickupAt}));
  }), ...coll('ledger')];
  const notices = () => {
    if (user.role === 'admin') return coll('notifications');
    const text = b => ({
      customer: {requested: 'is waiting for the partner', confirmed: 'is confirmed', assigned: b.assignmentState === 'accepted' ? 'has a driver' : 'is waiting for a driver',
        arrived: 'update: your driver has arrived', in_progress: 'is on the way', dropped: 'reached the destination', completed: 'is complete', cancelled: 'was cancelled', rejected: 'was not accepted'},
      partner: {requested: 'needs your answer', confirmed: 'needs a driver', assigned: b.assignmentState === 'accepted' ? 'was accepted by the driver' : 'is waiting for the driver'},
      driver: {assigned: b.assignmentState === 'offered' ? 'is offered to you' : 'is assigned to you'},
    })[user.role]?.[b.state] || 'is now ' + b.state.replaceAll('_', ' ');
    return [...trips().map(b => ({_id: oid(b.id + b.state + b.assignmentState), type: 'booking/' + b.state, target: b.id,
      message: 'Booking ' + b.bookingNumber + ' ' + text(b) + '.', createdAt: b.events.at(-1)?.createdAt || iso(0), readAt: null})),
    ...(user.role === 'partner' ? mine('settlements').filter(x => x.outstandingPaise > 0).map(x => ({_id: oid('due' + x._id),
      type: 'settlement/due', message: 'Weekly settlement statement is due.', createdAt: x.statementAt, readAt: null})) : [])];
  };

  // ---- public ------------------------------------------------------------
  if (path === '/capabilities') return send(200, {
    google: false, emailCodes: true, inventory: true, apiVersion: 2, inventoryMode: 'v2',
    policyVersion: 'preview-2026-v1', payments: true, paymentMode: 'demo',
    ownerPolicyVersion: 'owner-2026-12-30-v1', demo: true,
    scope: {rides: true, tours: false, coupons: false, rewards: false},
    safety: {monitored: false, emergencyNumber: '112'},
  });
  if (path === '/locations/suggest' || path === '/locations') {
    return send(200, {items: suggestPlaces(query.q ?? query.query ?? '', query.limit),
      demo: true, source: 'bundled-india-dataset',
      note: 'Any Indian place can be typed as free text.'});
  }
  if (path === '/catalog') return send(200, {
    places: INDIA_PLACES.map(p => ({key: p.key, name: p.name, label: p.name,
      state: p.state, lat: p.lat, lng: p.lng, coordinates: p.coordinates, type: p.type})),
    vehicles: market().map(({_id, vehicleName, categoryKey, modelKey, seatCapacity, luggageCapacity, features}) =>
      ({_id, vehicleName, categoryKey, modelKey, seatCapacity, luggageCapacity, features})),
    categories: categories(),
    more: {vehicles: false}, anyVehicle: true, cashEnabled: true, demo: true,
    locations: {suggest: '/api/v2/locations/suggest?q=', freeText: true, country: 'IN'},
  });
  if (path === '/offers') {
    // Any India pickup/drop: keys, free-text labels, or flat
    // fromLabel/fromLat/fromLng/fromState (+ pickup*/drop* aliases).
    const journey = normalizeJourney({...query, trip: query.trip || 'one_way',
      riders: Number(query.riders || 1), bags: Number(query.bags || 0)});
    const items = market(journey.pickupAt)
      .filter(v => !query.operator || v.partner === query.operator)
      .filter(v => !query.key || query.key === 'any' ? true
        : query.kind === 'exact' ? v._id === query.key
        : query.kind === 'model' ? v.modelKey === query.key : v.categoryKey === query.key)
      .filter(v => v.seatCapacity >= journey.riders && v.luggageCapacity >= journey.bags)
      .map(v => { const p = price(v, journey); return {
        partner: v.partner, legs: p.legs, meters: p.meters, seconds: p.seconds, photos: v.photos,
        rating: null, operator: operatorName(v.partner), features: v.features, ac: 'AC',
        vehicleId: v._id, name: v.vehicleName, seats: v.seatCapacity, bags: v.luggageCapacity,
        model: v.modelKey, category: v.categoryKey, totalPaise: p.totalPaise,
        currency: 'INR', breakdown: p.breakdown, demo: true, fareLabel: p.fareLabel,
        fareBasis: p.fareBasis, distanceKm: Math.round(p.meters / 100) / 10,
        fromLocation: journey.fromLocation, toLocation: journey.toLocation}; });
    return send(200, {items, nextCursor: null, demo: true, journey});
  }

  // ---- auth --------------------------------------------------------------
  if (path === '/auth/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const found = withChanges(accountOf(email), email);
    if (!found || body.password !== DEMO_PASSWORD) {
      return send(401, {code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.'});
    }
    if (['blocked', 'suspended'].includes(found.state)) return send(403, {code: 'ACCOUNT_BLOCKED'});
    const cookies = ['tz_demo_user=' + encodeURIComponent(email) +
      '; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400'];
    // Demo admin is auto-elevated for staff scopes (preview only).
    if (found.role === 'admin') {
      cookies.push('tz_demo_staff=' + encodeURIComponent(staffUntil()) +
        '; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800');
    }
    return send(200, {user: found}, cookies);
  }
  if (path === '/auth/email-code' && method === 'POST') return send(200, {message: 'Preview site: no email is sent. Use code 123456.'});
  if (path === '/push') return user ? send(200, {key: null}) : send(401, {code: 'UNAUTHORIZED'});
  if (path === '/auth/register' && method === 'POST') {
    if (body.emailCode !== undefined && body.emailCode !== '123456') return send(422, {code: 'EMAIL_CODE_INVALID'});
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) return send(422, {code: 'INVALID'});
    const role = body.role === 'partner' ? 'partner' : 'customer';
    const u = {id: oid(email), role, ...(role === 'partner' ? {partnerStatus: 'pending'} : {}),
      firstName: body.firstName || 'Guest', lastName: body.lastName || 'User', email, phone: body.phone || ''};
    return send(200, {user: u},
      ['tz_demo_user=' + encodeURIComponent(email + '|' + role) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400']);
  }
  if (path === '/auth/logout') return send(200, {ok: true},
    ['tz_demo_user=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
     'tz_demo_staff=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0']);
  if (path === '/auth/refresh') return user ? send(200, {ok: true}) : send(401, {code: 'UNAUTHORIZED'});
  if (path === '/auth/forgot-password') return send(200, {message: 'Preview site: no email is sent.'});
  if (path === '/me') return user ? send(200, {user}) : send(401, {code: 'UNAUTHORIZED'});

  // ---- help / support cases ----------------------------------------------
  const menu = () => ops.menu || defaultMenu();
  const visibleMenu = () => { const m = menu(); return {...m, nodes: m.nodes.filter(n => n.enabled && !n.archived && (!user || n.roles.includes(user.role === 'admin' ? 'customer' : user.role)))}; };
  if (path === '/help/menu' || path === '/help/public') return send(200, visibleMenu());
  if (path === '/pulse') return send(200, {demo: true, areas: {}});
  if (path === '/help/trips') return send(200, {demo: true, rows: trips().map(present).map(b => ({id: b._id || b.id, number: b.bookingNumber, pickupAt: b.pickupAt, state: b.state}))});
  if (path === '/help/cases') {
    if (!needUser()) return;
    if (method === 'POST') {
      const row = addRow('cases', {kind: body.kind === 'safety' ? 'safety' : 'support',
        category: body.category || 'General', status: 'open', priority: 'normal',
        version: 1, owner: user.id, agent: null, booking: body.booking || null,
        targetAt: iso(DAY),
        events: [{at: iso(0), status: 'open', internal: false, message: body.message || ''}]});
      return send(200, {...row, ok: true, demo: true}, stateCookies());
    }
    let rows = coll('cases').filter(c => user.role === 'admin' || c.owner === user.id);
    if (query.status) rows = rows.filter(c => c.status === query.status);
    return send(200, pageOf(rows));
  }
  const caseMatch = path.match(/^\/(?:help|control)\/cases\/([A-Za-z0-9_-]+)$/);
  if (caseMatch && method === 'POST') {
    if (path.startsWith('/control/')) { if (!needRole('admin')) return; }
    else if (!needUser()) return;
    const existing = coll('cases').find(c => c._id === caseMatch[1]);
    if (!existing) return send(404, {code: 'NOT_FOUND'});
    const status = body.status || existing.status;
    const row = patchRow('cases', existing._id, {status,
      priority: body.priority || existing.priority,
      agent: body.assignTo || (path.startsWith('/control/') ? user.id : existing.agent),
      version: (existing.version || 1) + 1,
      events: [...(existing.events || []),
        {at: iso(0), status, internal: !!body.internal, message: body.message || ''}]});
    return send(200, row, stateCookies());
  }

  // ---- profile / privacy / evidence (Controls.jsx) ------------------------
  if (path === '/contact-change') {
    if (!needUser()) return;
    return send(200, method === 'POST' ? {ok: true, demo: true} : {channels: [], demo: true});
  }
  if (path === '/privacy') {
    if (!needUser()) return;
    if (method === 'POST') {
      const choice = {consent: !!body.consent,
        status: body.action === 'request' ? 'requested' : body.action === 'withdraw' ? 'active' : ops.privacy[user.id]?.status || 'active'};
      ops.privacy[user.id] = choice;
      return send(200, {ok: true, ...choice}, stateCookies());
    }
    return send(200, ops.privacy[user.id] || {consent: true, status: 'active', demo: true});
  }
  if (path === '/profile' && method === 'POST') {
    if (!needUser()) return;
    const changes = Object.fromEntries(['firstName', 'lastName', 'city', 'address'].filter(k => typeof body[k] === 'string').map(k => [k, body[k].slice(0, 180)]));
    patchRow('accounts', user.id, changes);
    return send(200, {ok: true, demo: true}, stateCookies());
  }
  if (/^\/evidence\/[^/]+\/[^/]+(\/[^/]+)?$/.test(path)) {
    if (!needUser()) return;
    if (method === 'GET') return send(200, {rows: [], enabled: false, requiredDocTypes: [], demo: true});
    return send(200, {ok: true, demo: true});
  }
  if (path === '/notifications') {
    if (!needUser()) return;
    const all = notices().map(n => ({...n, readAt: n.readAt || (ops.notifRead.includes(n._id.slice(0, 8)) ? iso(0) : null)}));
    return send(200, {items: query.unread ? all.filter(n => !n.readAt) : all, unreadCount: all.filter(n => !n.readAt).length,
      nextCursor: null, demo: true});
  }
  const markRead = ids => { ops.notifRead = [...new Set([...ops.notifRead, ...ids.map(id => id.slice(0, 8))])].slice(-60); };
  if (path === '/notifications/read-all' && method === 'POST') {
    if (!needUser()) return;
    markRead(notices().map(n => n._id));
    return send(200, {ok: true}, stateCookies());
  }
  const notifRead = path.match(/^\/notifications\/([^/]+)\/read$/);
  if (notifRead && method === 'POST') {
    if (!needUser()) return;
    markRead([notifRead[1]]);
    return send(200, {ok: true}, stateCookies());
  }

  // ---- partner / driver operations (Operations.jsx, OwnerOpsPartner) -----
  const profile = () => profileOf(user.id);
  const calendar = () => [
    ...trips().filter(b => ['confirmed', 'assigned', 'arrived', 'in_progress'].includes(b.state)).map(b => ({
      _id: oid('cal-' + b.id), resourceId: b.vehicle, kind: 'booking',
      start: b.pickupAt, end: iso(Date.parse(b.pickupAt) - Date.now() + Math.max(HOUR, b.quote.seconds * 1000)),
      hold: b.id, blockOwner: b.partner, state: 'active'})),
    ...coll('blocks').filter(b => user.role === 'admin' || b.partner === user.id).map(b => ({_id: b._id, resourceId: b.vehicleId, kind: b.kind,
      start: b.start, end: b.end, hold: b._id, blockOwner: b.blockOwner, state: 'active'})),
  ];
  if (path === '/operations' && method === 'GET') {
    if (!needUser()) return;
    const reviews = coll('docReviews').filter(ownReview);
    if (user.role === 'partner' && user.partnerStatus !== 'approved') {
      return send(200, {onboarding: true, reviews, branches: [], more: {}, demo: true});
    }
    if (user.role === 'partner') {
      const week = PARTNERS.find(p => p.id === user.id);
      const summaryMap = {};
      for (const b of trips()) {
        const s = summaryMap[b.state] = summaryMap[b.state] ||
          {_id: b.state, count: 0, outstanding: 0, cash: 0};
        s.count += 1; s.cash += b.reportedCash || 0;
        if (!['cancelled', 'rejected'].includes(b.state)) s.outstanding += Math.max(0, b.duePaise - paidPaise(b));
      }
      if (week) { // the seeded settled week
        const s = summaryMap.completed = summaryMap.completed || {_id: 'completed', count: 0, outstanding: 0, cash: 0};
        s.count += week.trips; s.cash += week.gross;
      }
      const entries = ledger().filter(r => r.partner === user.id);
      const sum = kind => entries.filter(r => r.kind === kind).reduce((n, r) => n + r.amountPaise, 0);
      const settled = mine('settlements').reduce((n, x) => n + (x.paidPaise || 0), 0);
      const totals = {earnings: sum('earnings'), commission: -sum('commission'), net_pending: sum('earnings') - sum('cash'),
        cash: sum('cash'), refund_due: 0, adjustment: 0, settlement_adjustment: settled};
      const priced = Object.fromEntries(cars().map(v => [v._id, v]));
      return send(200, {onboarding: false, profile: profile(), branches: mine('branches'),
        staffList: mine('staffList'), reviews, team: mine('team'), fleet: mine('fleet'), vehicleCategories: categories(),
        calendar: calendar(), ledger: entries, summary: Object.values(summaryMap),
        totals, photosEnabled: false, more: {}, demo: true,
        rates: Object.fromEntries(mine('fleet').filter(v => priced[v._id]?.perKmPaise).map(v => [v._id,
          {perKmPaise: priced[v._id].perKmPaise, rentalBasePaise: priced[v._id].rentalBasePaise, fixedPaise: 14900, ...ops.rates[v._id]}])),
        bookings: trips().map(b => ({_id: b.id, booking: b.id,
          bookingNumber: b.bookingNumber, state: b.state, pickupAt: b.pickupAt,
          dispatchDue: b.dispatchDue, branch: b.branch, version: b.version}))});
    }
    const isDriver = user.role === 'driver', member = isDriver ? driverOf(user.id) : null;
    return send(200, {onboarding: false, driver: member?.driver || null,
      branches: isDriver ? coll('branches').filter(b => b._id === member?.branch) : [], reviews,
      shifts: isDriver ? coll('shifts').filter(x => x.driver === user.id) : [],
      duty: published().dutySec, rest: published().restSec, fleet: [], team: [], calendar: [], ledger: [],
      staffList: [], profile: null, summary: [], totals: {}, more: {}, demo: true,
      assignments: isDriver ? trips().map(b => ({_id: b.id, booking: b.id,
        bookingNumber: b.bookingNumber, state: ['assigned', 'confirmed'].includes(b.state) ? b.assignmentState || 'offered' : b.state,
        active: !['completed', 'cancelled'].includes(b.state),
        pickupAt: b.pickupAt, deadline: b.deadline})) : []});
  }
  if (path === '/operations/history') {
    if (!needUser()) return;
    const type = query.type || 'reviews';
    const rows = type === 'bookings'
      ? trips().map(b => ({_id: b.id, bookingNumber: b.bookingNumber,
          state: b.state, createdAt: b.pickupAt}))
      : type === 'assignments'
        ? trips().map(b => ({_id: b.id, booking: b.id,
            state: b.assignmentState, createdAt: b.pickupAt}))
        : coll('docReviews').filter(ownReview);
    return send(200, pageOf(rows));
  }
  if (path === '/operations/documents' && method === 'POST') {
    if (!needUser()) return;
    const row = addRow('docReviews', {user: user.id, applicant: user.role === 'partner' && profile() ? profile().businessName : user.firstName + ' ' + user.lastName,
      version: 1, kind: body.vehicleId ? 'vehicle' : user.role,
      status: 'pending', reference: body.reference || '', vehicle: body.vehicleId || null,
      documentsUntil: body.expiresAt || null, decisionReason: null});
    return send(200, row, stateCookies());
  }
  if (path === '/partner/analytics') {
    if (!needRole('partner', 'admin')) return;
    const statementMonth = lastMonths(Date.now() - 10 * DAY, 1)[0];
    const week = PARTNERS.find(p => p.id === user.id);
    const monthOf = at => new Date(Date.parse(at) + 330 * 60000).toISOString().slice(0, 7);
    const months = lastMonths().map(month => {
      const settled = month === statementMonth && week ? week : {trips: 0, gross: 0};
      const rows = trips().filter(b => monthOf(b.pickupAt) === month), done = rows.filter(b => b.state === 'completed');
      const total = (list, f) => list.reduce((n, b) => n + f(b), 0);
      return {month, bookings: settled.trips + rows.length,
        completed: settled.trips + done.length, cancelled: rows.filter(b => b.state === 'cancelled').length,
        grossCompletedPaise: settled.gross + total(done, b => b.duePaise),
        collectedPaise: settled.gross + total(rows, b => b.collectedPaise || 0),
        outstandingPaise: total(done, b => Math.max(0, b.duePaise - paidPaise(b)))};
    });
    return send(200, {basis: 'Recorded bookings by pickup month', timezone: 'Asia/Kolkata',
      rating: null, months, demo: true});
  }
  if (path === '/driver/activity') {
    if (!needRole('driver', 'admin')) return;
    const months = lastMonths().map((month, i) => ({month, assignments: i === 5 ? trips().length : 0,
      completed: i === 5 ? trips().filter(b => b.state === 'completed').length : 0}));
    return send(200, {note: 'Assignment activity; this is not a pay calculation.',
      timezone: 'Asia/Kolkata', months,
      totals: {assignments: trips().length,
        completed: trips().filter(b => b.state === 'completed').length}, demo: true});
  }
  if (path === '/partner/settlements' && method === 'GET') {
    if (!needRole('partner', 'admin')) return;
    return send(200, pageOf((user.role === 'admin' ? coll('settlements') : mine('settlements'))));
  }
  const partnerSettlement = path.match(/^\/partner\/settlements\/([^/]+)\/(dispute|payment-status)$/);
  if (partnerSettlement) {
    if (!needRole('partner', 'admin')) return;
    const existing = (user.role === 'admin' ? coll('settlements') : mine('settlements')).find(s => s._id === partnerSettlement[1]);
    if (!existing) return send(404, {code: 'NOT_FOUND'});
    if (partnerSettlement[2] === 'payment-status') {
      return send(200, {statement: existing, demo: true});
    }
    const row = patchRow('settlements', existing._id,
      {disputeStatus: 'requested', disputeReason: body.reason || ''});
    return send(200, {statement: row, demo: true}, stateCookies());
  }
  if (path === '/partner/cancellation-reviews') {
    if (!needRole('partner', 'admin')) return;
    return send(200, pageOf((user.role === 'admin' ? coll('cancelReviews') : mine('cancelReviews'))));
  }
  if (path === '/partner/statements') {
    if (!needRole('partner', 'admin')) return;
    const entries = ledger().filter(r => user.role === 'admin' || r.partner === user.id);
    if (query.csv) return sendCsv(entries, 'statements.csv');
    return send(200, {rows: entries, demo: true});
  }
  if (path === '/driver/declared-work' && method === 'GET') {
    if (!needRole('driver', 'admin')) return;
    return send(200, pageOf(coll('declared').filter(r => user.role === 'admin' || r.driver === user.id)));
  }
  if (path === '/driver/declared-work' && method === 'POST') {
    if (!needRole('driver', 'admin')) return;
    const row = addRow('declared', {driver: user.id, start: body.start, end: body.end,
      kind: body.kind || 'declared', drivingSec: body.drivingSec ?? null,
      note: body.note || '', version: 1});
    return send(200, row, stateCookies());
  }
  const declaredMatch = path.match(/^\/driver\/declared-work\/([^/]+)$/);
  if (declaredMatch && (method === 'PATCH' || method === 'DELETE')) {
    if (!needRole('driver', 'admin')) return;
    if (method === 'DELETE') {
      dropRow('declared', declaredMatch[1]);
      return send(200, {ok: true, demo: true}, stateCookies());
    }
    const existing = coll('declared').find(r => r._id === declaredMatch[1]);
    const row = patchRow('declared', declaredMatch[1], {start: body.start, end: body.end,
      kind: body.kind, drivingSec: body.drivingSec ?? null, note: body.note || '',
      version: (existing?.version || 1) + 1});
    return send(200, row, stateCookies());
  }

  // Partner/driver mutations (command() posts; idempotency key ignored in demo).
  if (method === 'POST' && path === '/partner/profile') {
    if (!needRole('partner')) return;
    const saved = {...profile(), ...body, __v: (profile()?.__v || 0) + 1};
    delete saved.expectedVersion;
    ops.profiles[user.id] = saved;
    return send(200, saved, stateCookies());
  }
  if (method === 'POST' && path === '/partner/staff') {
    if (!needRole('partner')) return;
    const row = addRow('staffList', {user: body.userId || '', status: 'invited', branch: body.branchId, partner: user.id});
    return send(200, row, stateCookies());
  }
  const staffMatch = path.match(/^\/partner\/staff\/([^/]+)\/(revoke|join)$/);
  if (method === 'POST' && staffMatch) {
    if (!needRole('partner')) return;
    const row = patchRow('staffList', staffMatch[1],
      {status: staffMatch[2] === 'revoke' ? 'revoked' : 'active'});
    return send(200, row, stateCookies());
  }
  if (method === 'POST' && path === '/partner/branches') {
    if (!needRole('partner')) return;
    const row = addRow('branches', {name: body.branchCode || 'New branch',
      branchCode: body.branchCode || '', status: 'active', roles: ['owner'],
      membership: oid(randomUUID()), partner: user.id});
    row.id = row._id;
    return send(200, row, stateCookies());
  }
  if (method === 'POST' && path === '/drivers') {
    if (!needRole('partner', 'admin')) return;
    if (coll('team').some(m => m.driver?._id === body.userId)) return send(409, {code: 'ALREADY_IN_TEAM'});
    const row = addRow('team', {name: 'Invited driver ' + String(body.userId || '').slice(-4), status: 'invited',
      branch: body.branchId, partner: user.id, version: 1,
      driver: {_id: body.userId || oid(randomUUID()), status: 'pending', documentsUntil: null}});
    return send(200, row, stateCookies());
  }
  const driverAdmin = path.match(/^\/drivers\/([^/]+)\/(approve|join)$/);
  if (method === 'POST' && driverAdmin) {
    if (!needRole(...(driverAdmin[2] === 'approve' ? ['admin'] : ['admin', 'driver']))) return;
    const member = driverOf(driverAdmin[1]);
    if (member && driverAdmin[2] === 'approve') patchRow('team', member._id, {status: 'active', version: (member.version || 1) + 1,
      driver: {...member.driver, status: 'approved', documentsUntil: body.documentsUntil || iso(180 * DAY)}});
    return send(200, {ok: true, demo: true, id: driverAdmin[1],
      status: driverAdmin[2] === 'approve' ? 'approved' : 'active'}, stateCookies());
  }
  const teamMatch = path.match(/^\/partner\/drivers\/([^/]+)\/(suspend|reinstate)$/);
  if (method === 'POST' && teamMatch) {
    if (!needRole('partner', 'admin')) return;
    const member = driverOf(teamMatch[1]);
    if (member && user.role === 'partner' && member.partner !== user.id) return send(404, {code: 'NOT_FOUND'});
    const row = member ? patchRow('team', member._id,
      {status: teamMatch[2] === 'suspend' ? 'suspended' : 'active',
       version: (member.version || 1) + 1}) : {ok: true};
    return send(200, row, stateCookies());
  }
  if (method === 'POST' && path === '/partner/fleet') {
    if (!needRole('partner', 'admin')) return;
    const row = addRow('fleet', {vehicleName: body.vehicleName || 'New vehicle',
      vehicleNumber: body.vehicleNumber || 'GJ05TZ099', modelKey: body.modelKey || 'other',
      categoryKey: body.categoryKey || 'sedan', vehicleType: body.vehicleType || 'sedan',
      fuelType: body.fuelType || 'petrol',
      seatCapacity: Number(body.seatCapacity || 4),
      luggageCapacity: Number(body.luggageCapacity || 2),
      vehicleStatus: 'pending', adminApproval: 'pending', availabilityStatus: 'available',
      documentsUntil: iso(180 * DAY), branch: body.branchId,
      partner: user.id, version: 1, vehiclePhotos: []});
    return send(200, row, stateCookies());
  }
  const fleetMatch = path.match(/^\/partner\/fleet\/([^/]+)\/(edit|archive|photo|approve)$/);
  if (method === 'POST' && fleetMatch) {
    if (!needRole('partner', 'admin')) return;
    const existing = coll('fleet').find(v => v._id === fleetMatch[1]);
    if (!existing || (user.role === 'partner' && existing.partner !== user.id)) return send(404, {code: 'NOT_FOUND'});
    if (fleetMatch[2] === 'approve' && !needRole('admin')) return;
    const patch = {version: (existing.version || 1) + 1};
    // An edited car goes back to Admin for approval, like the real server.
    if (fleetMatch[2] === 'edit') Object.assign(patch, body, {vehicleStatus: 'pending', adminApproval: 'pending'});
    if (fleetMatch[2] === 'archive') patch.vehicleStatus = 'inactive';
    if (fleetMatch[2] === 'approve') {
      patch.adminApproval = 'approved'; patch.vehicleStatus = 'active';
      patch.documentsUntil = body.documentsUntil || iso(180 * DAY);
    }
    delete patch.expectedVersion;
    const row = patchRow('fleet', fleetMatch[1], patch);
    return send(200, row, stateCookies());
  }
  if (method === 'POST' && path === '/partner/rate-proposals') {
    if (!needRole('partner')) return;
    const car = mine('fleet').find(v => v._id === body.vehicleId);
    if (!car) return send(404, {code: 'NOT_FOUND'});
    const {vehicleId, expectedVersion, ...rates} = body;
    const row = addRow('docReviews', {kind: 'pricing', status: 'pending', applicant: operatorName(user.id), user: user.id,
      vehicle: vehicleId, rates, version: 1, documentsUntil: null, decisionReason: null});
    return send(200, row, stateCookies());
  }
  if (method === 'POST' && path === '/partner/blocks') {
    if (!needRole('partner')) return;
    const row = addRow('blocks', {kind: body.kind || 'blocked', start: body.start, end: body.end,
      branch: body.branchId, vehicleId: body.vehicleId, reason: body.reason || '',
      blockOwner: user.id, partner: user.id});
    return send(200, row, stateCookies());
  }
  const blockRelease = path.match(/^\/partner\/blocks\/([^/]+)\/release$/);
  if (method === 'POST' && blockRelease) {
    if (!needRole('partner')) return;
    if (!mine('blocks').some(b => b._id === blockRelease[1])) return send(404, {code: 'NOT_FOUND'});
    dropRow('blocks', blockRelease[1]);
    return send(200, {ok: true, demo: true}, stateCookies());
  }
  if (method === 'POST' && path === '/shifts') {
    if (!needRole('driver', 'partner')) return;
    const row = addRow('shifts', {driver: user.id, branch: body.branchId, start: body.start, end: body.end});
    return send(200, row, stateCookies());
  }

  // ---- admin / staff control (Admin.jsx, Controls.jsx, OwnerOpsAdmin) ----
  if (path.startsWith('/control/')) {
    if (!needRole('admin')) return;
    const sub = path.slice('/control/'.length);
    const seg = sub.split('/');
    if (method === 'POST' && !['verify', 'enroll'].includes(sub)) {
      addRow('audit', {action: sub.replace(/[a-f0-9]{24}\/?/g, '').replaceAll('/', ' ').trim() + (body.action ? ' ' + body.action : ''),
        actor: user.id, target: seg.find(x => /^[a-f0-9]{24}$/.test(x)) || null, reason: body.reason || ''});
      ops.extra.audit = ops.extra.audit.slice(-10);
    }
    if (sub === 'photos') return send(200, {rows: [], more: false, nextCursor: null, demo: true});
    if (sub === 'enquiries') return send(200, {demo: true, rows: []});
    if (sub === 'partners') return send(200, {demo: true, partners: Object.values(ACCOUNTS).filter(a => a.role === 'partner')
      .map(a => ({id: a.id, name: a.firstName + ' ' + a.lastName, business: '', status: a.partnerStatus || 'approved'}))});
    if (sub === 'me') return send(200, {scopes: STAFF_SCOPES, staffUntil: staffUntil(), demo: true});
    if (sub === 'verify' && method === 'POST') {
      if (String(body.code || '') !== DEMO_MFA_CODE) {
        return send(403, {code: 'INVALID_FACTOR',
          message: 'Preview: the staff verification code is 123456.'});
      }
      return send(200, {staffUntil: staffUntil(), demo: true},
        ['tz_demo_staff=' + encodeURIComponent(staffUntil()) +
         '; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800']);
    }
    if (sub === 'enroll' && method === 'POST') {
      if (body.confirm) {
        if (String(body.code || '') !== DEMO_MFA_CODE) {
          return send(403, {code: 'INVALID_FACTOR',
            message: 'Preview: the staff verification code is 123456.'});
        }
        return send(200, {codes: ['TEST-0001', 'TEST-0002', 'TEST-0003'], demo: true});
      }
      return send(200, {seed: 'DEMOSEED123456 (demo only, not a real secret)', demo: true});
    }
    if (sub === 'menu') {
      if (method === 'POST') {
        if (body.publish) { ops.menu = body.menu || menu(); ops.menuDraft = null; }
        else ops.menuDraft = body.menu || null;
        ops.menuRevision += 1;
        return send(200, {ok: true, revision: ops.menuRevision, demo: true}, stateCookies());
      }
      return send(200, {menu: query.restore ? menu() : ops.menuDraft || menu(), revision: ops.menuRevision, demo: true,
        history: [{revision: ops.menuRevision, createdAt: iso(-DAY)}]});
    }
    if (sub === 'settings') {
      const live = published();
      if (method === 'POST') {
        ops.settings = body.policy || ops.settings || live;
        ops.settingsStage = body.stage || 'draft';
        ops.settingsRevision += 1;
        if (ops.settingsStage === 'published') { ops.published = ops.settings; ops.settings = null; }
        ops.settingsLog = [{revision: ops.settingsRevision, stage: ops.settingsStage, createdAt: iso(0),
          reason: body.reason || ''}, ...ops.settingsLog].slice(0, 6);
        return send(200, {ok: true, revision: ops.settingsRevision,
          stage: ops.settingsStage, demo: true}, stateCookies());
      }
      return send(200, {policy: query.restore ? live : ops.settings || live, published: live,
        revision: ops.settingsRevision, stage: ops.settingsStage, demo: true,
        history: [...ops.settingsLog, {revision: 1, stage: 'published', createdAt: iso(-DAY), reason: 'Published policy'}]});
    }
    // Owner-ops collections.
    const ownerLists = {'commission-agreements': 'agreements', settlements: 'settlements',
      'refund-reversals': 'reversals', 'cancellation-reviews': 'cancelReviews',
      'launch-invites': 'invites', 'launch-freezes': 'freezes'};
    if (seg.length === 1 && ownerLists[seg[0]] && method === 'GET') {
      let rows = coll(ownerLists[seg[0]]);
      if (query.partner) rows = rows.filter(r => r.partner === query.partner);
      if (query.booking) rows = rows.filter(r => r.booking === query.booking);
      if (query.status) rows = rows.filter(r => r.status === query.status);
      return send(200, pageOf(rows));
    }
    if (sub === 'commission-agreements' && method === 'POST') {
      const row = addRow('agreements', {partner: body.partner, bps: Number(body.bps || 500),
        agreementRef: body.agreementRef || 'AGR-DRAFT', status: 'draft', author: user.id,
        approver: null, effectiveFrom: body.effectiveFrom || iso(0),
        expiresAt: body.expiresAt || null, reason: body.reason || '', history: []});
      return send(200, {...row, id: row._id}, stateCookies());
    }
    if (sub === 'launch-invites' && method === 'POST') {
      const row = addRow('invites', {partner: body.partner, branch: body.branch || null,
        city: body.city || 'Surat', serviceAreas: body.serviceAreas || [body.city || 'Surat'],
        status: 'invited', invitedBy: user.id, approvedBy: null,
        reason: body.reason || '', history: []});
      return send(200, {...row, id: row._id}, stateCookies());
    }
    if (sub === 'settlements/generate' && method === 'POST') {
      // This week's trips completed in the preview, for that partner only.
      const done = state.bookings.filter(b => b.partner === body.partner && b.state === 'completed');
      const gross = done.reduce((n, b) => n + b.duePaise, 0), due = commissionOf(gross);
      const {_id, ...seed} = seedSettlement();
      const row = addRow('settlements', {...seed, partner: body.partner, weekStart: iso(-7 * DAY),
        weekEnd: iso(0), statementAt: iso(0), dueBy: iso(2 * DAY), graceUntil: iso(4 * DAY), bookingCount: done.length,
        commissionPaise: due, cashCollectedPaise: done.reduce((n, b) => n + (b.collectedPaise || 0), 0), earningsPaise: gross - due,
        amountDuePaise: due, outstandingPaise: due, status: due ? 'due' : 'paid'});
      return send(200, {statement: row, demo: true}, stateCookies());
    }
    if (sub === 'launch-metrics' && method === 'GET') {
      const active = coll('freezes').find(f => f.active);
      return send(200, {verdict: active ? 'frozen' : 'healthy', attempts: 12,
        unexpectedFailures: 0, failureBps: 0, windowSec: 1800,
        frozen: !!active, freezeId: active?._id || null, assessmentOnly: true,
        freezeWouldTrigger: false, rollbackReview: false, severeEvents: [],
        automaticDestructiveRollback: false, preserveCommittedTripsAndLedger: true,
        demo: true});
    }
    if (sub === 'launch-metrics/assess' && method === 'POST') {
      const active = coll('freezes').find(f => f.active);
      return send(200, {frozen: !!active, freezeId: active?._id || null, demo: true});
    }
    if (sub === 'launch-metrics/severe' && method === 'POST') {
      const row = addRow('freezes', {active: true, severeEvent: body.failureKind || null,
        reason: body.reason || '', releasedBy: null, releasedAt: null, releaseReason: null});
      return send(200, {frozen: true, freezeId: row._id, demo: true}, stateCookies());
    }
    if (sub === 'launch-freeze/release' && method === 'POST') {
      const active = coll('freezes').find(f => f.active);
      if (!active) return send(409, {code: 'NO_ACTIVE_FREEZE'});
      patchRow('freezes', active._id, {active: false, releasedBy: user.id,
        releasedAt: iso(0), releaseReason: body.reason || ''});
      return send(200, {freezeId: active._id, demo: true}, stateCookies());
    }
    const refundReversal = sub.match(/^bookings\/([^/]+)\/refund-reversal$/);
    if (refundReversal && method === 'POST') {
      const booking = state.bookings.find(b => b.id === refundReversal[1]);
      const refunded = Number(body.refundedEligiblePaise || 0);
      const row = addRow('reversals', {booking: refundReversal[1],
        partner: booking?.partner || PARTNER_ID, status: 'recorded',
        refundedEligiblePaise: refunded,
        commissionReversalPaise: Math.round(refunded * 0.05),
        reason: body.reason || '', actor: user.id});
      return send(200, {id: row._id, commissionReversalPaise: row.commissionReversalPaise,
        eligibleFarePaise: booking?.duePaise ?? null, demo: true}, stateCookies());
    }
    const reversalDetail = sub.match(/^refund-reversals\/([^/]+)$/);
    if (reversalDetail && method === 'GET') {
      const row = coll('reversals').find(r => r._id === reversalDetail[1]);
      return row ? send(200, {reversal: row, demo: true})
        : send(404, {code: 'NOT_FOUND'});
    }
    // Decisions that change what the other dashboards show.
    const acted = sub.match(/^(accounts|approvals|documents|drivers|fleet|exceptions)\/([a-f0-9]{24})(?:\/decision)?$/);
    if (acted && method === 'POST') {
      const [, area, id] = acted, action = body.action;
      const done = row => row ? send(200, {...row, ok: true, demo: true}, stateCookies()) : send(404, {code: 'NOT_FOUND'});
      if (area === 'accounts') {
        const target = Object.values(ACCOUNTS).find(a => a.id === id);
        if (!target || target.role === 'admin') return done(null);
        return done(patchRow('accounts', id, ['approved', 'rejected'].includes(action) ? {partnerStatus: action}
          : action === 'revoke' ? {} : {state: action}));
      }
      if (area === 'approvals' || area === 'documents') {
        const review = coll('docReviews').find(r => r._id === id);
        if (!review) return done(null);
        if (review.kind === 'partner') patchRow('accounts', review.user, {partnerStatus: action});
        if (review.kind === 'pricing' && action === 'approved') ops.rates[review.vehicle] = review.rates;
        return done(patchRow('docReviews', id, {status: action, decisionReason: body.reason || '', version: (review.version || 1) + 1}));
      }
      if (area === 'drivers') {
        const member = driverOf(id);
        return done(member && patchRow('team', member._id, {status: action === 'suspended' ? 'suspended' : member.status,
          version: (member.version || 1) + 1, driver: {...member.driver, status: action}}));
      }
      const car = coll('fleet').find(v => v._id === id);
      if (area === 'fleet') return done(car && patchRow('fleet', id, {version: (car.version || 1) + 1,
        ...(action === 'correct' ? {vehicleNumber: body.registration} : {adminApproval: action})}));
      if (action === 'release') { dropRow('blocks', id); return done({_id: id}); }
      return done(car && addRow('blocks', {kind: 'admin_block', start: body.start, end: body.end, vehicleId: id,
        branch: car.branch, partner: car.partner, reason: body.reason || '', blockOwner: user.id}));
    }
    const decision = sub.match(/^(commission-agreements|cancellation-reviews|launch-invites)\/([^/]+)\/decision$/);
    if (decision && method === 'POST') {
      const name = ownerLists[decision[1]];
      const existing = coll(name).find(r => r._id === decision[2]);
      if (!existing) return send(404, {code: 'NOT_FOUND'});
      const patch = {status: body.action,
        history: [...(existing.history || []),
          {status: body.action, actor: user.id, reason: body.reason || '', at: iso(0)}]};
      if (decision[1] === 'commission-agreements') patch.approver = user.id;
      if (decision[1] === 'launch-invites') patch.approvedBy = user.id;
      if (decision[1] === 'cancellation-reviews') {
        patch.decidedBy = user.id; patch.decisionReason = body.reason || '';
        const booking = state.bookings.find(b => b.id === existing.booking);
        patch.feePaise = body.action === 'approved' && existing.kind === 'no_show'
          ? Math.min(10000, Math.round((booking?.duePaise || 0) * 0.1)) : 0;
      }
      const row = patchRow(name, decision[2], patch);
      return send(200, {...row, id: row._id}, stateCookies());
    }
    const settlementAction = sub.match(/^settlements\/([^/]+)\/(payment|dispute)$/);
    if (settlementAction && method === 'POST') {
      const existing = coll('settlements').find(s => s._id === settlementAction[1]);
      if (!existing) return send(404, {code: 'NOT_FOUND'});
      let patch;
      if (settlementAction[2] === 'payment') {
        const paidPaise = (existing.paidPaise || 0) + Number(body.amountPaise || 0);
        const outstandingPaise = Math.max(0, (existing.amountDuePaise || 0) - paidPaise);
        patch = {paidPaise, outstandingPaise,
          status: outstandingPaise === 0 ? 'paid' : 'partially_paid',
          restrictNewBookings: false};
      } else {
        patch = {disputeStatus: body.approved ? 'approved' : 'rejected',
          restrictNewBookings: body.approved ? false : existing.restrictNewBookings};
      }
      const row = patchRow('settlements', settlementAction[1], patch);
      return send(200, {statement: row, demo: true}, stateCookies());
    }
    // Generic admin lists (Admin.jsx View) and row actions (Controls.jsx).
    const adminRows = name => {
      switch (name) {
        case 'accounts': return Object.entries(ACCOUNTS).map(([email, a]) => withChanges(a, email)).map(a =>
          ({_id: a.id, name: a.firstName + ' ' + a.lastName, email: a.email, role: a.role, partnerStatus: a.partnerStatus || null,
            state: a.state || 'active', version: 1, createdAt: iso(-30 * DAY)}));
        case 'approvals': return coll('docReviews').map(r => ({...r, state: r.status}))
          .sort((a, b) => (b.status === 'pending') - (a.status === 'pending'));
        case 'drivers': return coll('team').map(m => ({_id: m.driver._id, name: m.name, partnerName: operatorName(m.partner),
          status: m.driver.status, teamStatus: m.status, version: m.version, branch: m.branch,
          documentsUntil: m.driver.documentsUntil, createdAt: iso(-30 * DAY)}));
        case 'fleet': return coll('fleet');
        case 'schedule': return calendar();
        case 'bookings': return state.bookings.map(b => ({_id: b.id,
          bookingNumber: b.bookingNumber, state: b.state, version: b.version,
          pickupAt: b.pickupAt, pickup: b.pickupLabel, drop: b.dropLabel, duePaise: b.duePaise,
          partnerName: operatorName(b.partner), partner: b.partner, createdAt: b.events[0]?.createdAt || b.pickupAt}));
        case 'events': return state.bookings.flatMap(b => (b.events || []).map(e =>
          ({_id: oid(b.id + e.sequence), booking: b.id, type: e.type, createdAt: e.createdAt})));
        case 'assignments': return state.bookings.filter(b => b.driverId).map(b => ({_id: oid('asg-' + b.id),
          booking: b.id, driver: b.driverId, status: b.assignmentState,
          state: b.assignmentState, createdAt: b.pickupAt}));
        case 'ledger': return ledger();
        case 'support': return coll('cases').filter(c => c.kind === 'support');
        case 'safety': return coll('cases').filter(c => c.kind === 'safety');
        case 'jobs': return [{_id: '65f000000000000000001252', kind: 'notification',
          status: 'queued', state: 'queued', version: 1, createdAt: iso(-3600000)}];
        case 'audit': return [...coll('audit').reverse(), {_id: '65f000000000000000001253', action: 'settings_published',
          actor: ADMIN_ID, createdAt: iso(-DAY)}];
        case 'denials': return [{_id: '65f000000000000000001254', code: 'FORBIDDEN',
          actor: CUSTOMER_ID, createdAt: iso(-DAY)}];
        case 'privacy': return [{_id: '65f000000000000000001255', user: CUSTOMER_ID,
          status: 'active', consent: true, createdAt: iso(-DAY)}];
        case 'staff': return [ADMIN_ID, ADMIN2_ID].map(id => ({_id: id === ADMIN_ID ? '65f000000000000000001256' : oid('staff-2'), user: id,
          scopes: STAFF_SCOPES, version: 1, createdAt: iso(-30 * DAY), ...(ops.patch['staff:' + id] || {})}));
        case 'branches': return coll('branches');
        case 'members': return [
          ...coll('team').map(m => ({_id: m._id, roles: ['driver'], status: m.status,
            branch: m.branch, version: m.version, createdAt: iso(-30 * DAY)})),
          {_id: '65f000000000000000001213', roles: ['dispatcher'], status: 'active',
           branch: BRANCH_ID, version: 1, createdAt: iso(-20 * DAY)}];
        case 'notices': return coll('notifications');
        case 'documents': return coll('docReviews');
        case 'duplicates': return [];
        case 'health': return [{_id: 'preview-api', status: 'ok', demo: true, createdAt: iso(0)}];
        case 'reconcile': return [{_id: '65f000000000000000001257', state: 'completed',
          booking: BOOKING_ID, amountPaise: 4500, createdAt: iso(-3 * DAY)}];
        default: return [];
      }
    };
    if (method === 'GET' && seg.length === 1) {
      if (seg[0] === 'overview') {
        const count = (rows, key) => Object.entries(rows.reduce((n, r) => ({...n, [r[key]]: (n[r[key]] || 0) + 1}), {}))
          .map(([_id, total]) => ({_id, total}));
        const sum = kind => Math.abs(ledger().filter(r => r.kind === kind).reduce((n, r) => n + r.amountPaise, 0));
        const open = coll('cases').filter(c => c.status !== 'resolved'), reviews = Object.values(state.reviews);
        return send(200, {demo: true, metrics: [
          count(Object.values(ACCOUNTS), 'role'), count(coll('fleet'), 'vehicleStatus'), count(state.bookings, 'state'),
          [{_id: 'commission', total: sum('commission')}, {_id: 'earnings', total: sum('earnings')}],
          count(open, 'status'), [{_id: 'queued', total: 1}], count(reviews, 'status'), count(coll('fleet'), 'adminApproval'),
          [{_id: 'settlement_due', total: coll('settlements').reduce((n, x) => n + (x.outstandingPaise || 0), 0)}],
        ]});
      }
      let rows = adminRows(seg[0]);
      if (query.id) rows = rows.filter(r => rowId(r) === query.id);
      if (query.state) rows = rows.filter(r =>
        [r.state, r.status, r.adminApproval, r.vehicleStatus, r.partnerStatus].includes(query.state.trim().toLowerCase()));
      if (query.partner) rows = rows.filter(r => r.partner === query.partner);
      if (query.related) rows = rows.filter(r =>
        r.booking === query.related || r.resourceId === query.related);
      if (query.from) rows = rows.filter(r => r.createdAt >= query.from);
      if (query.to) rows = rows.filter(r => r.createdAt && r.createdAt.slice(0, 10) <= query.to);
      if (query.search) rows = rows.filter(r =>
        JSON.stringify(r).toLowerCase().includes(String(query.search).toLowerCase()));
      if (seg[0] === 'ledger' && query.csv) return sendCsv(rows, 'ledger.csv');
      return send(200, pageOf(rows));
    }
    if (method === 'POST') {
      // Row actions: /control/<name>/<id>[/decision], staff, exceptions, reconcile.
      const collFor = {branches: 'branches', members: 'team', support: 'cases', safety: 'cases'};
      if (seg[0] === 'staff' && seg[1]) {
        patchRow('staff', seg[1], {scopes: body.scopes || []});
        return send(200, {ok: true, demo: true, user: seg[1], scopes: body.scopes || []},
          stateCookies());
      }
      if (seg[0] === 'reconcile' && seg[1]) {
        return send(200, {ok: true, demo: true, id: seg[1]}, stateCookies());
      }
      const name = collFor[seg[0]];
      if (name && seg[1]) {
        const patch = {...body};
        delete patch.reason;
        if (body.action && seg[2] === 'decision' && body.action !== 'rename') patch.status = body.action === 'archive' ? 'archived' : body.action;
        if (seg[0] === 'branches' && body.branchCode) patch.name = body.branchCode;
        delete patch.action;
        const row = patchRow(name, seg[1], patch);
        return send(200, {...row, ok: true, demo: true}, stateCookies());
      }
      return send(200, {ok: true, demo: true}, stateCookies());
    }
    return send(404, {code: 'NOT_FOUND'});
  }

  // ---- booking flow --------------------------------------------------------
  if (path === '/quotes' && method === 'POST') {
    if (!needUser()) return;
    const open = market(body.pickupAt);
    const vehicle = body.vehicleId ? open.find(v => v._id === body.vehicleId) : open[0];
    if (!vehicle) return send(409, {code: 'UNAVAILABLE'});
    const journey = normalizeJourney({...body, pickupAt: body.pickupAt || iso(3600000)});
    delete journey.vehicleId;
    const p = price(vehicle, journey);
    const quote = {id: oid(randomUUID()), journey, vehicleId: vehicle._id, totalPaise: p.totalPaise,
      breakdown: p.breakdown, legs: p.legs, meters: p.meters, seconds: p.seconds,
      demo: true, fareLabel: p.fareLabel, fareBasis: p.fareBasis,
      fromLocation: journey.fromLocation, toLocation: journey.toLocation,
      cashEnabled: true, confirmation: 'instant',
      expiresAt: iso(900000),
      cancellation: cancellationTiers(p.totalPaise)};
    state.quotes[quote.id] = quote;
    return send(200, quote, stateCookies());
  }
  if (path === '/holds' && method === 'POST') {
    if (!needUser()) return;
    const hold = {id: oid(randomUUID()), quoteId: body.quoteId, expiresAt: iso(600000)};
    state.holds[hold.id] = hold;
    return send(200, hold, stateCookies());
  }
  if (path === '/bookings' && method === 'POST') {
    if (!needUser()) return;
    const hold = state.holds[body.holdId];
    const quote = hold && state.quotes[hold.quoteId];
    if (!quote) return send(409, {code: 'HOLD_EXPIRED'});
    const vehicle = cars().find(v => v._id === quote.vehicleId);
    if (!vehicle) return send(409, {code: 'UNAVAILABLE'});
    // Confirmed at once; the partner then offers it to a driver.
    const number = Math.max(...state.bookings.map(b => Number(b.bookingNumber.slice(3)) || 0)) + 1;
    const booking = makeBooking({id: oid(randomUUID()), number: 'TZ-' + String(number).padStart(4, '0'), customer: user.id,
      vehicle, partner: vehicle.partner, branch: vehicle.branch, quote, state: 'confirmed'});
    const details = Object.fromEntries(['passengerName', 'passengerPhone', 'instructions', 'requirements', 'notes', 'name', 'phone']
      .filter(k => typeof body[k] === 'string' && body[k].trim()).map(k => [k, body[k].trim().slice(0, 300)]));
    if (Object.keys(details).length) booking.passenger = {name: details.passengerName || details.name || user.firstName + ' ' + user.lastName,
      phone: details.passengerPhone || details.phone || user.phone, ...details};
    state.bookings.unshift(booking);
    return send(200, present(booking), stateCookies());
  }
  if (path === '/bookings' && method === 'GET') {
    if (!needUser()) return;
    const states = String(query.state || '').split(',').filter(Boolean);
    const items = trips().filter(b => !states.length || states.includes(b.state)).map(present);
    return send(200, {items, nextCursor: null});
  }
  const bookingMatch = path.match(/^\/bookings\/([a-f0-9]{24})(\/.*)?$/);
  if (bookingMatch) {
    if (!needUser()) return;
    const booking = trips().find(b => b.id === bookingMatch[1]);
    if (!booking) return send(404, {code: 'NOT_FOUND'});
    const sub = bookingMatch[2] || '';
    if (method === 'GET' && !sub) return send(200, present(booking));
    // Free with 6 hours or more notice, then 10% of the fare up to Rs 100.
    const cancelFee = () => user.role !== 'customer' || booking.state === 'requested' ||
      Date.parse(booking.pickupAt) - Date.now() >= 6 * HOUR ? 0 : Math.min(10000, Math.round(booking.duePaise * 0.1));
    if (sub === '/cancellation-preview') {
      return send(200, {feePaise: cancelFee(), refundPaise: Math.max(0, (booking.onlinePaidPaise || 0) - cancelFee()), version: booking.version});
    }
    if (sub === '/cancellation-review' && method === 'POST') {
      const existing = coll('cancelReviews').find(r =>
        r.booking === booking.id && r.kind === (body.kind || 'no_show'));
      if (existing) return send(200, {id: existing._id, status: existing.status, replayed: true});
      const row = addRow('cancelReviews', {booking: booking.id, customer: CUSTOMER_ID,
        partner: booking.partner, kind: body.kind || 'no_show', status: 'pending',
        feePaise: 0, documentedArrival: !!body.documentedArrival,
        arrivedAt: body.arrivedAt || null, contactAttempted: !!body.contactAttempted,
        validReason: !!body.validReason, exemption: body.exemption || null,
        requestedBy: user.id, decidedBy: null, decisionReason: null,
        history: [{status: 'pending', actor: user.id, reason: body.reason || '', at: iso(0)}]});
      return send(200, {id: row._id, status: row.status, demo: true}, stateCookies());
    }
    if (method === 'POST') {
      const key = sub.slice(1);
      if (key === 'start' && String(body.pin || '') !== String(booking.pin || '1234')) {
        return send(200, {denied: true, demo: true});
      }
      const propose = (kind, patch) => { booking.proposal = {id: oid(randomUUID()), kind, reason: body.reason || '', deltaPaise: 0,
        vehicle: booking.vehicle, pickupAt: booking.pickupAt, expiresAt: iso(900000), ...patch}; };
      const before = ['requested', 'confirmed', 'assigned', 'arrived'];
      // action: [who may do it, from which states, what it changes]
      const transitions = {
        accept: ['partner', ['requested'], () => { booking.state = 'confirmed'; }],
        reject: ['partner', ['requested'], () => { booking.state = 'rejected'; }],
        assign: ['partner', ['confirmed', 'assigned'], () => { booking.state = 'assigned';
          booking.assignmentState = 'offered'; booking.driverId = body.driverId; booking.deadline = iso(HOUR / 2); }],
        replacements: ['partner', ['confirmed', 'assigned'], () => propose('replacement', {vehicle: body.vehicleId})],
        changes: ['partner customer', ['confirmed', 'assigned'], () => propose('reschedule', {pickupAt: body.pickupAt || booking.pickupAt, returnAt: body.returnAt})],
        approve: ['customer', ['confirmed', 'assigned'], () => { const p = booking.proposal; if (!p) return;
          const car = cars().find(v => v._id === p.vehicle);
          booking.vehicle = p.vehicle; if (car) booking.bookedVehicle = {vehicleName: car.vehicleName};
          booking.pickupAt = p.pickupAt; booking.quote.journey.pickupAt = p.pickupAt;
          if (p.returnAt) booking.quote.journey.returnAt = p.returnAt;
          delete booking.proposal; }],
        decline: ['customer', ['confirmed', 'assigned'], () => { delete booking.proposal; }],
        cancel: ['partner customer admin', before, () => { const fee = cancelFee();
          booking.state = 'cancelled'; booking.cancellationFeePaise = fee; delete booking.proposal;
          if (booking.onlinePaidPaise > fee) for (const a of state.payments) {
            if (a.bookingId === booking.id && a.status === 'paid') a.refundApproved = true;
          } }],
        'driver-accept': ['driver', ['assigned'], () => { booking.assignmentState = 'accepted'; }],
        'driver-decline': ['driver', ['assigned'], () => { booking.state = 'confirmed'; booking.assignmentState = null; booking.driverId = null; }],
        arrive: ['driver', ['assigned'], () => { booking.state = 'arrived'; booking.arrivedAt = iso(0); }],
        start: ['driver', ['arrived'], () => { booking.state = 'in_progress'; }],
        drop: ['driver', ['in_progress'], () => { booking.state = 'dropped'; }],
        cash: ['driver', ['dropped'], () => { booking.reportedCash = Number(body.amountPaise || 0); }],
        'acknowledge-cash': ['customer', ['arrived', 'dropped'], () => { booking.collectedPaise = booking.reportedCash || 0;
          if (paidPaise(booking) >= booking.duePaise) booking.paymentStatus = 'paid'; }],
        complete: ['driver partner admin', ['dropped'], () => { booking.state = 'completed'; booking.completedAt = iso(0); }],
      };
      const step = transitions[key];
      if (!step) return send(404, {code: 'NOT_FOUND'});
      if (!step[0].split(' ').includes(user.role)) return send(403, {code: 'FORBIDDEN'});
      if (!step[1].includes(booking.state) || (key === 'arrive' && booking.assignmentState !== 'accepted') ||
          (key.startsWith('driver-') && booking.assignmentState !== 'offered')) return send(409, {code: 'ILLEGAL_STATE'});
      step[2]();
      booking.version = (booking.version || 1) + 1;
      booking.events.push({sequence: booking.events.length + 1,
        type: 'booking_' + key.replaceAll('-', '_'), createdAt: iso(0)});
      return send(200, present(booking), stateCookies());
    }
    return send(404, {code: 'NOT_FOUND'});
  }
  if (path.startsWith('/me/holds/')) return send(404, {code: 'NOT_FOUND'});

  // ---- demo payments -------------------------------------------------------
  if (path === '/payments/config') return send(200, {mode: 'demo', configured: true,
    label: 'Test payment — no real money'});
  const payMatch = path.match(/^\/payments\/bookings\/([a-f0-9]{24})(\/order|\/refund)?$/);
  if (payMatch) {
    if (!needUser()) return;
    const booking = trips().find(b => b.id === payMatch[1]);
    if (!booking) return send(404, {code: 'NOT_FOUND'});
    const advancePaise = Math.round(booking.duePaise * 0.2);
    const attempts = state.payments.filter(p => p.bookingId === booking.id);
    if (method === 'GET') return send(200, {duePaise: booking.duePaise, advancePaise,
      balancePaise: booking.duePaise - advancePaise, onlinePaidPaise: booking.onlinePaidPaise || 0,
      advancePaidPaise: booking.advancePaidPaise || 0, attempts});
    if (payMatch[2] === '/order') {
      const kind = body.kind === 'balance' ? 'balance' : 'advance';
      if (kind === 'advance' && booking.advancePaidPaise) {
        return send(200, {alreadyPaid: true, attempt: attempts.find(a => a.kind === 'advance' && a.status === 'paid')});
      }
      const attempt = {id: oid(randomUUID()), bookingId: booking.id, kind,
        amountPaise: kind === 'advance' ? advancePaise : booking.duePaise - paidPaise(booking),
        status: 'created', demo: true, orderId: 'demo_order_' + randomUUID().slice(0, 12)};
      state.payments.push(attempt);
      return send(200, {attempt}, stateCookies());
    }
    if (payMatch[2] === '/refund') {
      const paid = attempts.filter(a => a.refundApproved).at(-1);
      if (paid) { delete paid.refundApproved; paid.status = 'refund_initiated'; paid.refundId = 'demo_rfnd_' + randomUUID().slice(0, 12); }
      return send(200, {ok: true, demo: true}, stateCookies());
    }
  }
  if (path === '/payments/demo/complete' && method === 'POST') {
    if (!needUser()) return;
    const attempt = state.payments.find(p => p.orderId === body.orderId);
    if (!attempt) return send(404, {code: 'NOT_FOUND'});
    attempt.status = body.outcome === 'success' ? 'paid' : body.outcome === 'failure' ? 'failed' : 'cancelled';
    if (attempt.status === 'paid') {
      const booking = state.bookings.find(b => b.id === attempt.bookingId);
      if (booking) {
        booking.onlinePaidPaise = (booking.onlinePaidPaise || 0) + attempt.amountPaise;
        if (attempt.kind === 'advance') booking.advancePaidPaise = attempt.amountPaise;
        booking.paymentStatus = paidPaise(booking) >= booking.duePaise ? 'paid' : 'advance_paid';
        booking.events.push({sequence: booking.events.length + 1, type: 'test_payment_paid', createdAt: iso(0)});
      }
    }
    return send(200, {attempt}, stateCookies());
  }

  // ---- misc customer surfaces (honest empty demo states) -------------------
  if (path === '/me/preferences') return send(200, method === 'POST' ? {ok: true} : {inApp: true, email: true, sms: true, channels: {email: false, sms: false}, promotions: false});
  if (path === '/me/saved') {
    if (method === 'POST') {
      const same = x => x.kind === body.kind && (body.target ? x.target === body.target : JSON.stringify(x.places) === JSON.stringify(body.places));
      state.saved = state.saved.filter(x => x._id !== body.itemId && !same(x));
      state.saved.unshift({_id: body.itemId || oid(randomUUID()), kind: body.kind, target: body.target, places: body.places,
        label: String(body.label || body.kind || '').slice(0, 60)});
      state.saved = state.saved.slice(0, 12);
      return send(200, {ok: true}, stateCookies());
    }
    const rows = state.saved.map(x => ({...x, item: x.target ? discover(x.kind, x.target) : undefined}));
    return send(200, {rows, more: false, items: rows, saved: rows, places: [], favourites: []});
  }
  if (/^\/me\/saved\/.+\/remove$/.test(path)) {
    state.saved = state.saved.filter(s => !path.includes(s._id));
    return send(200, {ok: true}, stateCookies());
  }
  // Same response shapes as server/v2/customer.js.
  if (path === '/me/records') {
    if (!needUser()) return;
    const rows = trips().filter(b => (!query.state || b.state === query.state) &&
      (!query.search || b.bookingNumber.startsWith(String(query.search).toUpperCase())));
    if (query.csv) return sendCsv(rows.map(b => ({booking: b.bookingNumber, status: b.state, pickupAt: b.pickupAt, from: b.pickupLabel,
      to: b.dropLabel, duePaise: b.duePaise, cashPaise: b.collectedPaise || 0, onlinePaise: b.onlinePaidPaise || 0})), 'bookings.csv');
    return send(200, {rows: rows.map(present), more: false, items: rows.map(present), nextCursor: null});
  }
  if (path === '/shared-trip' && method === 'POST') {
    const [id, share] = Object.entries(state.shares).find(([, x]) => x.token === body.token && Date.parse(x.expiresAt) > Date.now()) || [];
    const b = state.bookings.find(x => x.id === id);
    return b ? send(200, {state: b.state, pickupAt: b.pickupAt, expiresAt: share.expiresAt}) : send(404, {code: 'NOT_FOUND'});
  }
  const tripAction = path.match(/^\/me\/trips\/([a-f0-9]{24})\/(share|review)$/);
  if (tripAction && method === 'POST') {
    if (!needUser()) return;
    const b = trips().find(x => x.id === tripAction[1]);
    if (!b) return send(404, {code: 'NOT_FOUND'});
    if (tripAction[2] === 'review') {
      if (b.state !== 'completed') return send(409, {code: 'NOT_COMPLETED'});
      state.reviews[b.id] = {rating: Math.min(5, Math.max(1, Number(body.rating) || 5)), body: String(body.body || '').slice(0, 300),
        status: 'pending', version: 1, createdAt: iso(0)};
      return send(200, {status: 'pending'}, stateCookies());
    }
    if (body.revoke) { delete state.shares[b.id]; return send(200, {revoked: true}, stateCookies()); }
    const share = {token: createHash('sha256').update(randomUUID()).digest('hex').slice(0, 32),
      expiresAt: iso(Math.min(1440, Math.max(1, Number(body.minutes) || 60)) * 60000)};
    state.shares[b.id] = share;
    return send(200, share, stateCookies());
  }
  const tripMatch = path.match(/^\/me\/trips\/([a-f0-9]{24})(\/record)?$/);
  if (tripMatch && method === 'GET') {
    if (!needUser()) return;
    const b = trips().find(x => x.id === tripMatch[1]);
    if (!b) return send(404, {code: 'NOT_FOUND'});
    if (tripMatch[2]) return send(200, {document: 'Booking summary. Not a tax invoice or payment receipt.',
      booking: b.bookingNumber, status: b.state, currency: 'INR', journey: b.quote.journey, duePaise: b.duePaise});
    const share = state.shares[b.id];
    return send(200, {share: share && Date.parse(share.expiresAt) > Date.now() ? {expiresAt: share.expiresAt} : null,
      review: state.reviews[b.id] || null, passenger: b.passenger || null,
      cases: coll('cases').filter(c => c.booking === b.id && c.owner === user.id), casesMore: false, editSeconds: 0, demo: true});
  }
  const found = path.match(/^\/discover\/(vehicle|operator)\/([a-f0-9]{24})$/);
  if (found) {
    const item = discover(found[1], found[2]);
    if (!item) return send(404, {code: 'NOT_FOUND'});
    return send(200, {...item, rating: null, reviews: [], more: false, demo: true,
      fleet: found[1] === 'operator' ? market().filter(v => v.partner === found[2]).map(({_id, vehicleName, categoryKey}) => ({_id, vehicleName, categoryKey})) : [], fleetMore: false});
  }
  if (path.startsWith('/commands/')) return send(404, {code: 'NOT_FOUND'});
  if (method === 'GET') return send(200, {items: [], rows: [], nextCursor: null, demo: true});
  return send(200, {ok: true, demo: true});
}
