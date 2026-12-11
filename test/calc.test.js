import test from 'node:test';
import assert from 'node:assert/strict';
import { calcular, estadoCuenta, pesos, pagoTxt } from '../lib/calc.js';

test('ejemplos del enunciado', () => {
  let r = calcular({ valor_total: 4200000, pagos: [{ monto: 1850000, a: 'Daniel' }, { monto: 2350000, a: 'Daniel' }], saldo_cliente: 0 });
  assert.equal(r.utilidad, 420000); assert.equal(r.parte_daniel, 3780000); assert.equal(r.daniel_debe, 420000); assert.equal(r.deuda_tipo, 'auto');
  r = calcular({ valor_total: 1500000, pagos: [{ monto: 1500000, a: 'Daniel' }], saldo_cliente: 0 });
  assert.equal(r.utilidad, 225000); assert.equal(r.parte_daniel, 1275000);
  r = calcular({ valor_total: 1100000, pagos: [{ monto: 1100000, a: 'Daniel' }], saldo_cliente: 0 });
  assert.equal(r.utilidad, 165000);
});
test('umbral 3.000.000 incluido es 10%', () => {
  assert.equal(calcular({ valor_total: 3000000, pagos: [{ monto: 3000000, a: 'Daniel' }] }).pct_utilidad, 10);
  assert.equal(calcular({ valor_total: 2999999, pagos: [{ monto: 2999999, a: 'Daniel' }] }).pct_utilidad, 15);
});
test('pago a David cuenta como Pintuley', () => {
  const r = calcular({ valor_total: 2000000, pagos: [{ monto: 2000000, a: 'David' }], saldo_cliente: 0 });
  assert.equal(r.pintuley_debe, 1700000); assert.equal(r.daniel_debe, 0);
  const r2 = calcular({ valor_total: 2000000, pagos: [{ monto: 1000000, a: 'David' }, { monto: 1000000, a: 'Pintuley' }] });
  assert.equal(r2.deuda_tipo, 'auto');
});
test('saldo pendiente o pagos repartidos quedan por definir', () => {
  assert.equal(calcular({ valor_total: 2000000, pagos: [{ monto: 1000000, a: 'Daniel' }], saldo_cliente: 1000000 }).deuda_tipo, 'por_definir');
  const r = calcular({ valor_total: 2000000, pagos: [{ monto: 1000000, a: 'Daniel' }, { monto: 1000000, a: 'David' }],
    deuda_manual: { daniel_debe: 0, pintuley_debe: 700000 } });
  assert.equal(r.deuda_tipo, 'manual'); assert.equal(r.pintuley_debe, 700000);
});
test('valida suma', () => {
  assert.ok(calcular({ valor_total: 2000000, pagos: [{ monto: 1000000, a: 'Daniel' }] }).errores.length);
});
test('formato pesos', () => { assert.equal(pesos(1500000), '$1.500.000'); assert.equal(pesos(-810000), '-$810.000'); });

test('utilidad manual: la diferencia entre el valor y lo de Daniel', () => {
  const c = calcular({ valor_total: 2000000, pagos: [{ monto: 2000000, a: 'Pintuley' }], saldo_cliente: 0, parte_daniel_manual: 1700000 });
  assert.equal(c.utilidad_manual, true);
  assert.equal(c.utilidad, 300000);
  assert.equal(c.parte_daniel, 1700000);
  assert.equal(c.pintuley_debe, 1700000);
  assert.equal(c.errores.length, 0);
  const d = calcular({ valor_total: 2000000, pagos: [{ monto: 2000000, a: 'Daniel' }], saldo_cliente: 0, parte_daniel_manual: 1700000 });
  assert.equal(d.daniel_debe, 300000);
  const e = calcular({ valor_total: 1000, pagos: [{ monto: 1000, a: 'Daniel' }], saldo_cliente: 0, parte_daniel_manual: 2000 });
  assert.ok(e.errores.length);
  assert.equal(calcular({ valor_total: 1000000, pagos: [], saldo_cliente: 1000000 }).utilidad_manual, false);
});

import { calcularMov } from '../lib/calc.js';
test('convertidores comprados a Daniel', () => {
  // Daniel los vende en $1.000.000, se venden en $1.400.000 y la plata entra a Pintuley
  let r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel', venta: 1400000, cobro: 'Pintuley' });
  assert.equal(r.utilidad, 400000); assert.equal(r.util_pintuley, 400000); assert.equal(r.pintuley_debe, 1000000); assert.equal(r.daniel_debe, 0);
  // la plata entra a Daniel: él debe la ganancia
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel', venta: 1400000, cobro: 'Daniel' });
  assert.equal(r.daniel_debe, 400000); assert.equal(r.pintuley_debe, 0);
  // a Daniel le tocan $100.000 de la ganancia
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel', venta: 1400000, cobro: 'Daniel', util_daniel: 100000 });
  assert.equal(r.daniel_debe, 300000); assert.equal(r.util_pintuley, 300000);
  // todavía sin vender: se le debe la compra a Daniel
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel' });
  assert.equal(r.pintuley_debe, 1000000); assert.equal(r.utilidad, null); assert.deepEqual(r.errores, []);
});
test('compra pagada por Pintuley', () => {
  let r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'David', venta: 1400000, cobro: 'Daniel', util_daniel: 200000 });
  assert.equal(r.daniel_debe, 1200000);
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Pintuley', venta: 1400000, cobro: 'Pintuley', util_daniel: 200000 });
  assert.equal(r.pintuley_debe, 200000);
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Pintuley', venta: 1400000, cobro: 'Pintuley', util_daniel: 500000 });
  assert.equal(r.errores.length, 1);
});
test('gastos', () => {
  assert.equal(calcularMov({ tipo: 'gasto', costo: 100000, puso: 'Daniel', de: 'Pintuley' }).pintuley_debe, 100000);
  assert.equal(calcularMov({ tipo: 'gasto', costo: 100000, puso: 'Daniel', de: 'Mitad' }).pintuley_debe, 50000);
  assert.equal(calcularMov({ tipo: 'gasto', costo: 100000, puso: 'Daniel', de: 'Daniel' }).pintuley_debe, 0);
  assert.equal(calcularMov({ tipo: 'gasto', costo: 100000, puso: 'Pintuley', de: 'Daniel' }).daniel_debe, 100000);
  assert.equal(calcularMov({ tipo: 'gasto', costo: 100000, puso: 'Pintuley', de: 'Pintuley' }).daniel_debe, 0);
});
test('venta a crédito sin pagar y vencimiento', () => {
  let r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel', venta: 1400000, credito_dias: 30 });
  assert.deepEqual(r.errores, []); assert.equal(r.pintuley_debe, 1000000);
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel', venta: 1400000, credito_dias: 30, cobro: 'Daniel' });
  assert.equal(r.daniel_debe, 400000);
  r = calcularMov({ tipo: 'venta', costo: 1000000, puso: 'Daniel', venta: 1400000 });
  assert.equal(r.errores.length, 1);
});
import { sumarDias } from '../lib/calc.js';
test('sumarDias', () => {
  assert.equal(sumarDias('2026-12-10', 30), '2027-01-09');
  assert.equal(sumarDias('2026-02-15', 15), '2026-03-02');
});
import { sistemaMov, sistemaTrabajo } from '../lib/calc.js';
test('sistema Pintuley', () => {
  assert.equal(sistemaMov({ tipo: 'venta' }).pct, 25);
  assert.equal(sistemaMov({ tipo: 'venta', num_compra: 'C-1' }).pct, 50);
  let r = sistemaMov({ tipo: 'venta', num_compra: 'C-1', venta: 1480000 });
  assert.equal(r.pct, 75); assert.deepEqual(r.faltan.map(f => f.campo), ['venta']);
  assert.equal(sistemaMov({ tipo: 'venta', num_compra: 'C-1', venta: 1, num_venta: 'V-1' }).pct, 100);
  assert.equal(sistemaMov({ tipo: 'gasto' }).pct, 50);
  assert.equal(sistemaMov({ tipo: 'gasto', num_compra: 'G-1' }).pct, 100);
  assert.deepEqual(sistemaTrabajo({ etapa: 'aprobado' }).faltan, []);
  assert.deepEqual(sistemaTrabajo({ etapa: 'facturado', factura_num: 'FE-1' }).faltan.map(f => f.campo), ['compra_daniel']);
});

test('pagoTxt muestra Transferencia aunque lo viejo diga Banco', () => {
  assert.match(pagoTxt({ a: 'Daniel', monto: 500000, forma: 'Banco', ref: '123' }), /Transferencia, ref 123/);
  assert.match(pagoTxt({ a: 'Daniel', monto: 500000, forma: 'Efectivo' }), /Efectivo/);
});

test('venta parcial: 4 convertidores, se venden 3', async () => {
  const { partirCompra, calcularMov, grupoCompra } = await import('../lib/calc.js');
  const p = partirCompra(1095000, 4, 3);
  assert.deepEqual(p, { vendidas: 3, resto: 1, costoVendido: 821250, costoResto: 273750, costoUnidad: 273750 });
  const v = calcularMov({ tipo: 'venta', costo: p.costoVendido, puso: 'Daniel', venta: 1200000, cobro: 'Pintuley', util_daniel: 0 });
  assert.equal(v.utilidad, 378750);
  assert.equal(v.pintuley_debe, 821250);               // el costo de lo vendido se le debe a Daniel
  const r = calcularMov({ tipo: 'venta', costo: p.costoResto, puso: 'Daniel' });
  assert.equal(r.pintuley_debe, 273750);               // lo que queda también se le debe, y suma los 1.095.000 completos
  assert.equal(v.pintuley_debe + r.pintuley_debe, 1095000);
  assert.equal(partirCompra(1095000, 4, 4), null);
  assert.equal(partirCompra(1000, 3, 1).costoVendido + partirCompra(1000, 3, 1).costoResto, 1000);
  const g = grupoCompra({ tipo: 'venta', compra_grupo: 1 }, [
    { tipo: 'venta', compra_grupo: 1, cantidad: 3, venta: 1200000, costo: 821250 }, { tipo: 'venta', compra_grupo: 1, cantidad: 1, costo: 273750 }]);
  assert.deepEqual(g, { total: 4, vendidas: 3, quedan: 1, ventas: 1, costoQuedan: 273750 });
});

import { comisionesPendientes } from '../lib/calc.js';
test('comisión de Estefanía: no mueve el saldo con Daniel salvo que la pague Pintuley', () => {
  const base = { tipo: 'venta', costo: 1000000, puso: 'Pintuley', venta: 1400000, cobro: 'Pintuley', comision_deuda: 50000 };
  // pendiente: el saldo con Daniel no cambia
  assert.equal(calcularMov(base).daniel_debe, 0);
  // la pagó Daniel: tampoco cambia
  assert.equal(calcularMov({ ...base, comision_pagada_por: 'Daniel' }).daniel_debe, 0);
  // la pagó Pintuley por Daniel: Daniel le debe esos $50.000 a Pintuley
  assert.equal(calcularMov({ ...base, comision_pagada_por: 'Pintuley' }).daniel_debe, 50000);
});
test('comisiones pendientes por persona', () => {
  const c = comisionesPendientes([
    { tipo: 'venta', comision_deuda: 50000, comision_para: 'Estefanía' },
    { tipo: 'venta', comision_deuda: 30000, comision_para: 'Estefanía', comision_pagada_en: '2026-12-01' },
    { tipo: 'venta', comision_deuda: 0 },
    { tipo: 'venta', comision_deuda: 20000 }]);
  assert.equal(c.total, 70000); assert.deepEqual(c.por, { 'Estefanía': 70000 });
});

test('pagos repartidos con todo pagado: la deuda sale sola', () => {
  // $2.000.000: utilidad 15% = 300.000, parte de Daniel 1.700.000. A Daniel le entró 1.000.000: le faltan 700.000.
  const r = calcular({ valor_total: 2000000, pagos: [{ monto: 1000000, a: 'Daniel' }, { monto: 1000000, a: 'David' }], saldo_cliente: 0 });
  assert.equal(r.deuda_tipo, 'auto'); assert.equal(r.pintuley_debe, 700000); assert.equal(r.daniel_debe, 0);
  // Si a Daniel le entró casi todo, es él quien debe.
  const r2 = calcular({ valor_total: 2000000, pagos: [{ monto: 1900000, a: 'Daniel' }, { monto: 100000, a: 'Pintuley' }], saldo_cliente: 0 });
  assert.equal(r2.daniel_debe, 200000); assert.equal(r2.pintuley_debe, 0);
  // Con saldo pendiente no cuenta todavía.
  const r3 = calcular({ valor_total: 2000000, pagos: [{ monto: 1000000, a: 'Daniel' }], saldo_cliente: 1000000 });
  assert.equal(r3.deuda_tipo, 'por_definir'); assert.equal(r3.daniel_debe + r3.pintuley_debe, 0);
});

test('estado de cuenta: comisiones de Daniel se compensan con lo que se le debe', () => {
  const trabajos = [
    { id: 1, cliente: 'Víctor', fecha: '2026-12-03', etapa: 'facturado', daniel_debe: 225000, pintuley_debe: 0 },
    { id: 2, cliente: 'Valentina', fecha: '2026-12-01', etapa: 'instalado', daniel_debe: 420000, pintuley_debe: 0 },
    { id: 3, cliente: 'Carlos González', fecha: '2026-12-01', etapa: 'instalado', daniel_debe: 165000, pintuley_debe: 0 },
    { id: 4, cliente: 'Ayura Motor', fecha: '2026-12-10', etapa: 'facturado', daniel_debe: 0, pintuley_debe: 0, saldo_cliente: 4284000 },
    { id: 5, cliente: 'Jhoany', fecha: '2026-12-12', etapa: 'aprobado', daniel_debe: 0, pintuley_debe: 0 },
  ];
  const movimientos = [{ id: 9, tipo: 'venta', concepto: 'convertidores', cantidad: 4, fecha: '2026-12-10', daniel_debe: 0, pintuley_debe: 1095000 }];
  const e = estadoCuenta({ trabajos, movimientos });
  assert.equal(e.daniel, 810000); assert.equal(e.pintuley, 1095000);
  assert.equal(e.neto, -285000); assert.equal(e.activo, 'Pintuley'); assert.equal(e.quien_paga, 'Pintuley'); assert.equal(e.monto, 285000);
  assert.equal(e.lineas.length, 4);
  assert.ok(e.lineas.filter(l => l.lado === 'Daniel').every(l => l.estado === 'compensado'));
  const conv = e.lineas.find(l => l.tipo === 'movimiento');
  assert.equal(conv.estado, 'parte'); assert.equal(conv.resta, 285000);

  // Ayura paga y le entra a Daniel: 10% de 4.284.000 = 428.400. La cuenta se voltea y los renglones de Daniel se reactivan.
  trabajos[3].daniel_debe = 428400;
  const e2 = estadoCuenta({ trabajos, movimientos });
  assert.equal(e2.neto, 143400); assert.equal(e2.activo, 'Daniel');
  assert.equal(e2.lineas.find(l => l.tipo === 'movimiento').estado, 'compensado');
  assert.equal(e2.lineas.filter(l => l.lado === 'Daniel').reduce((s, l) => s + l.resta, 0), 143400);

  // Si Ayura paga a Pintuley: le debemos a Daniel 3.855.600 más.
  trabajos[3].daniel_debe = 0; trabajos[3].pintuley_debe = 3855600;
  assert.equal(estadoCuenta({ trabajos, movimientos }).neto, -(285000 + 3855600));
});

test('estado de cuenta: lo cruzado, lo cuadrado y los pagos sueltos', () => {
  const trabajos = [{ id: 1, cliente: 'A', fecha: '2026-12-01', etapa: 'cargado', daniel_debe: 100, pintuley_debe: 0 },
    { id: 2, cliente: 'B', fecha: '2026-12-02', etapa: 'facturado', daniel_debe: 500, pintuley_debe: 0, cruce_id: 7 },
    { id: 3, cliente: 'C', fecha: '2026-12-03', etapa: 'facturado', daniel_debe: 300, pintuley_debe: 0 }];
  const cuadres = [{ id: 1, quien_paga: 'Daniel', monto: 100, fecha: '2026-12-01', trabajo_id: 1 }, // del trabajo cuadrado
    { id: 2, quien_paga: 'Daniel', monto: 50, fecha: '2026-12-05' },                              // pago suelto
    { id: 3, quien_paga: 'Daniel', monto: 999, fecha: '2026-12-06', cruce_id: 7 }];                 // ya cruzado
  const e = estadoCuenta({ trabajos, cuadres });
  assert.equal(e.lineas.length, 2); assert.equal(e.neto, 250);
  assert.equal(estadoCuenta({}).neto, 0);
});
