-- Escuela Teocrática Pradera · Base de datos compartida (Supabase / PostgreSQL)
--
-- Cada superintendente entra con su propio usuario. Lo que ve y lo que puede cambiar
-- lo decide la base de datos (Row Level Security), no la pantalla:
--   admin            → todo: hermanos, capacidades, ajustes, usuarios y asignaciones
--   superintendente  → ve todo y arma el programa (asignaciones y semanas)
--   lector           → solo ve el programa
-- Cada cambio queda en registro_cambios: quién, cuándo, qué había antes y qué quedó.
--
-- Uso: en Supabase → SQL Editor → pegar este archivo completo → Run.

create extension if not exists pgcrypto;

-- ---------- Tablas ----------
create table if not exists congregaciones (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  ajustes     jsonb not null default '{}'::jsonb,
  creada_en   timestamptz not null default now()
);

create table if not exists usuarios (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  nombre           text not null,
  rol              text not null check (rol in ('admin','superintendente','lector')),
  creado_en        timestamptz not null default now()
);

create table if not exists hermanos (
  id               text not null,
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  nombre           text not null,
  sexo             char(1) not null check (sexo in ('H','M')),
  nombramiento     text not null check (nombramiento in ('anciano','siervo','publicador')),
  familia          text not null default '',
  activo           boolean not null default true,
  caps             jsonb not null default '{}'::jsonb,
  ausencias        jsonb not null default '[]'::jsonb,
  notas            text not null default '',
  actualizado_en   timestamptz not null default now(),
  primary key (congregacion_id, id),
  -- Reglas del S-38 que la base de datos también protege
  constraint hermanas_sin_partes_de_varon check (
    sexo = 'H' or not (caps ?| array['presidente','oracion','tesoros','perlas','auditorio','vida','necesidades','conductor','lector','consejero','lectura','discurso'])
  ),
  constraint ancianos_sin_partes_de_estudiante check (
    nombramiento <> 'anciano' or not (caps ?| array['lectura','discurso','demo'])
  )
);

create table if not exists semanas (
  id               text not null,          -- fecha del lunes, p. ej. 2027-03-01
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  datos            jsonb not null,         -- cambios locales a la semana (tipo de semana, partes editadas)
  actualizado_en   timestamptz not null default now(),
  primary key (congregacion_id, id)
);

create table if not exists asignaciones (
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  semana_id        text not null,
  casilla          text not null,          -- presidente, p3, p3B, p8L, oracion_fin...
  persona          text,
  ayudante         text,
  fijo             boolean not null default false,
  actualizado_por  uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  primary key (congregacion_id, semana_id, casilla),
  foreign key (congregacion_id, persona)  references hermanos(congregacion_id, id) on delete set null (persona),
  foreign key (congregacion_id, ayudante) references hermanos(congregacion_id, id) on delete set null (ayudante),
  check (persona is null or ayudante is null or persona <> ayudante)
);
create index if not exists asignaciones_por_persona on asignaciones (congregacion_id, persona);

create table if not exists registro_cambios (
  id               bigserial primary key,
  congregacion_id  uuid not null,
  user_id          uuid default auth.uid(),
  tabla            text not null,
  accion           text not null,
  clave            text,
  antes            jsonb,
  despues          jsonb,
  fecha            timestamptz not null default now()
);
create index if not exists registro_por_fecha on registro_cambios (congregacion_id, fecha desc);

-- ---------- Funciones de permisos ----------
create or replace function mi_congregacion() returns uuid
  language sql stable security definer set search_path = public as
$$ select congregacion_id from usuarios where user_id = auth.uid() $$;

create or replace function mi_rol() returns text
  language sql stable security definer set search_path = public as
$$ select rol from usuarios where user_id = auth.uid() $$;

-- ---------- Registro de cambios (auditoría) ----------
create or replace function registrar_cambio() returns trigger
  language plpgsql security definer set search_path = public as
$$
declare
  fila jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into registro_cambios (congregacion_id, tabla, accion, clave, antes, despues)
  values (
    (fila->>'congregacion_id')::uuid,
    tg_table_name,
    lower(tg_op),
    coalesce(fila->>'semana_id' || '/' || (fila->>'casilla'), fila->>'id', fila->>'user_id'),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return null;
end
$$;

create or replace function marcar_actualizado() returns trigger language plpgsql as
$$ begin new.actualizado_en := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['hermanos','semanas','asignaciones','usuarios'] loop
    execute format('drop trigger if exists %I on %I', 'auditoria_' || t, t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function registrar_cambio()', 'auditoria_' || t, t);
  end loop;
  foreach t in array array['hermanos','semanas','asignaciones'] loop
    execute format('drop trigger if exists %I on %I', 'fecha_' || t, t);
    execute format('create trigger %I before update on %I for each row execute function marcar_actualizado()', 'fecha_' || t, t);
  end loop;
end $$;

-- ---------- Seguridad por filas ----------
alter table congregaciones   enable row level security;
alter table usuarios         enable row level security;
alter table hermanos         enable row level security;
alter table semanas          enable row level security;
alter table asignaciones     enable row level security;
alter table registro_cambios enable row level security;

drop policy if exists ver_mi_congregacion on congregaciones;
create policy ver_mi_congregacion on congregaciones for select using (id = mi_congregacion());
drop policy if exists admin_ajustes on congregaciones;
create policy admin_ajustes on congregaciones for update using (id = mi_congregacion() and mi_rol() = 'admin');

drop policy if exists ver_usuarios on usuarios;
create policy ver_usuarios on usuarios for select using (congregacion_id = mi_congregacion());
drop policy if exists admin_usuarios on usuarios;
create policy admin_usuarios on usuarios for all using (congregacion_id = mi_congregacion() and mi_rol() = 'admin')
  with check (congregacion_id = mi_congregacion() and mi_rol() = 'admin');

drop policy if exists ver_hermanos on hermanos;
create policy ver_hermanos on hermanos for select using (congregacion_id = mi_congregacion());
drop policy if exists admin_hermanos on hermanos;
create policy admin_hermanos on hermanos for all using (congregacion_id = mi_congregacion() and mi_rol() = 'admin')
  with check (congregacion_id = mi_congregacion() and mi_rol() = 'admin');

drop policy if exists ver_semanas on semanas;
create policy ver_semanas on semanas for select using (congregacion_id = mi_congregacion());
drop policy if exists editar_semanas on semanas;
create policy editar_semanas on semanas for all using (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'))
  with check (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'));

drop policy if exists ver_asignaciones on asignaciones;
create policy ver_asignaciones on asignaciones for select using (congregacion_id = mi_congregacion());
drop policy if exists editar_asignaciones on asignaciones;
create policy editar_asignaciones on asignaciones for all using (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'))
  with check (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'));

drop policy if exists ver_registro on registro_cambios;
create policy ver_registro on registro_cambios for select using (congregacion_id = mi_congregacion() and mi_rol() = 'admin');

-- ---------- Tiempo real: que todos vean los cambios al instante ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table asignaciones, semanas, hermanos; exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------- Progreso de los estudiantes (también en migraciones/002_progreso.sql) ----------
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
