-- Estado de cuenta con Daniel y botón "Cruzar cuentas".
-- Un cruce deja saldados (cruce_id) los renglones pendientes de los dos lados y registra
-- UN solo pago entre cuentas por la diferencia. Se puede correr más de una vez sin dañar nada.
create table if not exists cruces (
  id          bigint generated always as identity primary key,
  fecha       date not null,
  quien_paga  text check (quien_paga is null or quien_paga in ('Daniel','Pintuley')), -- vacío si la diferencia fue cero
  monto       bigint not null default 0 check (monto >= 0),
  lineas      int not null default 0,        -- cuántos renglones quedaron saldados
  cuadre_id   bigint,                        -- el pago entre cuentas que creó este cruce (si hubo diferencia)
  nota        text,
  borrado     boolean not null default false,
  creado_por  text not null,
  creado_en   timestamptz not null default now()
);
alter table cruces enable row level security;
alter table trabajos    add column if not exists cruce_id bigint references cruces(id);
alter table movimientos add column if not exists cruce_id bigint references cruces(id);
alter table cuadres     add column if not exists cruce_id bigint references cruces(id);

-- Regla nueva: la deuda de un trabajo nace cuando el cliente ya pagó todo.
-- Trabajos con pagos repartidos (parte a Daniel, parte a Pintuley), ya pagados completos y sin deuda escrita a mano:
-- la deuda se calcula sola = lo que le entró a Daniel menos lo que le toca a él.
update trabajos t set
  deuda_tipo    = 'auto',
  daniel_debe   = greatest(s.entro_daniel - t.parte_daniel, 0),
  pintuley_debe = greatest(t.parte_daniel - s.entro_daniel, 0),
  deuda_nota    = null
from (
  select id, coalesce((select sum((p->>'monto')::bigint) from jsonb_array_elements(pagos) p where p->>'a' = 'Daniel'), 0) as entro_daniel
  from trabajos
) s
where s.id = t.id and t.deuda_tipo = 'por_definir' and t.saldo_cliente = 0
  and t.etapa in ('instalado','facturado') and jsonb_array_length(t.pagos) > 0 and not t.borrado;
