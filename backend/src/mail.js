// Sends email over HTTPS (Brevo's API). Render's free tier blocks normal SMTP ports, HTTPS is never blocked.
// Needs BREVO_API_KEY and MAIL_FROM (an address you verified as a sender in Brevo). Without them, mail is "off".
const KEY = process.env.BREVO_API_KEY || '';
const FROM = process.env.MAIL_FROM || '';
const FROM_NAME = process.env.MAIL_FROM_NAME || 'BidTok.live';
const URL_ = process.env.BREVO_URL || 'https://api.brevo.com/v3/smtp/email'; // overridable so tests can use a fake server

export const mailEnabled = () => !!(KEY && FROM);

export async function sendMail({ to, subject, text, html }) {
  if (!mailEnabled()) throw new Error('Email is not configured');
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { 'api-key': KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: FROM_NAME, email: FROM }, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Mail provider answered ${res.status}`);
}

export const resetEmail = (name, code) => ({
  subject: `${code} is your BidTok.live code`,
  text: `Hi ${name},\n\nYour BidTok.live password reset code is ${code}. It expires in 10 minutes.\n\nIf you didn't ask for this, you can ignore this email. Your password has not changed.`,
  html: `<div style="font-family:system-ui,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#161823">
    <h2 style="margin:0 0 12px">Reset your password</h2>
    <p>Hi ${name.replace(/[<>&"]/g, '')}, use this code to reset your BidTok.live password:</p>
    <p style="font-size:34px;letter-spacing:8px;font-weight:800;margin:18px 0;color:#fe2c55">${code}</p>
    <p style="color:#75777e;font-size:13px">It expires in 10 minutes. If you didn't ask for this, ignore this email. Your password has not changed.</p></div>`,
});
