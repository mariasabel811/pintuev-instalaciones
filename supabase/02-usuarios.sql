-- Actualización: administrar usuarios desde la app.
-- Pegar en Supabase > SQL Editor > Run (después de esquema.sql). Se puede correr más de una vez.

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
