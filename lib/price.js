// price and discount fields shared by courses, lectures and reviews (whole pounds)
export function priceFields(fd) {
  const price = Math.max(0, Math.round(Number(fd.get('price')) || 0));
  const raw = String(fd.get('discount_price') ?? '').trim();
  const dp = raw === '' ? null : Math.max(0, Math.round(Number(raw) || 0));
  const discount_on = fd.get('discount_on') === 'on' && dp !== null && dp < price;
  return { price, discount_on, discount_price: dp };
}

// what the student pays now, or 0
export const nowPrice = (x) => {
  const p = Number(x?.price) || 0;
  if (!p) return 0;
  return x.discount_on && x.discount_price != null && Number(x.discount_price) < p ? Number(x.discount_price) : p;
};
