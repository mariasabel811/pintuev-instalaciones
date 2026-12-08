-- Agenda: hora opcional, rol Técnico (Daniel) y el día a día de cada trabajo.
-- Se puede correr más de una vez sin dañar nada.
alter table trabajos add column if not exists hora text;

alter table usuarios drop constraint if exists usuarios_rol_check;
alter table usuarios add constraint usuarios_rol_check check (rol in ('registra','ingeniero','factura','admin','tecnico'));

create table if not exists bitacora (
  id          bigint generated always as identity primary key,
  trabajo_id  bigint not null references trabajos(id),
  dia         date not null,
  tipo        text not null check (tipo in ('plan','hecho','no_hecho','nota')),
  motivo      text,
  nota        text,
  fecha_nueva date,
  usuario     text not null,
  creado_en   timestamptz not null default now()
);
create index if not exists bitacora_trabajo on bitacora (trabajo_id);
alter table bitacora enable row level security;
