-- Forma de pago de las ventas de contado: Transferencia o Efectivo (a crédito queda vacía).
-- Se puede correr más de una vez sin dañar nada.
alter table movimientos add column if not exists forma_pago text;
