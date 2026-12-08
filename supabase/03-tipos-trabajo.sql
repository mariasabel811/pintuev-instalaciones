-- Tipos de trabajo: botones fijos al registrar, y se pueden agregar o renombrar desde Ajustes.
-- Se puede correr más de una vez sin dañar nada.
create table if not exists tipos_trabajo (
  id         bigint generated always as identity primary key,
  nombre     text not null unique,
  activo     boolean not null default true,
  creado_por text,
  creado_en  timestamptz not null default now()
);
alter table tipos_trabajo enable row level security;

alter table trabajos add column if not exists tipo text;

insert into tipos_trabajo (nombre, creado_por) values
  ('Instalación de cargador', 'sistema'),
  ('Reparación de cargador', 'sistema'),
  ('Cambio de manguera', 'sistema'),
  ('Cambio de pistola', 'sistema'),
  ('Visita / diagnóstico', 'sistema')
on conflict (nombre) do nothing;

-- Los trabajos que ya estaban quedan con el tipo que se deduce de lo que se escribió.
update trabajos set tipo = case
  when trabajo ilike '%manguera%' then 'Cambio de manguera'
  when trabajo ilike '%pistola%'  then 'Cambio de pistola'
  when trabajo ilike '%repar%'    then 'Reparación de cargador'
  when trabajo ilike '%instala%'  then 'Instalación de cargador'
end
where tipo is null;
