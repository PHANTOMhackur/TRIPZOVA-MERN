// SMTP sending, gated through the provider boundary (A4). Even if a caller
// forgets to check, these functions refuse (typed disabled result, no
// transport created) unless providers.gate() enables the mail kind.
const nodemailer = require('nodemailer');
const providers = require('./providers');

function hasSmtpConfig(e = process.env) {
  return Boolean(e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS);
}

function transport(e = process.env) {
  return nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: Number(e.SMTP_PORT || 587),
    secure: String(e.SMTP_SECURE || 'false') === 'true',
    auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
  });
}

async function sendPasswordResetEmail({ to, resetUrl, token }, e = process.env) {
  const verdict = providers.gate('mail-reset', e);
  if (verdict.status !== 'enabled') return { sent: false, ...verdict };
  if (!hasSmtpConfig(e)) return { sent: false, status: 'disabled', provider: 'mail-reset', reason: 'smtp-not-configured' };

  await transport(e).sendMail({
    from: e.SMTP_FROM || e.SMTP_USER,
    to,
    subject: 'Reset your TRIPZOVA password',
    text: `Use this link to reset your TRIPZOVA password: ${resetUrl}

Code: ${token}. This code expires in 15 minutes.`,
    html: `<p>Use the link below to reset your TRIPZOVA password.</p><p><a href="${resetUrl}">Reset password</a></p><p>Code: ${token}. This code expires in 15 minutes.</p>`,
  });

  return { sent: true, status: 'sent', provider: 'mail-reset' };
}

// Contact-form forwarding. Preserves the previous placeholder-config
// refusals (example.com host / your_* user) in addition to the gate.
async function sendContactEmail({ name, email, phone, subject, message }, e = process.env) {
  const verdict = providers.gate('mail-contact', e);
  if (verdict.status !== 'enabled') return { sent: false, ...verdict };
  if (!hasSmtpConfig(e) ||
    String(e.SMTP_HOST).includes('example.com') ||
    String(e.SMTP_USER).includes('your_')) {
    return { sent: false, status: 'disabled', provider: 'mail-contact', reason: 'smtp-not-configured' };
  }

  await transport(e).sendMail({
    from: e.SMTP_FROM || e.SMTP_USER,
    to: e.SUPPORT_EMAIL || 'tripzovasupport@gmail.com',
    replyTo: email,
    subject: `[TRIPZOVA Support] ${subject}`,
    text: `Name: ${name}\nEmail: ${email}\nPhone: ${phone || 'Not provided'}\n\n${message}`,
  });

  return { sent: true, status: 'sent', provider: 'mail-contact' };
}

module.exports = { sendPasswordResetEmail, sendContactEmail, hasSmtpConfig };
