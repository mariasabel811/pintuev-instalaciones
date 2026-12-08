-- Etapas del trabajo (la batería): aprobado 25% → instalado 50% → facturado 75% → cargado 100%.
-- Se puede correr más de una vez sin dañar nada.
alter table trabajos add column if not exists etapa text not null default 'instalado';
alter table trabajos drop constraint if exists trabajos_etapa_check;
alter table trabajos add constraint trabajos_etapa_check check (etapa in ('aprobado','instalado','facturado','cargado'));
alter table trabajos add column if not exists fecha_programada date;
alter table trabajos add column if not exists factura_num   text;
alter table trabajos add column if not exists facturado_en  date;
alter table trabajos add column if not exists facturado_por text;
alter table trabajos add column if not exists cargado_en    date;
alter table trabajos add column if not exists cargado_por   text;

-- Lo que ya estaba marcado como facturado pasa a 75%.
update trabajos set etapa = 'facturado' where estado = 'facturado' and etapa = 'instalado';

-- El pago a/de Daniel que cierra un trabajo queda amarrado a ese trabajo.
alter table cuadres add column if not exists trabajo_id bigint references trabajos(id);
