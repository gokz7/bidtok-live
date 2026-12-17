// Delivery addresses (India): up to 10 per user, one default.
import { db, tx } from './db.js';
import { HttpError } from './auctions.js';

const MAX = 10;
const shape = (r) => ({ id: r.id, name: r.name, phone: r.phone, line1: r.line1, line2: r.line2 || '', city: r.city, state: r.state, pincode: r.pincode, isDefault: !!r.is_default });

export async function listAddresses(userId) {
  return (await db.all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', userId)).map(shape);
}

function clean(b) {
  const f = {
    name: String(b?.name || '').trim(), phone: String(b?.phone || '').replace(/[\s-]/g, '').replace(/^(\+91|91)(?=\d{10}$)/, ''),
    line1: String(b?.line1 || '').trim(), line2: String(b?.line2 || '').trim(),
    city: String(b?.city || '').trim(), state: String(b?.state || '').trim(), pincode: String(b?.pincode || '').trim(),
  };
  if (f.name.length < 2 || f.name.length > 60) throw new HttpError(400, 'Enter the full name (2 to 60 characters)');
  if (b?.kind !== 'return' && !/^[6-9]\d{9}$/.test(f.phone)) throw new HttpError(400, 'Enter a valid 10-digit mobile number');
  if (!/^[1-9]\d{5}$/.test(f.pincode)) throw new HttpError(400, 'Enter a valid 6-digit PIN code');
  if (f.line1.length < 5 || f.line1.length > 120) throw new HttpError(400, 'Enter the house, street and area (5 to 120 characters)');
  if (f.line2.length > 120) throw new HttpError(400, 'Landmark is too long');
  if (f.city.length < 2 || f.city.length > 40) throw new HttpError(400, 'Enter the city');
  if (f.state.length < 2 || f.state.length > 40) throw new HttpError(400, 'Enter the state');
  return f;
}

export function addAddress(userId, body) {
  const f = clean(body);
  return tx(async (t) => {
    const n = Number((await t.get('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?', userId)).n);
    if (n >= MAX) throw new HttpError(409, `You can save up to ${MAX} addresses`);
    const makeDefault = n === 0 || body?.isDefault === true;
    if (makeDefault) await t.run('UPDATE addresses SET is_default = FALSE WHERE user_id = ?', userId);
    const id = await t.insert(
      'INSERT INTO addresses (user_id, name, phone, line1, line2, city, state, pincode, is_default, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      userId, f.name, f.phone, f.line1, f.line2 || null, f.city, f.state, f.pincode, makeDefault, Date.now()
    );
    return shape(await t.get('SELECT * FROM addresses WHERE id = ?', id));
  });
}

export function setDefault(userId, id) {
  return tx(async (t) => {
    const a = await t.get('SELECT id FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE', id, userId);
    if (!a) throw new HttpError(404, 'Address not found');
    await t.run('UPDATE addresses SET is_default = (id = ?) WHERE user_id = ?', id, userId);
    return { ok: true };
  });
}

export function deleteAddress(userId, id) {
  return tx(async (t) => {
    const a = await t.get('SELECT is_default FROM addresses WHERE id = ? AND user_id = ? FOR UPDATE', id, userId);
    if (!a) throw new HttpError(404, 'Address not found');
    await t.run('DELETE FROM addresses WHERE id = ?', id);
    if (a.is_default) { // promote the newest remaining one
      const next = await t.get('SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1', userId);
      if (next) await t.run('UPDATE addresses SET is_default = TRUE WHERE id = ?', next.id);
    }
    return { ok: true };
  });
}

// Where an order will be delivered: the address the buyer picked, else their default. Saved on the order as a snapshot.
export async function deliveryFor(userId, addressId) {
  const list = await listAddresses(userId);
  const pick = addressId ? list.find((a) => a.id === Number(addressId)) : list.find((a) => a.isDefault) || list[0];
  if (addressId && !pick) throw new HttpError(400, 'That delivery address was not found');
  if (!pick) throw new HttpError(400, 'Add a delivery address first');
  return pick;
}
