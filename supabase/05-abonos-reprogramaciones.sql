-- Abonos antes de instalar, y cada cambio de fecha con su motivo (para los números del mes).
-- Se puede correr más de una vez sin dañar nada.
alter table trabajos add column if not exists aprobado_en date;
update trabajos set aprobado_en = (creado_en at time zone 'America/Bogota')::date where etapa = 'aprobado' and aprobado_en is null;

create table if not exists reprogramaciones (
  id          bigint generated always as identity primary key,
  trabajo_id  bigint not null references trabajos(id),
  fecha_antes date,
  fecha_nueva date not null,
  motivo      text not null,
  nota        text,
  usuario     text not null,
  creado_en   timestamptz not null default now()
);
alter table reprogramaciones enable row level security;
