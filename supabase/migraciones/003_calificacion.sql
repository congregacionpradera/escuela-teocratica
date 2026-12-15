-- Calificación de lecciones: excelente, bueno o regular (se aceptan los valores antiguos)
alter table progreso drop constraint if exists progreso_resultado_check;
alter table progreso add constraint progreso_resultado_check
  check (resultado in ('excelente','bueno','regular','logrado','seguir'));
update progreso set resultado = 'excelente' where resultado = 'logrado';
update progreso set resultado = 'regular' where resultado = 'seguir';
