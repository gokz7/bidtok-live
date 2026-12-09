// Razorpay (test mode) helpers. Keys come from env vars and never reach the browser except the public key id.
import crypto from 'node:crypto';
import { HttpError } from './auctions.js';

const keyId = () => process.env.RAZORPAY_KEY_ID || '';
const keySecret = () => process.env.RAZORPAY_KEY_SECRET || '';
const apiBase = () => process.env.RAZORPAY_API || 'https://api.razorpay.com';

export const razorpayEnabled = () => Boolean(keyId() && keySecret());
export const publicKeyId = keyId;

// Creates a Razorpay order for an amount in whole rupees (Razorpay wants paise).
export async function createRazorpayOrder(order) {
  let res;
  try {
    res = await fetch(apiBase() + '/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + Buffer.from(`${keyId()}:${keySecret()}`).toString('base64'),
      },
      body: JSON.stringify({ amount: order.price * 100, currency: 'INR', receipt: `bidtok_${order.id}` }),
    });
  } catch {
    throw new HttpError(502, 'Could not reach Razorpay');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new HttpError(502, data?.error?.description || 'Razorpay rejected the order');
  return data.id;
}

// Razorpay signs "order_id|payment_id" with your key secret (HMAC SHA256).
export function verifySignature(orderId, paymentId, signature) {
  const expected = crypto.createHmac('sha256', keySecret()).update(`${orderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Webhook: Razorpay signs the RAW request body with the webhook secret you set in its dashboard.
export function verifyWebhook(rawBody, signature, secret) {
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
