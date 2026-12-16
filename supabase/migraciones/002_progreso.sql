-- 002 · Progreso de los estudiantes (folleto Seamos mejores lectores y maestros)
-- Ejecutar una vez en Supabase → SQL Editor. Se puede repetir sin problema.
create table if not exists progreso (
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  semana_id        text not null,
  casilla          text not null,
  leccion          smallint check (leccion between 1 and 20 or leccion between 101 and 112),
  resultado        text check (resultado in ('excelente','bueno','regular','logrado','seguir')),
  nota             text not null default '',
  actualizado_por  uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  primary key (congregacion_id, semana_id, casilla)
);
alter table progreso enable row level security;
-- Los consejos son privados: solo los ven y los escriben administradores y superintendentes
drop policy if exists ver_progreso on progreso;
create policy ver_progreso on progreso for select using (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'));
drop policy if exists editar_progreso on progreso;
create policy editar_progreso on progreso for all using (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'))
  with check (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'));
drop trigger if exists auditoria_progreso on progreso;
create trigger auditoria_progreso after insert or update or delete on progreso for each row execute function registrar_cambio();
drop trigger if exists fecha_progreso on progreso;
create trigger fecha_progreso before update on progreso for each row execute function marcar_actualizado();
