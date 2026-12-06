import { rpc } from '../lib/db.js';
import { firmar, responder } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido' });
  try {
    const celular = String(req.body?.celular || '').replace(/\D/g, '').slice(-10);
    const pin = String(req.body?.pin || '');
    if (celular.length !== 10 || !/^\d{6}$/.test(pin)) return responder(res, 400, { error: 'Escribe el celular (10 números) y la clave (6 números).' });
    const r = await rpc('verificar_pin', { p_celular: celular, p_pin: pin });
    if (!r?.length) return responder(res, 401, { error: 'Celular o clave incorrectos' });
    responder(res, 200, { token: firmar(r[0]), usuario: r[0] });
  } catch (e) {
    console.error(e);
    responder(res, 500, { error: e.message });
  }
}
