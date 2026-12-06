-- App de instalaciones EV de Pintuley
-- Pegar completo en Supabase > SQL Editor > New query > Run.
-- Después corre datos-iniciales.sql (ese NO va en GitHub: tiene celulares, claves y clientes).

create extension if not exists pgcrypto;

-- USUARIOS -----------------------------------------------------------
create table if not exists usuarios (
  nombre      text primary key,
  celular     text not null unique check (celular ~ '^[0-9]{10}$'),
  rol         text not null check (rol in ('registra','ingeniero','factura','admin')),
  pin_hash    text not null,
  activo      boolean not null default true
);

create or replace function verificar_pin(p_celular text, p_pin text)
returns table (nombre text, rol text)
language sql security definer set search_path = public, extensions as $$
  select u.nombre, u.rol from usuarios u
  where u.celular = p_celular and u.activo and u.pin_hash = crypt(p_pin, u.pin_hash);
$$;

create or replace function cambiar_pin(p_nombre text, p_actual text, p_nuevo text)
returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  update usuarios set pin_hash = crypt(p_nuevo, gen_salt('bf'))
  where nombre = p_nombre and pin_hash = crypt(p_actual, pin_hash);
  return found;
end $$;

-- Crear o editar usuarios desde la app (solo administrador)
create or replace function guardar_usuario(p_nombre text, p_celular text, p_rol text, p_activo boolean, p_pin text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin is not null and p_pin !~ '^[0-9]{6}$' then raise exception 'La clave debe tener 6 números'; end if;
  if exists (select 1 from usuarios where nombre = p_nombre) then
    update usuarios set celular = p_celular, rol = p_rol, activo = p_activo,
      pin_hash = coalesce(crypt(p_pin, gen_salt('bf')), pin_hash)
    where nombre = p_nombre;
  else
    if p_pin is null then raise exception 'Falta la clave del usuario nuevo'; end if;
    insert into usuarios (nombre, celular, rol, activo, pin_hash)
    values (p_nombre, p_celular, p_rol, p_activo, crypt(p_pin, gen_salt('bf')));
  end if;
end $$;

revoke execute on function guardar_usuario(text,text,text,boolean,text) from public, anon, authenticated;

-- TRABAJOS -----------------------------------------------------------
create table if not exists trabajos (
  id             bigint generated always as identity primary key,
  fecha          date not null,
  cliente        text not null,
  ubicacion      text not null,
  trabajo        text not null,
  valor_total    bigint not null check (valor_total > 0),
  pct_utilidad   int not null,
  utilidad       bigint not null,
  parte_daniel   bigint not null,
  pagos          jsonb not null default '[]',
  saldo_cliente  bigint not null default 0,
  deuda_tipo     text not null check (deuda_tipo in ('auto','manual','por_definir')),
  daniel_debe    bigint not null default 0,
  pintuley_debe  bigint not null default 0,
  deuda_nota     text,
  estado         text not null default 'pendiente' check (estado in ('pendiente','facturado')),
  notas          text,
  borrado        boolean not null default false,
  creado_por     text not null,
  creado_en      timestamptz not null default now(),
  actualizado_por text,
  actualizado_en timestamptz
);
create index if not exists trabajos_fecha on trabajos (fecha);

-- PAGOS ENTRE DANIEL Y PINTULEY (para ir bajando el saldo) -------------
create table if not exists cuadres (
  id          bigint generated always as identity primary key,
  fecha       date not null,
  quien_paga  text not null check (quien_paga in ('Daniel','Pintuley')),
  monto       bigint not null check (monto > 0),
  nota        text,
  borrado     boolean not null default false,
  creado_por  text not null,
  creado_en   timestamptz not null default now()
);

-- HISTORIAL DE CAMBIOS -------------------------------------------------
create table if not exists historial (
  id          bigint generated always as identity primary key,
  tabla       text not null,
  registro_id bigint not null,
  accion      text not null,
  usuario     text not null,
  cambios     jsonb,
  motivo      text,
  fecha       timestamptz not null default now()
);

-- Seguridad: nadie entra directo con la clave pública; solo la app (service role).
alter table usuarios  enable row level security;
alter table trabajos  enable row level security;
alter table cuadres   enable row level security;
alter table historial enable row level security;
revoke execute on function verificar_pin(text,text) from public, anon, authenticated;
revoke execute on function cambiar_pin(text,text,text) from public, anon, authenticated;

