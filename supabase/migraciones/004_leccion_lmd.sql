-- Lecciones de las demostraciones: folleto "Ame a las personas: haga discípulos" (lmd) → código 101-112
alter table progreso drop constraint if exists progreso_leccion_check;
alter table progreso add constraint progreso_leccion_check
  check (leccion between 1 and 20 or leccion between 101 and 112);
