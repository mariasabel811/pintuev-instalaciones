-- Utilidad manual: cuando no aplica el 15% / 10%, se escribe cuánto se le paga a Daniel
-- y la utilidad de Pintuley es la diferencia.
alter table trabajos add column if not exists utilidad_manual boolean not null default false;
