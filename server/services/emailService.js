// Email sending, gated through the provider boundary (A4). Even if a caller
// forgets to check, these functions refuse (typed disabled result, no
// transport created) unless providers.gate() enables the mail kind.
// BREVO_API_KEY sends over HTTPS, for hosts that block SMTP ports (Render's
// free plan does); otherwise SMTP_* is used.
const nodemailer = require('nodemailer');
const providers = require('./providers');

function hasSmtpConfig(e = process.env) {
  return Boolean(e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS);
}
// Values copied unchanged from .env.example are not configuration.
const placeholder = e => String(e.SMTP_HOST).includes('example.com') || String(e.SMTP_USER).includes('your_');
function mailConfigured(e = process.env) {
  return e.BREVO_API_KEY ? Boolean(e.SMTP_FROM) : hasSmtpConfig(e) && !placeholder(e);
}

function transport(e = process.env) {
  return nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: Number(e.SMTP_PORT || 587),
    secure: String(e.SMTP_SECURE || 'false') === 'true',
    auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  });
}

async function sendBrevo({ to, subject, text, html, replyTo, messageId }, e, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', accept: 'application/json', 'api-key': e.BREVO_API_KEY },
    body: JSON.stringify({
      sender: { name: 'TRIPZOVA', email: e.SMTP_FROM }, to: [{ email: to }], subject,
      textContent: text, ...(html && { htmlContent: html }), ...(replyTo && { replyTo: { email: replyTo } }),
      ...(messageId && { headers: { 'Idempotency-Key': messageId.replace(/[<>]/g, '') } }),
    }),
  });
  if (!response.ok) throw new Error('mail-rejected-' + response.status);
}

async function sendMail(kind, message, e = process.env, fetchImpl) {
  const verdict = providers.gate(kind, e);
  if (verdict.status !== 'enabled') return { sent: false, ...verdict };
  if (!e.BREVO_API_KEY && !hasSmtpConfig(e)) return { sent: false, status: 'disabled', provider: kind, reason: 'smtp-not-configured' };
  if (e.BREVO_API_KEY) await sendBrevo(message, e, fetchImpl);
  else await transport(e).sendMail({ from: e.SMTP_FROM || e.SMTP_USER, ...message });
  return { sent: true, status: 'sent', provider: kind };
}

const sendPasswordResetEmail = ({ to, resetUrl, token }, e = process.env) => sendMail('mail-reset', {
  to,
  subject: 'Reset your TRIPZOVA password',
  text: `Use this link to reset your TRIPZOVA password: ${resetUrl}

Code: ${token}. This code expires in 15 minutes.`,
  html: `<p>Use the link below to reset your TRIPZOVA password.</p><p><a href="${resetUrl}">Reset password</a></p><p>Code: ${token}. This code expires in 15 minutes.</p>`,
}, e);

async function sendContactEmail({ name, email, phone, subject, message }, e = process.env) {
  const verdict = providers.gate('mail-contact', e);
  if (verdict.status === 'enabled' && !mailConfigured(e))
    return { sent: false, status: 'disabled', provider: 'mail-contact', reason: 'smtp-not-configured' };
  return sendMail('mail-contact', {
    to: e.SUPPORT_EMAIL || 'tripzovasupport@gmail.com',
    replyTo: email,
    subject: `[TRIPZOVA Support] ${subject}`,
    text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone || 'Not provided'}\n\n${message}`,
  }, e);
}

module.exports = { sendMail, mailConfigured, sendPasswordResetEmail, sendContactEmail, hasSmtpConfig };
