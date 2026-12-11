-- Ventas parciales: una compra de 4 unidades puede venderse de a poco (3 hoy, 1 después).
-- Al vender solo una parte, la compra se parte en dos filas: la vendida y la que queda en inventario.
-- compra_grupo une las filas que vienen de la misma compra (vale el id de la primera).
-- Se puede correr más de una vez sin dañar nada. No cambia ningún dato existente.
alter table movimientos add column if not exists compra_grupo bigint;
create index if not exists movimientos_grupo on movimientos (compra_grupo);
