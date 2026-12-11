import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';
import { calcular, pesos, pagoTxt } from '../lib/calc.js';

const CAMPOS = ['fecha', 'fecha_limite', 'hora', 'cliente', 'ubicacion', 'tipo', 'trabajo', 'valor_total', 'pct_utilidad', 'utilidad', 'parte_daniel', 'utilidad_manual',
  'pagos', 'saldo_cliente', 'credito_dias', 'deuda_tipo', 'daniel_debe', 'pintuley_debe', 'deuda_nota', 'notas'];
const ETIQ = { fecha: 'Fecha', fecha_limite: 'Plazo máximo', hora: 'Hora', cliente: 'Cliente', ubicacion: 'Barrio/ciudad', tipo: 'Tipo de trabajo', trabajo: 'Detalle', valor_total: 'Valor total',
  pct_utilidad: '% utilidad', utilidad: 'Utilidad', parte_daniel: 'Parte de Daniel', utilidad_manual: 'Utilidad manual', pagos: 'Pagos', saldo_cliente: 'Saldo del cliente', credito_dias: 'Crédito (días)',
  deuda_tipo: 'Tipo de deuda', daniel_debe: 'Daniel debe', pintuley_debe: 'Pintuley debe', deuda_nota: 'Nota de deuda', notas: 'Notas', estado: 'Estado',
  etapa: 'Etapa', fecha_programada: 'Fecha programada', factura_num: 'Factura Pintuley', num_compra_daniel: 'N° compra a Daniel', cargado_en: 'Cuadrado con Daniel' };
const ETAPA = { aprobado: '25% Aprobado', instalado: '50% Instalado', facturado: '75% Facturado', cargado: '100% Cargado' };
const hoyCO = () => new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const MOTIVOS = ['Cliente', 'Daniel', 'David', 'Materiales', 'Clima', 'Otro'];
const DINERO = new Set(['valor_total', 'utilidad', 'parte_daniel', 'saldo_cliente', 'daniel_debe', 'pintuley_debe']);
const QUIEN = new Set(['Daniel', 'Pintuley', 'David']);

const hora = b => /^\d{2}:\d{2}$/.test(String(b.hora || '')) ? b.hora : null;
// Plazo máximo para trabajos de varios días: solo si es después de la fecha en que empieza.
const limite = b => FECHA.test(String(b.fecha_limite || '')) && b.fecha_limite > String(b.fecha || '') ? b.fecha_limite : null;
export const masDias = (iso, n) => new Date(new Date(iso + 'T12:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
export const duracion = t => t.fecha_limite ? Math.round((new Date(t.fecha_limite) - new Date(t.fecha)) / 864e5) : 0;

function armar(b, etapa = 'instalado') {
  const txt = k => String(b[k] ?? '').trim();
  const errores = [];
  if (etapa === 'aprobado') return armarAprobado(b, txt, errores);
  for (const k of ['fecha', 'cliente', 'ubicacion', 'tipo']) if (!txt(k)) errores.push(`Falta: ${ETIQ[k]}.`);
  if (txt('fecha') && !/^\d{4}-\d{2}-\d{2}$/.test(txt('fecha'))) errores.push('Fecha inválida.');
  const pagos = Array.isArray(b.pagos) ? b.pagos : [];
  if (pagos.some(p => !QUIEN.has(p.a))) errores.push('Cada pago debe decir si entró a Daniel, Pintuley o David.');
  const c = calcular({ valor_total: b.valor_total, pagos, saldo_cliente: b.saldo_cliente, deuda_manual: b.deuda_manual, parte_daniel_manual: b.parte_daniel_manual });
  errores.push(...c.errores);
  const fila = {
    fecha: txt('fecha'), fecha_limite: limite(b), hora: hora(b), cliente: txt('cliente'), ubicacion: txt('ubicacion'), tipo: txt('tipo'), trabajo: txt('trabajo'),
    valor_total: c.valor_total, pct_utilidad: c.pct_utilidad, utilidad: c.utilidad, parte_daniel: c.parte_daniel, utilidad_manual: c.utilidad_manual,
    pagos: c.pagos, saldo_cliente: c.saldo_cliente, deuda_tipo: c.deuda_tipo,
    credito_dias: c.saldo_cliente > 0 && Number(b.credito_dias) > 0 ? Math.round(Number(b.credito_dias)) : null,
    daniel_debe: c.daniel_debe, pintuley_debe: c.pintuley_debe,
    deuda_nota: c.deuda_tipo === 'auto' ? null : (txt('deuda_nota') || null),
    notas: txt('notas') || null,
  };
  return { fila, errores };
}

// Trabajo aprobado (por hacer): cliente, tipo, valor y fecha en que toca ir. Todavía sin pagos ni deuda.
function armarAprobado(b, txt, errores) {
  for (const k of ['fecha', 'cliente', 'ubicacion', 'tipo']) if (!txt(k)) errores.push(`Falta: ${ETIQ[k]}.`);
  if (txt('fecha') && !FECHA.test(txt('fecha'))) errores.push('Fecha inválida.');
  const c = calcular({ valor_total: b.valor_total, pagos: [], saldo_cliente: b.valor_total, parte_daniel_manual: b.parte_daniel_manual });
  if (c.valor_total <= 0) errores.push('Escribe el valor cotizado.');
  if (c.utilidad_manual) errores.push(...c.errores.filter(e => e.includes('Daniel no puede')));
  const fila = {
    fecha: txt('fecha'), fecha_limite: limite(b), hora: hora(b), fecha_programada: txt('fecha') || null, cliente: txt('cliente'), ubicacion: txt('ubicacion'), tipo: txt('tipo'), trabajo: txt('trabajo'),
    valor_total: c.valor_total, pct_utilidad: c.pct_utilidad, utilidad: c.utilidad, parte_daniel: c.parte_daniel, utilidad_manual: c.utilidad_manual,
    pagos: [], saldo_cliente: 0, deuda_tipo: 'por_definir', daniel_debe: 0, pintuley_debe: 0, deuda_nota: null,
    notas: txt('notas') || null,
  };
  return { fila, errores };
}

const mostrar = (k, v) => k === 'pagos' ? (v || []).map(pagoTxt).join(' + ')
  : DINERO.has(k) ? pesos(v) : k === 'etapa' ? (ETAPA[v] || v) : k === 'utilidad_manual' ? (v ? 'Sí' : 'No') : (v ?? '—');

function diff(antes, despues) {
  const out = [];
  for (const k of [...CAMPOS, 'estado', 'etapa', 'fecha_programada', 'factura_num', 'num_compra_daniel', 'cargado_en']) {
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
    const etapa = req.body?.etapa === 'aprobado' ? 'aprobado' : 'instalado';
    const { fila, errores } = armar(req.body || {}, etapa);
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    const [t] = await sb('trabajos', { method: 'POST', body: { ...fila, etapa, ...(etapa === 'aprobado' ? { aprobado_en: hoyCO() } : {}), creado_por: u.nombre }, prefer: 'return=representation' });
    await log('trabajos', t.id, etapa === 'aprobado' ? 'creó (25% aprobado, por hacer)' : 'creó', u.nombre, null, null);
    return responder(res, 200, { trabajo: t });
  }

  if (!id) return responder(res, 400, { error: 'Falta el id.' });
  const [antes] = await sb(`trabajos?id=eq.${id}&borrado=eq.false`);
  if (!antes) return responder(res, 404, { error: 'Ese trabajo no existe o ya fue borrado.' });

  if (req.method === 'PUT') {
    if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para corregir.' });
    // Un trabajo aprobado se corrige como aprobado, o pasa a instalado cuando ya se hizo.
    const pasa = antes.etapa === 'aprobado' && req.body?.etapa === 'instalado';
    const { fila, errores } = armar(req.body || {}, antes.etapa === 'aprobado' && !pasa ? 'aprobado' : 'instalado');
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    if (pasa) fila.etapa = 'instalado';
    if (antes.etapa === 'aprobado' && !pasa) fila.pagos = antes.pagos || []; // los abonos se manejan con "+ Abono"
    if (antes.etapa === 'aprobado' && !pasa) delete fila.fecha; // la fecha se cambia con "Cambiar fecha" (pide el motivo)
    if (antes.etapa === 'aprobado' && !pasa) delete fila.fecha_programada;
    const plata = ['valor_total', 'pagos', 'saldo_cliente', 'daniel_debe', 'pintuley_debe'].some(k => JSON.stringify(antes[k]) !== JSON.stringify(fila[k]));
    if (plata && antes.etapa === 'facturado') return responder(res, 400, { error: 'Ya está facturado. Para cambiar valores o pagos, primero quita la factura.' });
    if (plata && antes.cruce_id) return responder(res, 400, { error: 'Ya está saldado en un cruce de cuentas. Para cambiar valores o pagos, primero deshaz el cruce (Cuadres).' });
    if (plata && antes.etapa === 'cargado') return responder(res, 400, { error: 'Ya está cuadrado con Daniel. Para cambiar valores o pagos, primero deshaz el cuadre.' });
    const cambios = diff(antes, fila);
    if (!cambios.length) return responder(res, 200, { trabajo: antes, cambios });
    const [t] = await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { ...fila, actualizado_por: u.nombre, actualizado_en: ahora }, prefer: 'return=representation' });
    await log('trabajos', id, fila.etapa === 'instalado' && antes.etapa === 'aprobado' ? 'marcó instalado (50%)' : 'corrigió', u.nombre, cambios, req.body?.motivo);
    return responder(res, 200, { trabajo: t, cambios });
  }

  if (req.method === 'PATCH') { // pasos de la batería
    const acc = req.body?.accion;
    const cambiar = async (body, accion, motivo) => {
      const [t] = await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { ...body, actualizado_por: u.nombre, actualizado_en: ahora }, prefer: 'return=representation' });
      await log('trabajos', id, accion, u.nombre, diff(antes, body), motivo || null);
      return responder(res, 200, { trabajo: t });
    };

    if (acc === 'reprogramar') {
      if (!puede(u, 'agenda')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.etapa !== 'aprobado') return responder(res, 400, { error: 'Solo se cambia la fecha de trabajos por hacer.' });
      const f = String(req.body?.fecha || ''), motivo = String(req.body?.motivo || ''), nota = String(req.body?.nota || '').trim() || null;
      if (!FECHA.test(f)) return responder(res, 400, { error: 'Fecha inválida.' });
      if (f === antes.fecha) return responder(res, 400, { error: 'Esa ya es la fecha.' });
      if (!MOTIVOS.includes(motivo)) return responder(res, 400, { error: 'Toca el motivo del cambio.' });
      await sb('reprogramaciones', { method: 'POST', body: { trabajo_id: id, fecha_antes: antes.fecha, fecha_nueva: f, motivo, nota, usuario: u.nombre } });
      return cambiar({ fecha: f, fecha_programada: f, ...(antes.fecha_limite ? { fecha_limite: masDias(f, duracion(antes)) } : {}) }, 'cambió la fecha', `Por: ${motivo}${nota ? ` · ${nota}` : ''}`);
    }
    if (acc === 'abono' || acc === 'quitarabono') {
      if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.etapa !== 'aprobado') return responder(res, 400, { error: 'Los abonos son para trabajos por hacer. Después se corrigen los pagos.' });
      const pagos = [...(antes.pagos || [])];
      if (acc === 'abono') {
        const monto = Math.round(Number(req.body?.monto) || 0), a = req.body?.a, f = String(req.body?.fecha || '');
        if (monto <= 0) return responder(res, 400, { error: 'Escribe el monto del abono.' });
        if (!QUIEN.has(a)) return responder(res, 400, { error: 'Indica a quién le entró el abono.' });
        if (!FECHA.test(f)) return responder(res, 400, { error: 'Fecha inválida.' });
        const ya = pagos.reduce((s, p) => s + Number(p.monto || 0), 0);
        if (ya + monto > antes.valor_total) return responder(res, 400, { error: `Con este abono se pasa del valor cotizado (${pesos(antes.valor_total)}). Ya van ${pesos(ya)}.` });
        const forma = req.body?.forma === 'Efectivo' ? 'Efectivo' : 'Transferencia', ref = String(req.body?.ref || '').trim().slice(0, 40);
        pagos.push({ monto, a, fecha: f, forma, ...(forma === 'Transferencia' && ref ? { ref } : {}) });
        return cambiar({ pagos }, `registró abono de ${pesos(monto)} a ${a}`);
      }
      const i = Number(req.body?.i);
      if (!(i >= 0 && i < pagos.length)) return responder(res, 400, { error: 'Ese abono no existe.' });
      const [quitado] = pagos.splice(i, 1);
      return cambiar({ pagos }, `quitó abono de ${pesos(quitado.monto)} a ${quitado.a}`, req.body?.motivo);
    }
    if (acc === 'cobro') { // el cliente pagó (todo o parte) lo que tenía pendiente o a crédito
      if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.cruce_id) return responder(res, 400, { error: 'Ya está saldado en un cruce de cuentas. Primero deshaz el cruce (Cuadres).' });
      if (!['instalado', 'facturado'].includes(antes.etapa)) return responder(res, 400, { error: antes.etapa === 'cargado' ? 'Ya está cuadrado con Daniel. Primero deshaz el cuadre.' : 'Ese trabajo todavía no está instalado.' });
      const monto = Math.round(Number(req.body?.monto) || 0), a = req.body?.a, f = String(req.body?.fecha || '');
      if (monto <= 0) return responder(res, 400, { error: 'Escribe cuánto pagó el cliente.' });
      if (monto > antes.saldo_cliente) return responder(res, 400, { error: `El cliente solo debe ${pesos(antes.saldo_cliente)}.` });
      if (!QUIEN.has(a)) return responder(res, 400, { error: 'Indica a quién le entró la plata.' });
      if (!FECHA.test(f)) return responder(res, 400, { error: 'Fecha inválida.' });
      const forma = req.body?.forma === 'Efectivo' ? 'Efectivo' : 'Transferencia', ref = String(req.body?.ref || '').trim().slice(0, 40);
      const pagos = [...(antes.pagos || []), { monto, a, fecha: f, forma, ...(forma === 'Transferencia' && ref ? { ref } : {}) }];
      const c = calcular({ valor_total: antes.valor_total, pagos, saldo_cliente: antes.saldo_cliente - monto,
        parte_daniel_manual: antes.utilidad_manual ? antes.parte_daniel : null,
        deuda_manual: antes.deuda_tipo === 'manual' ? { daniel_debe: antes.daniel_debe, pintuley_debe: antes.pintuley_debe } : null });
      if (c.errores.length) return responder(res, 400, { error: c.errores.join(' ') });
      return cambiar({ pagos: c.pagos, saldo_cliente: c.saldo_cliente, deuda_tipo: c.deuda_tipo, daniel_debe: c.daniel_debe, pintuley_debe: c.pintuley_debe,
        ...(c.deuda_tipo === 'auto' ? { deuda_nota: null } : {}) }, `registró pago del cliente de ${pesos(monto)} a ${a}`);
    }
    if (acc === 'facturar') {
      if (!puede(u, 'facturar')) return responder(res, 403, { error: 'No tienes permiso para facturar.' });
      if (antes.etapa !== 'instalado') return responder(res, 400, { error: 'Solo se factura un trabajo instalado (50%).' });
      const num = String(req.body?.factura_num || '').trim();
      if (!num) return responder(res, 400, { error: 'Escribe el número de factura.' });
      const compra = String(req.body?.num_compra_daniel || '').trim().slice(0, 40);
      return cambiar({ etapa: 'facturado', estado: 'facturado', factura_num: num, facturado_en: hoyCO(), facturado_por: u.nombre,
        ...(compra ? { num_compra_daniel: compra, compra_daniel_por: u.nombre, compra_daniel_en: ahora } : {}) }, 'facturó (75%)');
    }
    if (acc === 'compra_daniel') { // número que da el sistema de Pintuley al registrar la compra a Daniel
      if (!puede(u, 'facturar')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.etapa === 'aprobado') return responder(res, 400, { error: 'Primero tiene que estar instalado.' });
      const num = String(req.body?.numero || '').trim().slice(0, 40);
      if (!num) return responder(res, 400, { error: 'Escribe el número de la compra.' });
      return cambiar({ num_compra_daniel: num, compra_daniel_por: u.nombre, compra_daniel_en: ahora }, 'metió al sistema la compra a Daniel');
    }
    if (acc === 'quitarfactura') {
      if (!puede(u, 'facturar')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.etapa !== 'facturado') return responder(res, 400, { error: 'Ese trabajo no está en 75% facturado.' });
      return cambiar({ etapa: 'instalado', estado: 'pendiente', factura_num: null, facturado_en: null, facturado_por: null }, 'quitó la factura', req.body?.motivo);
    }
    if (acc === 'cargar') { // cuadrar este trabajo con Daniel: crea el pago entre cuentas
      if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.etapa !== 'facturado') return responder(res, 400, { error: 'Primero hay que facturarlo (75%).' });
      if (antes.deuda_tipo === 'por_definir') return responder(res, 400, { error: 'La deuda de este trabajo está por definir. Corrígelo primero.' });
      if (!antes.num_compra_daniel) return responder(res, 400, { error: 'Falta el N° de compra a Daniel del sistema Pintuley.' });
      const f = String(req.body?.fecha || '');
      if (!FECHA.test(f)) return responder(res, 400, { error: 'Fecha inválida.' });
      const quien = antes.daniel_debe > 0 ? 'Daniel' : antes.pintuley_debe > 0 ? 'Pintuley' : null;
      const monto = quien === 'Daniel' ? antes.daniel_debe : antes.pintuley_debe;
      if (quien && !antes.cruce_id) { // si ya se saldó en un cruce, no se vuelve a registrar el pago
        const [c] = await sb('cuadres', { method: 'POST', prefer: 'return=representation', body: {
          fecha: f, quien_paga: quien, monto, trabajo_id: id, creado_por: u.nombre,
          nota: `${quien === 'Daniel' ? 'Utilidad' : 'Parte de Daniel'} del trabajo de ${antes.cliente}` } });
        await log('cuadres', c.id, 'registró pago entre cuentas', u.nombre,
          [{ campo: 'Pago', antes: '', despues: `${quien === 'Daniel' ? 'Daniel → Pintuley' : 'Pintuley → Daniel'} ${pesos(monto)} (${antes.cliente})` }], null);
      }
      return cambiar({ etapa: 'cargado', cargado_en: f, cargado_por: u.nombre }, 'cuadró con Daniel (100%)');
    }
    if (acc === 'descargar') {
      if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso.' });
      if (antes.etapa !== 'cargado') return responder(res, 400, { error: 'Ese trabajo no está en 100%.' });
      const cs = await sb(`cuadres?trabajo_id=eq.${id}&borrado=eq.false`);
      for (const c of cs) {
        await sb(`cuadres?id=eq.${c.id}`, { method: 'PATCH', body: { borrado: true } });
        await log('cuadres', c.id, 'borró pago entre cuentas', u.nombre, [{ campo: 'Pago', antes: `${c.quien_paga} ${pesos(c.monto)}`, despues: 'borrado' }], 'Se deshizo el cuadre del trabajo');
      }
      return cambiar({ etapa: 'facturado', cargado_en: null, cargado_por: null }, 'deshizo el cuadre con Daniel', req.body?.motivo);
    }
    return responder(res, 400, { error: 'Acción desconocida.' });
  }

  if (req.method === 'DELETE') {
    if (!puede(u, 'registrar')) return responder(res, 403, { error: 'No tienes permiso para borrar.' });
    if (antes.cruce_id) return responder(res, 400, { error: 'Ya está saldado en un cruce de cuentas. Primero deshaz el cruce (Cuadres).' });
    await sb(`trabajos?id=eq.${id}`, { method: 'PATCH', body: { borrado: true, actualizado_por: u.nombre, actualizado_en: ahora } });
    await log('trabajos', id, 'borró', u.nombre, [{ campo: 'Trabajo', antes: `${antes.cliente} · ${pesos(antes.valor_total)}`, despues: 'borrado' }], req.query.motivo);
    return responder(res, 200, { ok: true });
  }

  responder(res, 405, { error: 'Método no permitido' });
});
