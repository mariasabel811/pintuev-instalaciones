-- Trabajos de varios días: empieza (fecha) y plazo máximo (fecha_limite).
-- Se puede correr más de una vez sin dañar nada.
alter table trabajos add column if not exists fecha_limite date;
