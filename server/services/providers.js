// Single provider-adapter boundary (A4).
//
// Every outbound provider call (contact mail, password-reset mail, MSG91
// OTP verification, photo upload) must pass through gate()/dispatch()
// here instead of ad-hoc checks in controllers. A disabled provider
// returns a typed result ({status:'disabled', provider, reason}) and the
// send callback is never invoked, so development/staging/test-without-
// fixtures perform zero outbound calls.
//
// Gate rules preserve the pre-existing disabled behaviour exactly:
//   mail-contact : live() && TRIPZOVA_ALLOW_MAIL=yes          (no test exemption)
//   mail-reset   : NODE_ENV=test || (live() && TRIPZOVA_ALLOW_MAIL=yes)
//   mail-code    : same rule as mail-reset (sign-up codes)
//   notify-push  : live() && VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY present
//   notify-mail  : same rule as mail-contact (booking emails)
//   notify-sms   : live() && TRIPZOVA_ALLOW_SMS=yes && MSG91_AUTHKEY and
//                  MSG91_BOOKING_TEMPLATE_ID present (booking texts)
//   otp          : (NODE_ENV=test || live()) && MSG91_AUTHKEY present;
//                  TRIPZOVA_ALLOW_OTP, if set, must be 'yes' (kill switch;
//                  not newly required, so live OTP is not silently broken)
//   upload       : (NODE_ENV=test || live()) && approved photo provider
//                  injected by the app (req.app.locals.approvedPhotoProvider,
//                  never set by server.js today, so uploads stay 503)
//   documents    : live() && TRIPZOVA_ALLOW_DOCUMENT_UPLOAD=yes && every EVIDENCE_*
//                  setting present (private documents, services/documents.js)
//   photos       : live() && TRIPZOVA_ALLOW_PHOTO_UPLOAD=yes && CLOUDINARY_*
//                  present (car photos, services/vehiclePhotos.js)
//
// No provider is enabled by this module; it only centralises the refusal.

const isolation = require('../config/isolation');

const PROVIDERS = ['mail-contact', 'mail-reset', 'mail-code', 'notify-mail', 'notify-sms', 'notify-push', 'otp', 'upload', 'documents', 'photos'];

function disabled(provider, reason) {
  return { status: 'disabled', provider, reason };
}

function gate(provider, e = process.env, opts = {}) {
  if (!PROVIDERS.includes(provider)) return disabled(provider, 'unknown-provider');
  const isTest = e.NODE_ENV === 'test';
  const isLive = isolation.live(e);
  switch (provider) {
    case 'mail-contact':
    case 'notify-mail':
      if (!isLive) return disabled(provider, 'not-live');
      if (e.TRIPZOVA_ALLOW_MAIL !== 'yes') return disabled(provider, 'mail-not-allowed');
      return { status: 'enabled', provider };
    case 'mail-reset':
    case 'mail-code':
      if (isTest) return { status: 'enabled', provider };
      if (!isLive) return disabled(provider, 'not-live');
      if (e.TRIPZOVA_ALLOW_MAIL !== 'yes') return disabled(provider, 'mail-not-allowed');
      return { status: 'enabled', provider };
    case 'notify-sms':
      if (!isLive) return disabled(provider, 'not-live');
      if (e.TRIPZOVA_ALLOW_SMS !== 'yes') return disabled(provider, 'sms-not-allowed');
      if (!e.MSG91_AUTHKEY || !e.MSG91_BOOKING_TEMPLATE_ID) return disabled(provider, 'sms-not-configured');
      return { status: 'enabled', provider };
    case 'notify-push':
      if (!isLive) return disabled(provider, 'not-live');
      if (!e.VAPID_PUBLIC_KEY || !e.VAPID_PRIVATE_KEY) return disabled(provider, 'push-not-configured');
      return { status: 'enabled', provider };
    case 'otp':
      if (!isTest && !isLive) return disabled(provider, 'not-live');
      if (e.TRIPZOVA_ALLOW_OTP !== undefined && e.TRIPZOVA_ALLOW_OTP !== 'yes') {
        return disabled(provider, 'otp-not-allowed');
      }
      if (!e.MSG91_AUTHKEY) return disabled(provider, 'otp-not-configured');
      return { status: 'enabled', provider };
    case 'upload':
      if (!opts.approvedPhotoProvider) return disabled(provider, 'upload-not-approved');
      if (!isTest && !isLive) return disabled(provider, 'not-live');
      return { status: 'enabled', provider };
    case 'documents':
      if (!isLive) return disabled(provider, 'not-live');
      if (e.TRIPZOVA_ALLOW_DOCUMENT_UPLOAD !== 'yes') return disabled(provider, 'documents-not-allowed');
      if (!e.EVIDENCE_S3_BUCKET || !e.EVIDENCE_S3_REGION || !e.EVIDENCE_S3_ACCESS_KEY_ID ||
        !e.EVIDENCE_S3_SECRET_ACCESS_KEY || !/^[1-9]\d{0,3}$/.test(e.EVIDENCE_RETENTION_DAYS || '') ||
        Number(e.EVIDENCE_RETENTION_DAYS) > 3650) return disabled(provider, 'documents-not-configured');
      return { status: 'enabled', provider };
    case 'photos':
      if (!isLive) return disabled(provider, 'not-live');
      if (e.TRIPZOVA_ALLOW_PHOTO_UPLOAD !== 'yes') return disabled(provider, 'photos-not-allowed');
      if (!e.CLOUDINARY_CLOUD_NAME || !e.CLOUDINARY_API_KEY || !e.CLOUDINARY_API_SECRET) {
        return disabled(provider, 'photos-not-configured');
      }
      return { status: 'enabled', provider };
    default:
      return disabled(provider, 'unknown-provider');
  }
}

function enabled(provider, e = process.env, opts = {}) {
  return gate(provider, e, opts).status === 'enabled';
}

// Run `send` only when the gate is enabled. Disabled => typed result and
// `send` is never called. Send failures are reported, not thrown, so
// callers can record a delivery state; pass {throwOnError:true} where the
// caller must see the original error.
async function dispatch(provider, send, e = process.env, opts = {}) {
  const verdict = gate(provider, e, opts);
  if (verdict.status !== 'enabled') return verdict;
  try {
    const result = await send();
    return { status: 'sent', provider, result };
  } catch (error) {
    if (opts.throwOnError) throw error;
    return { status: 'failed', provider, error };
  }
}

// MSG91 access-token verification. Returns the typed disabled result when
// gated off; otherwise {status:'sent', provider:'otp', ok, data} where
// `ok` mirrors the HTTP response and `data` is the parsed JSON body.
async function verifyOtpToken(token, e = process.env, fetchImpl = globalThis.fetch) {
  return dispatch('otp', async () => {
    const response = await fetchImpl('https://control.msg91.com/api/v5/widget/verifyAccessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ authkey: e.MSG91_AUTHKEY, 'access-token': token }),
    });
    if (!response.ok) return { ok: false, data: null };
    return { ok: true, data: await response.json() };
  }, e, { throwOnError: true });
}

module.exports = { gate, enabled, dispatch, verifyOtpToken, disabled, PROVIDERS };
