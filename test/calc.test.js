import test from 'node:test';
import assert from 'node:assert/strict';
import { calcular, pesos } from '../lib/calc.js';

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
