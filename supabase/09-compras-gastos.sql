-- Compras para revender (y su venta) y gastos, con quién puso la plata y quién le debe a quién.
-- Todo suma al mismo "Saldo neto con Daniel" del tablero.
-- Se puede correr más de una vez sin dañar nada.
create table if not exists movimientos (
  id              bigint generated always as identity primary key,
  tipo            text not null check (tipo in ('venta','gasto')),
  fecha           date not null,                 -- fecha de la compra o del gasto
  concepto        text not null,                 -- qué se compró / en qué se gastó
  cantidad        int,
  proveedor       text,                          -- a quién se le compró (puede ser Daniel)
  costo           bigint not null check (costo > 0), -- lo que costó la compra, o el valor del gasto
  puso            text not null check (puso in ('Pintuley','David','Daniel')), -- quién puso la plata (o la mercancía)
  -- Solo compras: la venta (vacía mientras no se venda)
  cliente         text,
  venta           bigint check (venta is null or venta > 0),
  fecha_venta     date,
  cobro           text check (cobro is null or cobro in ('Pintuley','David','Daniel')), -- a quién le entró la plata de la venta
  credito_dias    int,                           -- venta a crédito: a cuántos días paga el cliente
  cobrado_en      date,                          -- cuándo entró la plata de la venta (vacío = por cobrar)
  util_daniel     bigint not null default 0,     -- cuánto de la ganancia le toca a Daniel (se escribe en cada venta)
  utilidad        bigint,                        -- venta - costo
  -- Solo gastos
  de              text check (de is null or de in ('Pintuley','Daniel','Mitad')), -- de quién es el gasto
  trabajo_id      bigint references trabajos(id),
  -- Resultado
  daniel_debe     bigint not null default 0,
  pintuley_debe   bigint not null default 0,
  notas           text,
  borrado         boolean not null default false,
  creado_por      text not null,
  creado_en       timestamptz not null default now(),
  actualizado_por text,
  actualizado_en  timestamptz
);
create index if not exists movimientos_fecha on movimientos (fecha);
alter table movimientos enable row level security;

-- Instalaciones a crédito: a cuántos días paga el cliente el saldo pendiente.
alter table trabajos add column if not exists credito_dias int;
