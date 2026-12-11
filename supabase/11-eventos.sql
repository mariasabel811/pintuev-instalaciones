-- Eventos: reuniones y otras citas que no son un proyecto ni mueven plata.
-- Salen en la Agenda, pero no suman al saldo con Daniel.
-- Se puede correr más de una vez sin dañar nada.
create table if not exists eventos (
  id              bigint generated always as identity primary key,
  titulo          text not null,
  fecha           date not null,
  hora            text,
  asistentes      text,
  notas           text,
  borrado         boolean not null default false,
  creado_por      text not null,
  creado_en       timestamptz not null default now(),
  actualizado_por text,
  actualizado_en  timestamptz
);
create index if not exists eventos_fecha on eventos (fecha);
alter table eventos enable row level security;
