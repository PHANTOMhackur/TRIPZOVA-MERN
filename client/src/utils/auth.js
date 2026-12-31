export function getStoredUser() {
  try {
    const raw = localStorage.getItem('tripzovaUser');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getStoredToken() {
  return localStorage.getItem('tripzovaToken');
}

// B6: the single actor-state clearing path. Logout, the 401 interceptor,
// session-ended, and cross-tab storage sync all funnel here so no path can
// leave a stale token marker, tz.current, or journey/command keys behind.
export function clearActorState() {
  localStorage.removeItem('tripzovaToken');
  localStorage.removeItem('tripzovaUser');
  localStorage.removeItem('tz.current');
  for (const k of Object.keys(sessionStorage).filter(k => k.startsWith('tz.'))) {
    sessionStorage.removeItem(k);
  }
}

export function clearStoredAuth() {
  clearActorState();
}

export function roleHome(role) {
  if(role==='driver')return '/driver/'
  if (role === 'admin') return '/admin/';
  if (role === 'partner') return '/partner/';
  return '/';
}
