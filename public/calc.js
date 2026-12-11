// Reglas de cuentas de Pintuley. Este mismo archivo lo usa el navegador (public/calc.js es una copia).
export const UMBRAL = 3000000;

export function pctUtilidad(total) {
  return total >= UMBRAL ? 10 : 15;
}

// Normaliza destinatario: David cuenta como Pintuley.
export function lado(a) {
  return a === 'Daniel' ? 'Daniel' : 'Pintuley';
}

/**
 * Calcula utilidad, parte de Daniel y deuda.
 * t = { valor_total, pagos:[{monto,a}], saldo_cliente, deuda_manual?: {daniel_debe, pintuley_debe, nota} }
 */
export function calcular(t) {
  const total = Math.round(Number(t.valor_total) || 0);
  // Utilidad manual: se escribe cuánto se le paga a Daniel y la utilidad es la diferencia.
  const pdm = t.parte_daniel_manual;
  const utilidad_manual = pdm !== null && pdm !== undefined && pdm !== '';
  const errores = [];
  let pct, utilidad, parte_daniel;
  if (utilidad_manual) {
    parte_daniel = Math.round(Number(pdm) || 0);
    utilidad = total - parte_daniel;
    pct = total > 0 ? Math.round((utilidad * 100) / total) : 0;
    if (parte_daniel < 0 || parte_daniel > total) errores.push('Lo que se le paga a Daniel no puede ser más que el valor total.');
  } else {
    pct = pctUtilidad(total);
    utilidad = Math.round((total * pct) / 100);
    parte_daniel = total - utilidad;
  }
  const pagos = (t.pagos || []).map(p => ({ monto: Math.round(Number(p.monto) || 0), a: p.a, ...(/^\d{4}-\d{2}-\d{2}$/.test(p.fecha || '') ? { fecha: p.fecha } : {}),
    ...(p.forma === 'Efectivo' ? { forma: 'Efectivo' } : p.forma === 'Banco' || p.forma === 'Transferencia' ? { forma: 'Transferencia' } : {}), ...((p.forma === 'Banco' || p.forma === 'Transferencia') && String(p.ref || '').trim() ? { ref: String(p.ref).trim().slice(0, 40) } : {}) }));
  const saldo = Math.round(Number(t.saldo_cliente) || 0);
  const pagado = pagos.reduce((s, p) => s + p.monto, 0);
  const lados = new Set(pagos.map(p => lado(p.a)));

  if (total <= 0) errores.push('El valor total debe ser mayor que cero.');
  if (pagos.some(p => p.monto <= 0)) errores.push('Cada pago debe tener un monto mayor que cero.');
  if (pagado + saldo !== total) {
    errores.push(`Los pagos (${pesos(pagado)}) más el saldo del cliente (${pesos(saldo)}) deben sumar el valor total (${pesos(total)}).`);
  }

  let daniel_debe = 0, pintuley_debe = 0, deuda_tipo;
  const simple = saldo === 0 && lados.size === 1;
  if (simple) {
    deuda_tipo = 'auto';
    if (lados.has('Daniel')) daniel_debe = utilidad; else pintuley_debe = parte_daniel;
  } else if (t.deuda_manual && (t.deuda_manual.daniel_debe != null || t.deuda_manual.pintuley_debe != null)) {
    deuda_tipo = 'manual';
    daniel_debe = Math.round(Number(t.deuda_manual.daniel_debe) || 0);
    pintuley_debe = Math.round(Number(t.deuda_manual.pintuley_debe) || 0);
  } else {
    deuda_tipo = 'por_definir';
  }
  return { valor_total: total, pct_utilidad: pct, utilidad, parte_daniel, utilidad_manual, pagos, saldo_cliente: saldo,
           daniel_debe, pintuley_debe, deuda_tipo, errores };
}

/**
 * Compra para revender, o gasto. Calcula utilidad y quién le debe a quién.
 * Venta: al que puso la plata de la compra se le devuelve el costo; de la ganancia,
 * a Daniel le toca lo que se escriba (util_daniel) y el resto es de Pintuley.
 * Gasto: el que lo pagó recupera la parte que no era suya (de: Pintuley, Daniel o Mitad).
 * La comisión (comision_deuda) es una deuda aparte de Daniel hacia otra persona; solo mueve el saldo
 * con Daniel cuando la pagó Pintuley (comision_pagada_por).
 * m = { tipo, costo, puso, venta?, cobro?, util_daniel?, de?, comision_deuda?, comision_pagada_por? }
 */
export function calcularMov(m) {
  const n = v => Math.round(Number(v) || 0);
  const costo = n(m.costo), errores = [];
  if (costo <= 0) errores.push(m.tipo === 'gasto' ? 'Escribe el valor del gasto.' : 'Escribe cuánto costó la compra.');
  if (!['Pintuley', 'David', 'Daniel'].includes(m.puso)) errores.push('Toca quién puso la plata.');
  let neto; // positivo: Daniel debe a Pintuley; negativo: Pintuley debe a Daniel
  let utilidad = null, util_daniel = 0, vendido = false, parte_gasto_daniel = 0;
  if (m.tipo === 'gasto') {
    const de = ['Pintuley', 'Daniel', 'Mitad'].includes(m.de) ? m.de : 'Pintuley';
    parte_gasto_daniel = de === 'Daniel' ? costo : de === 'Mitad' ? Math.round(costo / 2) : 0;
    neto = lado(m.puso) === 'Daniel' ? -(costo - parte_gasto_daniel) : parte_gasto_daniel;
  } else {
    const venta = n(m.venta);
    vendido = venta > 0;
    if (vendido) {
      // A crédito: mientras el cliente no pague, la plata no le ha entrado a nadie.
      if (!['Pintuley', 'David', 'Daniel'].includes(m.cobro) && !(Number(m.credito_dias) > 0)) errores.push('Toca a quién le entró la plata de la venta.');
      utilidad = venta - costo;
      util_daniel = n(m.util_daniel);
      if (util_daniel < 0) errores.push('Lo de Daniel no puede ser negativo.');
      if (util_daniel > Math.max(utilidad, 0)) errores.push(`A Daniel no le puede tocar más que la ganancia (${pesos(Math.max(utilidad, 0))}).`);
    }
    const leToca = (lado(m.puso) === 'Daniel' ? costo : 0) + util_daniel;   // lo que es de Daniel
    const recibio = vendido && m.cobro && lado(m.cobro) === 'Daniel' ? venta : 0;      // lo que entró a Daniel
    neto = recibio - leToca;
    // Comisión de la venta: si la pagó Pintuley en nombre de Daniel, Daniel le debe ese valor a Pintuley.
    if (m.comision_pagada_por === 'Pintuley') neto += Math.max(n(m.comision_deuda), 0);
  }
  return {
    costo, utilidad, util_daniel, vendido, parte_gasto_daniel,
    util_pintuley: utilidad === null ? null : utilidad - util_daniel,
    daniel_debe: Math.max(neto, 0), pintuley_debe: Math.max(-neto, 0), errores,
  };
}

export function resumenMov(m) {
  const deuda = m.daniel_debe ? `Daniel debe a Pintuley ${pesos(m.daniel_debe)}` : m.pintuley_debe ? `Pintuley debe a Daniel ${pesos(m.pintuley_debe)}` : 'Ninguna';
  if (m.tipo === 'gasto') {
    return [
      `Gasto – ${m.concepto}`,
      `Fecha: ${fechaCO(m.fecha)}`,
      `Valor: ${pesos(m.costo)}`,
      `Lo pagó: ${m.puso}`,
      `Es de: ${m.de === 'Mitad' ? 'mitad y mitad' : m.de || 'Pintuley'}`,
      `Deuda: ${deuda}`,
      `Notas: ${m.notas || '—'}`,
    ].join('\n');
  }
  return [
    `Compra y venta – ${m.cantidad ? `${m.cantidad} ` : ''}${m.concepto}`,
    `Compra: ${fechaCO(m.fecha)} · ${pesos(m.costo)}${m.proveedor ? ` · a ${m.proveedor}` : ''} · puso la plata: ${m.puso}`,
    m.venta ? `Venta: ${fechaCO(m.fecha_venta)} · ${pesos(m.venta)}${m.cliente ? ` · a ${m.cliente}` : ''}${m.credito_dias ? ` · crédito ${m.credito_dias} días` : ''} · ${m.cobro ? `recibió: ${m.cobro}${m.forma_pago ? ` por ${m.forma_pago.toLowerCase()}` : ''}${m.cobrado_en ? ` el ${fechaCO(m.cobrado_en)}` : ''}` : 'el cliente todavía no paga'}` : 'Venta: todavía sin vender',
    ...(m.venta ? [`Utilidad: ${pesos(m.utilidad)} (Pintuley ${pesos(m.utilidad - m.util_daniel)} · Daniel ${pesos(m.util_daniel)})`] : []),
    ...(Number(m.comision_incluida) > 0 ? [comisionTxt(m)] : []),
    `Deuda: ${deuda}`,
    `Notas: ${m.notas || '—'}`,
  ].join('\n');
}

// "Comisión Estefanía $50.000: el costo la incluye, solo se debe si la vende ella" / "Daniel le debe..." / "pagada..."
export function comisionTxt(m) {
  const quien = m.comision_para || 'Estefanía', v = pesos(m.comision_incluida);
  if (Number(m.comision_deuda) > 0) return m.comision_pagada_en
    ? `Comisión ${quien} ${pesos(m.comision_deuda)}: pagada el ${fechaCO(m.comision_pagada_en)} por ${m.comision_pagada_por}`
    : `Comisión ${quien} ${pesos(m.comision_deuda)}: Daniel se la debe (pendiente)`;
  return `Comisión ${quien} ${v}: incluida en el costo, solo se debe si la vende ${quien}`;
}

// Sistema Pintuley: qué tan metido está en el sistema y qué números faltan.
// Compra y venta: 25% registrada, 50% compra en sistema, 75% vendida, 100% venta en sistema. Gasto: 50% / 100%.
export function sistemaMov(m) {
  if (m.tipo === 'gasto') return { pct: m.num_compra ? 100 : 50, faltan: m.num_compra ? [] : [{ campo: 'compra', txt: 'N° de gasto' }] };
  const pct = 25 * (1 + !!m.num_compra + !!m.venta + !!(m.venta && m.num_venta));
  const faltan = [];
  if (!m.num_compra) faltan.push({ campo: 'compra', txt: 'N° de compra' });
  if (m.venta && !m.num_venta) faltan.push({ campo: 'venta', txt: 'N° de venta' });
  return { pct, faltan };
}
// Instalación (ya hecha): N° de factura de Pintuley y N° de compra a Daniel.
export function sistemaTrabajo(t) {
  if (!t || t.etapa === 'aprobado') return { faltan: [] };
  const faltan = [];
  if (!t.factura_num) faltan.push({ campo: 'factura', txt: 'N° de factura' });
  if (!t.num_compra_daniel) faltan.push({ campo: 'compra_daniel', txt: 'N° de compra a Daniel' });
  return { faltan };
}

// "10% ($300.000)" o "$300.000 (manual)"
export function utilTxt(t) {
  return t.utilidad_manual ? `${pesos(t.utilidad)} (manual)` : `${t.pct_utilidad}% (${pesos(t.utilidad)})`;
}

export function pesos(n) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-$' : '$') + s;
}

// Fecha + días (para saber cuándo vence un crédito).
export function sumarDias(iso, dias) {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (Number(dias) || 0));
  return d.toISOString().slice(0, 10);
}

export function fechaCO(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

// Cómo se pagó: "Daniel $500.000 (Transferencia, ref 1234)". Lo viejo guardado como "Banco" se muestra como Transferencia.
export function pagoTxt(p) {
  const extra = [p.forma === 'Banco' ? 'Transferencia' : p.forma, p.ref ? `ref ${p.ref}` : ''].filter(Boolean).join(', ');
  return `${p.a} ${pesos(p.monto)}${extra ? ` (${extra})` : ''}`;
}

export function resumen(t) {
  const pagos = (t.pagos || []);
  if (t.etapa === 'aprobado') {
    const abonado = pagos.reduce((s, p) => s + Number(p.monto || 0), 0);
    return [
      `Por hacer – ${t.cliente} (${t.ubicacion})`,
      `Toca ir: ${fechaCO(t.fecha)}`,
      `Trabajo: ${[t.tipo, t.trabajo].filter(Boolean).join(' – ')}`,
      `Valor cotizado: ${pesos(t.valor_total)}`,
      `Abonos: ${pagos.map(pagoTxt).join(' + ') || 'ninguno'}`,
      `Falta por pagar: ${pesos(Math.max(0, t.valor_total - abonado))}`,
    ].join('\n');
  }
  const pagosTxt = pagos.length === 1 && t.saldo_cliente === 0
    ? pagoTxt(pagos[0])
    : pagos.map(pagoTxt).join(' + ') || 'Sin pagos aún';
  let deuda;
  if (t.deuda_tipo === 'por_definir') deuda = 'Por definir con David';
  else {
    const partes = [];
    if (t.daniel_debe) partes.push(`Daniel debe a Pintuley ${pesos(t.daniel_debe)}`);
    if (t.pintuley_debe) partes.push(`Pintuley debe a Daniel ${pesos(t.pintuley_debe)}`);
    deuda = partes.join(' / ') || 'Ninguna';
  }
  return [
    `Instalación – ${t.cliente} (${t.ubicacion})`,
    `Fecha: ${fechaCO(t.fecha)}`,
    `Trabajo: ${[t.tipo, t.trabajo].filter(Boolean).join(' – ')}`,
    `Valor total: ${pesos(t.valor_total)}`,
    `Utilidad Pintuley: ${utilTxt(t)}`,
    `Hizo: Daniel (ingeniero)`,
    `Pago recibido por: ${pagosTxt}`,
    `Saldo del cliente: ${pesos(t.saldo_cliente)}${t.saldo_cliente && t.credito_dias ? ` (crédito a ${t.credito_dias} días, vence ${fechaCO(sumarDias(t.fecha, t.credito_dias))})` : ''}`,
    `Deuda generada: ${deuda}`,
    `Notas: ${t.notas || '—'}`,
  ].join('\n');
}

/**
 * Venta parcial: de una compra de `cantidad` unidades que costó `costo`, se venden `vendidas`.
 * El costo se reparte por unidad; lo que sobra por redondeo se queda en el inventario.
 * Devuelve null si se vende todo (o si no hay cantidad) y no hay nada que partir.
 */
export function partirCompra(costo, cantidad, vendidas) {
  const c = Math.round(Number(cantidad) || 0), v = Math.round(Number(vendidas) || 0), t = Math.round(Number(costo) || 0);
  if (c <= 0 || v <= 0 || v >= c) return null;
  const costoVendido = Math.round(t * v / c);
  return { vendidas: v, resto: c - v, costoVendido, costoResto: t - costoVendido, costoUnidad: Math.round(t / c) };
}

// Resumen de la compra a la que pertenece una fila: cuántas unidades en total, vendidas y en inventario.
export function grupoCompra(m, todas) {
  const filas = m.compra_grupo ? todas.filter(x => x.tipo === 'venta' && x.compra_grupo === m.compra_grupo) : [];
  if (filas.length < 2) return null;
  const q = x => Number(x.cantidad) || 0;
  const vend = filas.filter(x => x.venta), sin = filas.filter(x => !x.venta);
  return { total: filas.reduce((s, x) => s + q(x), 0), vendidas: vend.reduce((s, x) => s + q(x), 0), quedan: sin.reduce((s, x) => s + q(x), 0),
    ventas: vend.length, costoQuedan: sin.reduce((s, x) => s + Number(x.costo), 0) };
}

// Comisiones por pagar: ventas marcadas como hechas por quien cobra comisión y todavía sin pagar.
export function comisionesPendientes(movs) {
  const xs = (movs || []).filter(m => m.tipo === 'venta' && Number(m.comision_deuda) > 0 && !m.comision_pagada_en);
  const por = {};
  for (const m of xs) por[m.comision_para || 'Estefanía'] = (por[m.comision_para || 'Estefanía'] || 0) + Number(m.comision_deuda);
  return { filas: xs, total: xs.reduce((s, m) => s + Number(m.comision_deuda), 0), por };
}
