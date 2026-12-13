-- Solo para pruebas locales y en GitHub Actions: imita lo mínimo de Supabase (auth.users, auth.uid() y el rol authenticated).
-- En Supabase real NO se usa: Supabase ya trae todo esto.
-- Imitación mínima de Supabase: esquema auth, auth.uid() y el rol authenticated
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role authenticated nologin;
grant usage on schema public, auth to authenticated;
