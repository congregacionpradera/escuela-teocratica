-- Solo para pruebas locales y en GitHub Actions (Supabase real ya da estos permisos al rol authenticated).
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
