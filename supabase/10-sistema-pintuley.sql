-- Sistema Pintuley: el número que da el sistema de Pintuley cuando Juan mete cada cosa.
-- Así se sabe qué falta por meter. Se puede correr más de una vez sin dañar nada.
-- Compras y ventas: N° de compra y N° de venta. Gastos: el N° de gasto se guarda en num_compra.
alter table movimientos add column if not exists num_compra    text;
alter table movimientos add column if not exists compra_sis_por text;
alter table movimientos add column if not exists compra_sis_en  timestamptz;
alter table movimientos add column if not exists num_venta     text;
alter table movimientos add column if not exists venta_sis_por  text;
alter table movimientos add column if not exists venta_sis_en   timestamptz;
-- Instalaciones: la factura ya tiene número (factura_num); falta la compra que se le registra a Daniel.
alter table trabajos add column if not exists num_compra_daniel text;
alter table trabajos add column if not exists compra_daniel_por text;
alter table trabajos add column if not exists compra_daniel_en  timestamptz;
