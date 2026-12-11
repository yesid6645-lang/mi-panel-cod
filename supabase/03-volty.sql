-- Agrega la tabla de pedidos de VoltyChat. Supabase → SQL Editor → pega esto → Run.
create table if not exists volty (
  id text primary key,
  tienda_id text not null references tiendas(id) on delete cascade,
  creado_en text,
  datos jsonb not null
);
alter table volty enable row level security;
