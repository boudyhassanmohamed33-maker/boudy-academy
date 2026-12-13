import 'server-only';
import crypto from 'node:crypto';

import { siteUrl, paymentsEnabled } from './site';

// Paymob is optional. It is on only when all its keys are set; otherwise students pay by
// Vodafone Cash / InstaPay and the teacher approves the transfer from the dashboard.
export const paymobEnabled = () => paymentsEnabled() && !!(process.env.PAYMOB_SECRET_KEY && process.env.PAYMOB_PUBLIC_KEY
  && process.env.PAYMOB_HMAC_SECRET && process.env.PAYMOB_INTEGRATION_IDS);

const base = () => (process.env.PAYMOB_BASE_URL || 'https://accept.paymob.com').replace(/\/$/, '');

export async function createIntention({ amountEGP, itemName, reference, customer }) {
  const ids = (process.env.PAYMOB_INTEGRATION_IDS || '').split(',').map((s) => parseInt(s.trim(), 10)).filter(Boolean);
  const cents = Math.round(Number(amountEGP) * 100);
  const [first, ...rest] = (customer.name || 'Student').trim().split(/\s+/);
  const site = siteUrl();
  const res = await fetch(`${base()}/v1/intention/`, {
    method: 'POST',
    headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: cents,
      currency: 'EGP',
      payment_methods: ids,
      items: [{ name: itemName.slice(0, 50), amount: cents, quantity: 1 }],
      billing_data: {
        first_name: first || 'Student', last_name: rest.join(' ') || 'Student',
        phone_number: customer.phone || 'NA', email: customer.email || 'NA',
      },
      special_reference: reference,
      notification_url: `${site}/api/paymob/webhook`,
      redirection_url: `${site}/pay/result`,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.client_secret) throw new Error('Paymob: ' + (data.detail || data.message || res.status));
  return {
    checkoutUrl: `https://eg.checkout.paymob.com/?publicKey=${encodeURIComponent(process.env.PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(data.client_secret)}`,
    orderId: data.intention_order_id,
  };
}

const HMAC_FIELDS = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id',
  'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
  'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success',
];

// Checks the signature Paymob sends with every "transaction processed" callback
export function verifyPaymobHmac(obj, receivedHmac) {
  if (!obj || !receivedHmac || !process.env.PAYMOB_HMAC_SECRET) return false;
  const get = (path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  const str = HMAC_FIELDS.map((f) => { const v = get(f); return v === undefined || v === null ? '' : String(v); }).join('');
  const mine = crypto.createHmac('sha512', process.env.PAYMOB_HMAC_SECRET).update(str).digest('hex');
  const a = Buffer.from(mine), b = Buffer.from(String(receivedHmac).toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
