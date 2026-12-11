// Cruzar cuentas con Daniel: deja saldados todos los renglones pendientes (de los dos lados)
// y registra UN solo pago entre cuentas por la diferencia.
import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';
import { estadoCuenta, pesos } from '../lib/calc.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const lista = ids => `in.(${ids.join(',')})`;

export default conSesion(async (req, res, u) => {
  if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso.' });

  if (req.method === 'POST') {
    const b = req.body || {};
    if (!FECHA.test(b.fecha || '')) return responder(res, 400, { error: 'Fecha inválida.' });
    const [trabajos, movimientos, cuadres] = await Promise.all([
      sb('trabajos?borrado=eq.false'), sb('movimientos?borrado=eq.false'), sb('cuadres?borrado=eq.false')]);
    const e = estadoCuenta({ trabajos, movimientos, cuadres });
    if (!e.lineas.length) return responder(res, 400, { error: 'No hay nada pendiente por cruzar.' });
    // La pantalla muestra el neto antes de confirmar: si cambió entre tanto, se avisa y no se cruza.
    if (b.neto !== undefined && Math.round(Number(b.neto)) !== e.neto) return responder(res, 409, { error: 'Las cuentas cambiaron mientras tanto. Revisa el nuevo saldo y vuelve a intentar.' });

    const [cruce] = await sb('cruces', { method: 'POST', prefer: 'return=representation', body: {
      fecha: b.fecha, quien_paga: e.quien_paga, monto: e.monto, lineas: e.lineas.length, nota: String(b.nota || '').trim() || null, creado_por: u.nombre } });
    let cuadreId = null;
    if (e.monto > 0) {
      const [c] = await sb('cuadres', { method: 'POST', prefer: 'return=representation', body: {
        fecha: b.fecha, quien_paga: e.quien_paga, monto: e.monto, cruce_id: cruce.id, creado_por: u.nombre,
        nota: `Cruce de cuentas #${cruce.id}` } });
      cuadreId = c.id;
      await sb(`cruces?id=eq.${cruce.id}`, { method: 'PATCH', body: { cuadre_id: cuadreId } });
    }
    for (const [tipo, tabla] of [['trabajo', 'trabajos'], ['movimiento', 'movimientos'], ['cuadre', 'cuadres']]) {
      const ids = [...new Set(e.lineas.filter(l => l.tipo === tipo).map(l => l.id))];
      if (ids.length) await sb(`${tabla}?id=${lista(ids)}`, { method: 'PATCH', body: { cruce_id: cruce.id } });
    }
    await log('cruces', cruce.id, 'cruzó cuentas con Daniel', u.nombre, [
      { campo: 'Renglones saldados', antes: '', despues: String(e.lineas.length) },
      { campo: 'Daniel debía', antes: '', despues: pesos(e.daniel) }, { campo: 'Pintuley debía', antes: '', despues: pesos(e.pintuley) },
      { campo: 'Pago por la diferencia', antes: '', despues: e.monto ? `${e.quien_paga === 'Daniel' ? 'Daniel → Pintuley' : 'Pintuley → Daniel'} ${pesos(e.monto)}` : 'ninguno (quedaron iguales)' }], null);
    return responder(res, 200, { cruce: { ...cruce, cuadre_id: cuadreId } });
  }

  if (req.method === 'DELETE') {
    const id = Number(req.query.id);
    const [c] = await sb(`cruces?id=eq.${id}&borrado=eq.false`);
    if (!c) return responder(res, 404, { error: 'No existe.' });
    if (c.cuadre_id) await sb(`cuadres?id=eq.${c.cuadre_id}`, { method: 'PATCH', body: { borrado: true } });
    for (const tabla of ['trabajos', 'movimientos', 'cuadres']) await sb(`${tabla}?cruce_id=eq.${id}`, { method: 'PATCH', body: { cruce_id: null } });
    await sb(`cruces?id=eq.${id}`, { method: 'PATCH', body: { borrado: true } });
    await log('cruces', id, 'deshizo el cruce de cuentas', u.nombre, [{ campo: 'Cruce', antes: `${c.lineas} renglones saldados`, despues: 'deshecho' }], req.query.motivo);
    return responder(res, 200, { ok: true });
  }
  responder(res, 405, { error: 'Método no permitido' });
});
