import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';
import { calcular, pesos } from '../lib/calc.js';

const CAMPOS = ['fecha', 'cliente', 'ubicacion', 'tipo', 'trabajo', 'valor_total', 'pct_utilidad', 'utilidad', 'parte_daniel',
  'pagos', 'saldo_cliente', 'deuda_tipo', 'daniel_debe', 'pintuley_debe', 'deuda_nota', 'notas'];
const ETIQ = { fecha: 'Fecha', cliente: 'Cliente', ubicacion: 'Barrio/ciudad', tipo: 'Tipo de trabajo', trabajo: 'Detalle', valor_total: 'Valor total',
  pct_utilidad: '% utilidad', utilidad: 'Utilidad', parte_daniel: 'Parte de Daniel', pagos: 'Pagos', saldo_cliente: 'Saldo del cliente',
  deuda_tipo: 'Tipo de deuda', daniel_debe: 'Daniel debe', pintuley_debe: 'Pintuley debe', deuda_nota: 'Nota de deuda', notas: 'Notas', estado: 'Estado' };
const DINERO = new Set(['valor_total', 'utilidad', 'parte_daniel', 'saldo_cliente', 'daniel_debe', 'pintuley_debe']);
const QUIEN = new Set(['Daniel', 'Pintuley', 'David']);

function armar(b) {
  const txt = k => String(b[k] ?? '').trim();
  const errores = [];
  for (const k of ['fecha', 'cliente', 'ubicacion', 'tipo']) if (!txt(k)) errores.push(`Falta: ${ETIQ[k]}.`);
  if (txt('fecha') && !/^\d{4}-\d{2}-\d{2}$/.test(txt('fecha'))) errores.push('Fecha inválida.');
  const pagos = Array.isArray(b.pagos) ? b.pagos : [];
  if (pagos.some(p => !QUIEN.has(p.a))) errores.push('Cada pago debe decir si entró a Daniel, Pintuley o David.');
  const c = calcular({ valor_total: b.valor_total, pagos, saldo_cliente: b.saldo_cliente, deuda_manual: b.deuda_manual });
  errores.push(...c.errores);
  const fila = {
    fecha: txt('fecha'), cliente: txt('cliente'), ubicacion: txt('ubicacion'), tipo: txt('tipo'), trabajo: txt('trabajo'),
    valor_total: c.valor_total, pct_utilidad: c.pct_utilidad, utilidad: c.utilidad, parte_daniel: c.parte_daniel,
    pagos: c.pagos, saldo_cliente: c.saldo_cliente, deuda_tipo: c.deuda_tipo,
    daniel_debe: c.daniel_debe, pintuley_debe: c.pintuley_debe,
    deuda_nota: c.deuda_tipo === 'auto' ? null : (txt('deuda_nota') || null),
    notas: txt('notas') || null,
  };
  return { fila, errores };
}

const mostrar = (k, v) => k === 'pagos' ? (v || []).map(p => `${p.a} ${pesos(p.monto)}`).join(' + ')
  : DINERO.has(k) ? pesos(v) : (v ?? '—');

function diff(antes, despues) {
  const out = [];
  for (const k of [...CAMPOS, 'estado']) {
    if (!(k in despues)) continue;
    if (JSON.stringify(antes[k] ?? null) !== JSON.stringify(despues[k] ?? null)) {
      out.push({ campo: ETIQ[k], antes: String(mostrar(k, antes[k])), despues: String(mostrar(k, despues[k])) });
    }
  }
  return out;
}

export default conSesion(async (req, res, u) => {
  const id = Number(req.query.id) || null;
  const ahora = new Date().toISOString();

  if (req.method === 'POST') {
    if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para registrar.' });
    const { fila, errores } = armar(req.body || {});
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    const [t] = await sb('trabajos', { method: 'POST', body: { ...fila, creado_por: u.nombre }, prefer: 'return=representation' });
    await log('trabajos', t.id, 'creó', u.nombre, null, null);
    return responder(res, 200, { trabajo: t });
  }

  if (!id) return responder(res, 400, { error: 'Falta el id.' });
  const [antes] = await sb(`trabajos?id=eq.${id}&borrado=eq.false`);
  if (!antes) return responder(res, 404, { error: 'Ese trabajo no existe o ya fue borrado.' });

  if (req.method === 'PUT') {
    if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para corregir.' });
    const { fila, errores } = armar(req.body || {});
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    const cambios = diff(antes, fila);
    if (!cambios.length) return responder(res, 200, { trabajo: antes, cambios });
    const [t] = await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { ...fila, actualizado_por: u.nombre, actualizado_en: ahora }, prefer: 'return=representation' });
    await log('trabajos', id, 'corrigió', u.nombre, cambios, req.body?.motivo);
    return responder(res, 200, { trabajo: t, cambios });
  }

  if (req.method === 'PATCH') { // estado de facturación
    if (!puede(u, 'facturar')) return responder(res, 403, { error: 'Solo Juan marca la facturación.' });
    const estado = req.body?.estado === 'facturado' ? 'facturado' : 'pendiente';
    const [t] = await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { estado, actualizado_por: u.nombre, actualizado_en: ahora }, prefer: 'return=representation' });
    await log('trabajos', id, estado === 'facturado' ? 'marcó facturado' : 'marcó pendiente de facturar', u.nombre, diff(antes, { estado }), null);
    return responder(res, 200, { trabajo: t });
  }

  if (req.method === 'DELETE') {
    if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para borrar.' });
    await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { borrado: true, actualizado_por: u.nombre, actualizado_en: ahora } });
    await log('trabajos', id, 'borró', u.nombre, [{ campo: 'Trabajo', antes: `${antes.cliente} · ${pesos(antes.valor_total)}`, despues: 'borrado' }], req.query.motivo);
    return responder(res, 200, { ok: true });
  }

  responder(res, 405, { error: 'Método no permitido' });
});
