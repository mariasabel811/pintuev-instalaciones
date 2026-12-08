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
  const pct = pctUtilidad(total);
  const utilidad = Math.round((total * pct) / 100);
  const parte_daniel = total - utilidad;
  const pagos = (t.pagos || []).map(p => ({ monto: Math.round(Number(p.monto) || 0), a: p.a, ...(/^\d{4}-\d{2}-\d{2}$/.test(p.fecha || '') ? { fecha: p.fecha } : {}) }));
  const saldo = Math.round(Number(t.saldo_cliente) || 0);
  const pagado = pagos.reduce((s, p) => s + p.monto, 0);
  const lados = new Set(pagos.map(p => lado(p.a)));

  const errores = [];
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
  return { valor_total: total, pct_utilidad: pct, utilidad, parte_daniel, pagos, saldo_cliente: saldo,
           daniel_debe, pintuley_debe, deuda_tipo, errores };
}

export function pesos(n) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-$' : '$') + s;
}

export function fechaCO(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function resumen(t) {
  const pagos = (t.pagos || []);
  const pagoTxt = pagos.length === 1 && t.saldo_cliente === 0
    ? pagos[0].a
    : pagos.map(p => `${p.a} ${pesos(p.monto)}`).join(' + ') || 'Sin pagos aún';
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
    `Utilidad Pintuley: ${t.pct_utilidad}% (${pesos(t.utilidad)})`,
    `Hizo: Daniel (ingeniero)`,
    `Pago recibido por: ${pagoTxt}`,
    `Saldo del cliente: ${pesos(t.saldo_cliente)}`,
    `Deuda generada: ${deuda}`,
    `Notas: ${t.notas || '—'}`,
  ].join('\n');
}
