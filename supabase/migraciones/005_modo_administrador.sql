-- 005 · Modo administrador con contraseña propia
--
-- ANTES de ejecutar: en Supabase → Authentication → Users → Add user, crear
--   correo: administrador@congregacionpradera.app   (con la contraseña de administrador y "Auto Confirm User")
-- Después pegar este archivo completo en SQL Editor → Run. Se puede repetir sin problema.
--
-- Resultado: el usuario del equipo programa, asigna, califica y anota ausencias; la lista de hermanos,
-- los nombramientos y los ajustes los pide el equipo y solo se aplican cuando el administrador los aprueba.
begin;

-- ---------- Lo que el equipo puede hacer sin ser administrador (también en migraciones/005_modo_administrador.sql) ----------
-- Anotar ausencias y notas de un hermano, sin poder cambiar su nombramiento ni lo que puede hacer
create or replace function guardar_ausencias(p_hermano text, p_ausencias jsonb, p_notas text) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  if coalesce(mi_rol(), '') not in ('admin','superintendente') then
    raise exception 'permission denied: solo el equipo puede anotar ausencias' using errcode = '42501';
  end if;
  if p_ausencias is null or jsonb_typeof(p_ausencias) <> 'array' then raise exception 'ausencias no válidas'; end if;
  update hermanos set ausencias = p_ausencias, notas = coalesce(p_notas, '')
   where id = p_hermano and congregacion_id = mi_congregacion();
  if not found then raise exception 'no existe ese hermano'; end if;
end
$$;
-- Proteger un mes. Quitar la protección cambia los ajustes, y eso solo lo hace el administrador
create or replace function proteger_mes(p_mes text) returns void
  language plpgsql security definer set search_path = public as
$$
begin
  if coalesce(mi_rol(), '') not in ('admin','superintendente') then
    raise exception 'permission denied: solo el equipo puede proteger un mes' using errcode = '42501';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'mes no válido'; end if;
  update congregaciones
     set ajustes = jsonb_set(ajustes, '{mesesFijos}', coalesce(ajustes->'mesesFijos', '[]'::jsonb) || to_jsonb(p_mes))
   where id = mi_congregacion() and not coalesce(ajustes->'mesesFijos', '[]'::jsonb) ? p_mes;
end
$$;
revoke execute on function guardar_ausencias(text, jsonb, text), proteger_mes(text) from public;
grant execute on function guardar_ausencias(text, jsonb, text), proteger_mes(text) to authenticated;

-- Solicitudes: el equipo pide un cambio y el administrador lo aprueba o lo rechaza
create table if not exists solicitudes (
  id               uuid primary key default gen_random_uuid(),
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  tipo             text not null check (tipo in ('agregar','cambiar','quitar','ajustes')),
  clave            text not null,
  nombre           text not null default '',
  antes            jsonb not null default '{}'::jsonb,
  datos            jsonb not null default '{}'::jsonb,
  pide             text not null check (length(trim(pide)) between 1 and 80),
  motivo           text not null default '' check (length(motivo) <= 500),
  estado           text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  pedida_por       uuid default auth.uid(),
  creada_en        timestamptz not null default now(),
  resuelta_en      timestamptz
);
create index if not exists solicitudes_por_fecha on solicitudes (congregacion_id, creada_en desc);
alter table solicitudes enable row level security;
grant select, insert, update on solicitudes to authenticated;
drop policy if exists ver_solicitudes on solicitudes;
create policy ver_solicitudes on solicitudes for select using (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente'));
drop policy if exists pedir_solicitudes on solicitudes;
create policy pedir_solicitudes on solicitudes for insert
  with check (congregacion_id = mi_congregacion() and mi_rol() in ('admin','superintendente') and estado = 'pendiente');
drop policy if exists resolver_solicitudes on solicitudes;
create policy resolver_solicitudes on solicitudes for update using (congregacion_id = mi_congregacion() and mi_rol() = 'admin')
  with check (congregacion_id = mi_congregacion() and mi_rol() = 'admin');
drop trigger if exists auditoria_solicitudes on solicitudes;
create trigger auditoria_solicitudes after insert or update or delete on solicitudes for each row execute function registrar_cambio();

do $$
declare cong uuid; adm uuid;
begin
  select u.congregacion_id into cong from usuarios u join auth.users a on a.id = u.user_id where a.email = 'equipoescuela@congregacionpradera.app';
  if cong is null then raise exception 'No se encontró el usuario del equipo. No se cambió nada.'; end if;
  select id into adm from auth.users where email = 'administrador@congregacionpradera.app';
  if adm is null then raise exception 'Primero crea el usuario administrador@congregacionpradera.app en Authentication → Users. No se cambió nada.'; end if;
  insert into usuarios (user_id, congregacion_id, nombre, rol) values (adm, cong, 'Administrador', 'admin')
    on conflict (user_id) do update set congregacion_id = excluded.congregacion_id, rol = 'admin';
  update usuarios set rol = 'superintendente' where user_id = (select id from auth.users where email = 'equipoescuela@congregacionpradera.app');
end $$;
commit;
