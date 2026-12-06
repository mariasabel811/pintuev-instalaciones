import { rpc } from '../lib/db.js';
import { conSesion, responder } from '../lib/auth.js';

export default conSesion(async (req, res, u) => {
  if (req.method !== 'POST') return responder(res, 405, { error: 'Método no permitido' });
  const { actual, nueva } = req.body || {};
  if (!/^\d{6}$/.test(String(nueva || ''))) return responder(res, 400, { error: 'La clave nueva debe tener 6 números.' });
  const ok = await rpc('cambiar_pin', { p_nombre: u.nombre, p_actual: String(actual || ''), p_nuevo: String(nueva) });
  if (!ok) return responder(res, 400, { error: 'La clave actual no es correcta.' });
  responder(res, 200, { ok: true });
});
