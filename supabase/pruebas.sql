-- Pruebas de la base de datos: permisos por rol, aislamiento entre congregaciones,
-- reglas del S-38 protegidas por la base de datos y registro de cambios.
-- Se corren sobre una base vacía con supabase/auth-local.sql + supabase/esquema.sql.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- Datos de prueba (como administrador del servidor)
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'),
                              ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
insert into congregaciones (id, nombre) values ('11111111-1111-1111-1111-111111111111', 'Pradera'), ('22222222-2222-2222-2222-222222222222', 'Otra');
insert into usuarios values
  ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', '11111111-1111-1111-1111-111111111111', 'Superintendente', 'superintendente'),
  ('00000000-0000-0000-0000-00000000000c', '11111111-1111-1111-1111-111111111111', 'Solo ver', 'lector'),
  ('00000000-0000-0000-0000-00000000000d', '22222222-2222-2222-2222-222222222222', 'De otra congregación', 'admin');
insert into hermanos (id, congregacion_id, nombre, sexo, nombramiento, caps) values
  ('anciano-1', '11111111-1111-1111-1111-111111111111', 'Anciano 1', 'H', 'anciano', '{"presidente":true}'),
  ('varon-1',   '11111111-1111-1111-1111-111111111111', 'Varón 1',   'H', 'publicador', '{"lectura":true}'),
  ('hermana-1', '11111111-1111-1111-1111-111111111111', 'Hermana 1', 'M', 'publicador', '{"demo":true}'),
  ('otro-1',    '22222222-2222-2222-2222-222222222222', 'De otra',   'H', 'anciano', '{}');

create or replace function como(usuario text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', usuario, false); execute 'set role authenticated'; end $$;
create or replace function afirmar(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'FALLÓ: %', msg; end if; raise notice 'ok: %', msg; end $$;
grant execute on function como(text), afirmar(boolean, text) to authenticated;
set client_min_messages = notice;

-- 1. El superintendente ve solo su congregación y puede armar el programa
select como('00000000-0000-0000-0000-00000000000b');
select afirmar((select count(*) from hermanos) = 3, 'el superintendente ve solo los 3 hermanos de su congregación');
insert into asignaciones (congregacion_id, semana_id, casilla, persona) values ('11111111-1111-1111-1111-111111111111', '2027-01-04', 'presidente', 'anciano-1');
select afirmar((select count(*) from asignaciones) = 1, 'el superintendente puede asignar');
do $$ begin
  begin update hermanos set activo = false where id = 'varon-1';
    perform afirmar((select activo from hermanos where id = 'varon-1'), 'el superintendente NO puede cambiar hermanos');
  end;
end $$;
reset role;

-- 2. El usuario de solo lectura no puede cambiar nada
select como('00000000-0000-0000-0000-00000000000c');
select afirmar((select count(*) from asignaciones) = 1, 'el lector ve el programa');
do $$ begin
  begin
    insert into asignaciones (congregacion_id, semana_id, casilla, persona) values ('11111111-1111-1111-1111-111111111111', '2027-01-04', 'p3', 'varon-1');
    raise exception 'FALLÓ: el lector pudo asignar';
  exception when insufficient_privilege then perform afirmar(true, 'el lector NO puede asignar');
  end;
end $$;
reset role;

-- 3. Otra congregación no ve nada de Pradera
select como('00000000-0000-0000-0000-00000000000d');
select afirmar((select count(*) from hermanos) = 1 and (select count(*) from asignaciones) = 0, 'otra congregación no ve los datos de Pradera');
reset role;

-- 4. El administrador cambia hermanos y ve el registro de cambios
select como('00000000-0000-0000-0000-00000000000a');
update hermanos set activo = false where id = 'varon-1';
select afirmar(not (select activo from hermanos where id = 'varon-1'), 'el administrador puede cambiar hermanos');
select afirmar((select count(*) from registro_cambios where tabla = 'asignaciones' and accion = 'insert'
                and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'el registro guarda quién hizo cada asignación');
select afirmar((select (antes->>'activo')::boolean and not (despues->>'activo')::boolean from registro_cambios
                where tabla = 'hermanos' and clave = 'varon-1' order by id desc limit 1), 'el registro guarda el antes y el después');
reset role;

-- 5. Reglas del S-38 protegidas por la base de datos
do $$ begin
  begin
    insert into hermanos (id, congregacion_id, nombre, sexo, nombramiento, caps) values ('h2', '11111111-1111-1111-1111-111111111111', 'X', 'M', 'publicador', '{"lectura":true}');
    raise exception 'FALLÓ: una hermana quedó con lectura de la Biblia';
  exception when check_violation then perform afirmar(true, 'una hermana no puede tener partes de varón');
  end;
  begin
    insert into hermanos (id, congregacion_id, nombre, sexo, nombramiento, caps) values ('a2', '11111111-1111-1111-1111-111111111111', 'Y', 'H', 'anciano', '{"lectura":true}');
    raise exception 'FALLÓ: un anciano quedó con lectura de la Biblia';
  exception when check_violation then perform afirmar(true, 'un anciano no puede tener partes de estudiante');
  end;
end $$;

select 'TODAS LAS PRUEBAS DE LA BASE DE DATOS PASARON' as resultado;
