// Pagos entre Daniel y Pintuley para saldar la cuenta.
import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';
import { pesos } from '../lib/calc.js';

export default conSesion(async (req, res, u) => {
  if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso.' });
  if (req.method === 'POST') {
    const b = req.body || {};
    const monto = Math.round(Number(b.monto) || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '')) return responder(res, 400, { error: 'Fecha inválida.' });
    if (!['Daniel', 'Pintuley'].includes(b.quien_paga)) return responder(res, 400, { error: 'Indica quién pagó.' });
    if (monto <= 0) return responder(res, 400, { error: 'El monto debe ser mayor que cero.' });
    const [c] = await sb('cuadres', { method: 'POST', prefer: 'return=representation',
      body: { fecha: b.fecha, quien_paga: b.quien_paga, monto, nota: (b.nota || '').trim() || null, creado_por: u.nombre } });
    await log('cuadres', c.id, 'registró pago entre cuentas', u.nombre,
      [{ campo: 'Pago', antes: '', despues: `${b.quien_paga === 'Daniel' ? 'Daniel → Pintuley' : 'Pintuley → Daniel'} ${pesos(monto)}` }], null);
    return responder(res, 200, { cuadre: c });
  }
  if (req.method === 'DELETE') {
    const id = Number(req.query.id);
    const [c] = await sb(`cuadres?id=eq.${id}&borrado=eq.false`);
    if (!c) return responder(res, 404, { error: 'No existe.' });
    if (c.cruce_id) return responder(res, 400, { error: 'Este pago es parte de un cruce de cuentas. Para borrarlo, deshaz el cruce.' });
    await sb(`cuadres?id=eq.${id}`, { method: 'PATCH', body: { borrado: true } });
    await log('cuadres', id, 'borró pago entre cuentas', u.nombre,
      [{ campo: 'Pago', antes: `${c.quien_paga} ${pesos(c.monto)}`, despues: 'borrado' }], req.query.motivo);
    return responder(res, 200, { ok: true });
  }
  responder(res, 405, { error: 'Método no permitido' });
});
