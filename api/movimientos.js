// Compras para revender (con su venta) y gastos. Cada uno deja su deuda con Daniel.
import { sb, log } from '../lib/db.js';
import { conSesion, puede, responder } from '../lib/auth.js';
import { calcularMov, partirCompra, pesos } from '../lib/calc.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const QUIEN = new Set(['Pintuley', 'David', 'Daniel']);
const hoyCO = () => new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);
const CAMPOS = ['fecha', 'concepto', 'cantidad', 'proveedor', 'costo', 'puso', 'cliente', 'venta', 'fecha_venta', 'cobro', 'forma_pago', 'credito_dias', 'cobrado_en', 'util_daniel', 'utilidad',
  'de', 'trabajo_id', 'daniel_debe', 'pintuley_debe', 'notas'];
const ETIQ = { fecha: 'Fecha', concepto: 'Qué', cantidad: 'Cantidad', proveedor: 'Se le compró a', costo: 'Costo', puso: 'Puso la plata', cliente: 'Cliente',
  venta: 'Venta', fecha_venta: 'Fecha de venta', cobro: 'Recibió la venta', forma_pago: 'Forma de pago', credito_dias: 'Crédito (días)', cobrado_en: 'Pagó el cliente', util_daniel: 'Ganancia de Daniel', utilidad: 'Utilidad', de: 'El gasto es de',
  trabajo_id: 'Instalación', daniel_debe: 'Daniel debe', pintuley_debe: 'Pintuley debe', notas: 'Notas' };
const DINERO = new Set(['costo', 'venta', 'util_daniel', 'utilidad', 'daniel_debe', 'pintuley_debe']);

function armar(b, tipo, partir = true) {
  const txt = k => String(b[k] ?? '').trim();
  const errores = [];
  if (!FECHA.test(txt('fecha'))) errores.push('Fecha inválida.');
  if (!txt('concepto')) errores.push(tipo === 'gasto' ? 'Escribe en qué fue el gasto.' : 'Escribe qué se compró.');
  const vendido = tipo === 'venta' && Number(b.venta) > 0;
  if (vendido && !FECHA.test(txt('fecha_venta'))) errores.push('Fecha de venta inválida.');
  const credito = vendido && Number(b.credito_dias) > 0 ? Math.round(Number(b.credito_dias)) : null;
  const cobro = vendido && QUIEN.has(b.cobro) ? b.cobro : null;
  // De contado la plata entra el día de la venta; a crédito, el día que el cliente paga.
  const cobrado_en = !cobro ? null : !credito ? txt('fecha_venta') : FECHA.test(txt('cobrado_en')) ? txt('cobrado_en') : hoyCO();
  // Venta de solo una parte de las unidades: esta fila queda con lo vendido y el resto pasa a inventario.
  const cant = Math.round(Number(b.cantidad) || 0), cv = Math.round(Number(b.cant_vendida) || 0);
  if (vendido && partir && cant > 0 && cv > cant) errores.push(`Solo hay ${cant} para vender.`);
  const parte = vendido && partir && tipo === 'venta' ? partirCompra(b.costo, cant, cv) : null;
  const costoFila = parte ? parte.costoVendido : b.costo;
  const c = calcularMov({ tipo, costo: costoFila, puso: b.puso, venta: vendido ? b.venta : null, cobro, credito_dias: credito, util_daniel: b.util_daniel, de: b.de });
  errores.push(...c.errores);
  const fila = {
    tipo, fecha: txt('fecha'), concepto: txt('concepto'), costo: c.costo, puso: b.puso, notas: txt('notas') || null,
    daniel_debe: c.daniel_debe, pintuley_debe: c.pintuley_debe,
    cantidad: tipo === 'venta' && cant > 0 ? (parte ? parte.vendidas : cant) : null,
    proveedor: tipo === 'venta' ? txt('proveedor') || null : null,
    cliente: vendido ? txt('cliente') || null : null,
    venta: vendido ? Math.round(Number(b.venta)) : null,
    fecha_venta: vendido ? txt('fecha_venta') : null,
    cobro, credito_dias: credito, cobrado_en,
    forma_pago: vendido && !credito && ['Transferencia', 'Efectivo'].includes(b.forma_pago) ? b.forma_pago : null,
    util_daniel: c.util_daniel, utilidad: c.utilidad,
    de: tipo === 'gasto' ? (['Pintuley', 'Daniel', 'Mitad'].includes(b.de) ? b.de : 'Pintuley') : null,
    trabajo_id: tipo === 'gasto' && Number(b.trabajo_id) > 0 ? Number(b.trabajo_id) : null,
  };
  let resto = null;
  if (parte) {
    const r = calcularMov({ tipo, costo: parte.costoResto, puso: b.puso });
    resto = { tipo, fecha: fila.fecha, concepto: fila.concepto, cantidad: parte.resto, proveedor: fila.proveedor, costo: r.costo, puso: b.puso,
      daniel_debe: r.daniel_debe, pintuley_debe: r.pintuley_debe, notas: fila.notas };
  }
  return { fila, errores, resto };
}

const mostrar = (k, v) => v === null || v === undefined || v === '' ? '—' : DINERO.has(k) ? pesos(v) : String(v);
function diff(antes, despues) {
  return CAMPOS.filter(k => JSON.stringify(antes[k] ?? null) !== JSON.stringify(despues[k] ?? null))
    .map(k => ({ campo: ETIQ[k], antes: mostrar(k, antes[k]), despues: mostrar(k, despues[k]) }));
}

export default conSesion(async (req, res, u) => {
  const sistema = req.method === 'PATCH' && req.body?.accion === 'sistema';
  if (!puede(u, 'registrar') && !(sistema && puede(u, 'facturar'))) return responder(res, 403, { error: 'No tienes permiso.' });
  const id = Number(req.query.id) || null;

  if (req.method === 'POST') {
    const tipo = req.body?.tipo === 'gasto' ? 'gasto' : 'venta';
    const { fila, errores, resto } = armar(req.body || {}, tipo);
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    let [m] = await sb('movimientos', { method: 'POST', prefer: 'return=representation', body: { ...fila, creado_por: u.nombre } });
    await log('movimientos', m.id, tipo === 'gasto' ? 'registró un gasto' : 'registró una compra', u.nombre, null, null);
    if (resto) {
      [m] = await sb(`movimientos?id=eq.${m.id}`, { method: 'PATCH', prefer: 'return=representation', body: { compra_grupo: m.id } });
      const [r] = await sb('movimientos', { method: 'POST', prefer: 'return=representation', body: { ...resto, compra_grupo: m.id, creado_por: u.nombre } });
      await log('movimientos', r.id, `quedó en inventario (${resto.cantidad} de la misma compra)`, u.nombre, null, null);
    }
    return responder(res, 200, { movimiento: m });
  }

  if (!id) return responder(res, 400, { error: 'Falta el id.' });
  const [antes] = await sb(`movimientos?id=eq.${id}&borrado=eq.false`);
  if (!antes) return responder(res, 404, { error: 'No existe o ya fue borrado.' });

  if (req.method === 'PUT') {
    // Solo se puede partir una compra que todavía no tiene venta.
    const { fila, errores, resto } = armar(req.body || {}, antes.tipo, antes.tipo === 'venta' && !antes.venta);
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    const cambios = diff(antes, fila);
    if (!cambios.length) return responder(res, 200, { movimiento: antes, cambios });
    if (resto) {
      const grupo = antes.compra_grupo || antes.id;
      fila.compra_grupo = grupo;
      const [r] = await sb('movimientos', { method: 'POST', prefer: 'return=representation', body: { ...resto, compra_grupo: grupo,
        num_compra: antes.num_compra, compra_sis_por: antes.compra_sis_por, compra_sis_en: antes.compra_sis_en, creado_por: u.nombre } });
      await log('movimientos', r.id, `quedó en inventario (${resto.cantidad} de la misma compra)`, u.nombre, null, null);
    }
    const [m] = await sb(`movimientos?id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation',
      body: { ...fila, actualizado_por: u.nombre, actualizado_en: new Date().toISOString() } });
    const accion = antes.tipo === 'venta' && !antes.venta && fila.venta ? 'registró la venta' : 'corrigió';
    await log('movimientos', id, accion, u.nombre, cambios, req.body?.motivo);
    return responder(res, 200, { movimiento: m, cambios });
  }

  // El cliente pagó una venta a crédito: entra la plata y se recalcula la deuda.
  if (req.method === 'PATCH' && req.body?.accion === 'cobro') {
    if (antes.tipo !== 'venta' || !antes.venta || antes.cobrado_en) return responder(res, 400, { error: 'Esa venta no tiene nada por cobrar.' });
    if (!QUIEN.has(req.body.a)) return responder(res, 400, { error: 'Toca a quién le entró la plata.' });
    if (!FECHA.test(String(req.body.fecha || ''))) return responder(res, 400, { error: 'Fecha inválida.' });
    const { fila, errores } = armar({ ...antes, cobro: req.body.a, cobrado_en: req.body.fecha }, 'venta');
    if (errores.length) return responder(res, 400, { error: errores.join(' ') });
    const cambios = diff(antes, fila);
    const [m] = await sb(`movimientos?id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation',
      body: { ...fila, actualizado_por: u.nombre, actualizado_en: new Date().toISOString() } });
    await log('movimientos', id, 'registró el pago del cliente', u.nombre, cambios, null);
    return responder(res, 200, { movimiento: m });
  }

  // Sistema Pintuley: el número que da el sistema al meter la compra (o el gasto) y la venta.
  if (req.method === 'PATCH' && req.body?.accion === 'sistema') {
    if (!puede(u, 'facturar')) return responder(res, 403, { error: 'No tienes permiso.' });
    const campo = req.body.campo === 'venta' ? 'venta' : 'compra';
    const num = String(req.body.numero || '').trim().slice(0, 40);
    if (!num) return responder(res, 400, { error: 'Escribe el número.' });
    if (campo === 'venta' && (antes.tipo !== 'venta' || !antes.venta)) return responder(res, 400, { error: 'Todavía no se ha vendido.' });
    const k = campo === 'venta' ? 'num_venta' : 'num_compra';
    const nombre = antes.tipo === 'gasto' ? 'N° de gasto' : campo === 'venta' ? 'N° de venta' : 'N° de compra';
    // El N° de compra es uno solo para toda la compra, aunque se haya vendido por partes.
    const filtro = campo === 'compra' && antes.compra_grupo ? `compra_grupo=eq.${antes.compra_grupo}` : `id=eq.${id}`;
    const ms = await sb(`movimientos?${filtro}`, { method: 'PATCH', prefer: 'return=representation',
      body: { [k]: num, [`${campo}_sis_por`]: u.nombre, [`${campo}_sis_en`]: new Date().toISOString() } });
    const m = ms.find(x => x.id === id) || ms[0];
    await log('movimientos', id, `metió al sistema Pintuley (${nombre})`, u.nombre, [{ campo: nombre, antes: antes[k] || '', despues: num }], null);
    return responder(res, 200, { movimiento: m });
  }

  if (req.method === 'DELETE') {
    await sb(`movimientos?id=eq.${id}`, { method: 'PATCH', body: { borrado: true } });
    await log('movimientos', id, 'borró', u.nombre, [{ campo: ETIQ.concepto, antes: antes.concepto, despues: 'borrado' }], req.query.motivo);
    return responder(res, 200, { ok: true });
  }
  responder(res, 405, { error: 'Método no permitido' });
});
