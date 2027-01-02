import {renew} from './customer/api'
import {asleep,wake,resume} from './wake.js'
import {clearActorState} from './utils/auth'
import ReactDOM from 'react-dom/client';
import './styles/brand.css'
import App from './App.jsx';
import '@fontsource-variable/inter';
import './styles/tripzova-global.css';
import './styles/experience.css';
import './styles/controls.css';
import './motion.js';
import { AuthProvider } from './context/AuthContext.jsx';

// After an update the old page files are gone. Load the new version once,
// instead of leaving the visitor on a page that cannot open.
window.addEventListener('vite:preloadError', event => {
  try {
    const last = Number(sessionStorage.getItem('tz.reloaded')) || 0;
    if (Date.now() - last < 60000) return;
    sessionStorage.setItem('tz.reloaded', String(Date.now()));
  } catch { return; }
  event.preventDefault();
  location.reload();
});

// Rotate the HttpOnly session while a signed-in legacy page remains open.
setInterval(() => {
  if (localStorage.getItem('tripzovaToken') === 'cookie' && !document.hidden) {
    renew().catch(e => {
      if (e.response?.status === 401) {
        clearActorState();
        window.dispatchEvent(new Event('session-ended'));
      }
    });
  }
}, 10 * 60 * 1000);

// A2 boot gate: fail closed with a distinct, honest state for each failure
// mode. The app never renders against a legacy-mode or mismatched API.
const EXPECTED_API_VERSION = 2;
function bootFailure(message) {
  // The inline route loader covers the viewport until the app mounts;
  // a boot failure must dismiss it or the message is never visible.
  document.getElementById('tripzova-route-loader')?.remove();
  document.body.removeAttribute('aria-busy');
  const root = document.getElementById('root');
  root.style.cssText = "font-family:'Inter Variable',Inter,system-ui,sans-serif;color:#172033;max-width:560px;margin:15vh auto;padding:24px;line-height:1.6";
  const text = document.createElement('p');
  text.setAttribute('role', 'alert');
  text.textContent = message;
  const retry = document.createElement('button');
  retry.textContent = 'Reload to retry';
  retry.style.cssText = 'min-height:54px;padding:14px 20px;border:0;border-radius:15px;background:#065A53;color:#fff;font:inherit;font-weight:700;cursor:pointer';
  retry.onclick = () => location.reload();
  root.replaceChildren(text, retry);
}
async function boot(){
  resume();
  let caps;
  try {
    const response = await fetch('/api/v2/capabilities', {cache:'no-store'});
    if (asleep(response.status, response.headers.get('content-type')) && wake()) return;
    if (!response.ok) throw Error('unavailable');
    caps = await response.json();
  } catch {
    bootFailure('Booking service unavailable. The service could not be reached.');
    return;
  }
  if (caps.apiVersion !== EXPECTED_API_VERSION) {
    bootFailure('Booking service version mismatch. This app version is not compatible with the service; please update or reload.');
    return;
  }
  if (caps.inventoryMode !== 'v2' || !caps.inventory) {
    bootFailure('Booking is not available yet. The service is running in legacy mode and online booking is disabled.');
    return;
  }
  // Set only by the preview API, whose cars and prices are samples.
  if (caps.demo) document.documentElement.dataset.preview = 'true';
  ReactDOM.createRoot(document.getElementById('root')).render(
    <AuthProvider>
      <App />
    </AuthProvider>,
  );
}
boot().catch(()=>bootFailure('Booking service unavailable.'))
