# Escuela Teocrática · Congregación Pradera

App web (PWA estática) que asigna las partes de la reunión **Vida y Ministerio Cristianos** (jueves 6:30 p. m.),
con sala principal y sala auxiliar. Publicada en GitHub Pages:
https://congregacionpradera.github.io/escuela-teocratica/

El responsable habla español y a menudo por voz: responder en español, corto y claro.

## Estructura
- `index.html`, `app.js`, `styles.css`: la interfaz (pestañas Programa, Para compartir, Asignaciones, Hermanos, Estudiantes, Historial, Ajustes).
- `js/motor.js`: reglas S-38 y rotación (UMD, se prueba con Node).
- `js/lecciones.js`: lecciones th (Seamos mejores lectores y maestros, 1-20) y lmd (Ame a las personas, código 100 + lección, con punto); calificación excelente / bueno / regular.
- `js/datos.js`: sincronización con Supabase (REST, solo diferencias, cada 30 s).
- `js/solicitudes.js`: solicitudes de cambio del equipo (qué cambia, aplicar, resumen y aviso por WhatsApp).
- `js/config.js`: URL y clave publicable de Supabase (`activa: true`).
- `data/programa-auto.js`: lo genera `tools/actualizar-programa.mjs` leyendo la Guía de actividades de jw.org (workflow semanal `actualizar-programa.yml`, lunes).
- `supabase/`: esquema, RLS, auditoría (`registro_cambios`) y migraciones numeradas.
- `tests/`: `node:test` con una congregación ficticia; los de la nube usan PostgreSQL (`PGHOST`, `PGPORT`, `PGUSER`).

## Reglas de asignación (acordadas con la congregación)
- Rotación estricta por rol: nadie repite un rol (presidir, conducir, Tesoros, perlas, Necesidades…) mientras otro que puede hacerlo lo lleve menos veces.
- Ancianos y siervos quedan parejos en total: a quien no puede hacer cierta parte se le compensa con más de las que sí puede.
  Excepción: hermanos con `caps.sinCompensar` (casilla "Menos partes a propósito") se quedan con menos.
- Ancianos: nunca lectura de la Biblia, discursos de estudiante ni demostraciones; lector del estudio solo de respaldo (siervos primero).
- Perlas y consejero de la sala auxiliar: preferencia por siervos.
- Varones: todos lectura y discurso; oración y lector solo los marcados con esa capacidad.
- Hermanas marcadas solo como ayudantes no reciben parte principal.
- Las lecciones siempre se toman de la Guía (también en semanas editadas a mano).
- Calificación: si la última parte de un estudiante quedó en bueno o regular, en la siguiente se le recuerda esa lección (solo la inmediatamente anterior).
- Semanas especiales (visita, asamblea, Conmemoración): se elige cuál semana es y si se ajusta sola, queda en blanco (`enBlanco`, no se autoasigna) o se edita.
- Meses protegidos (`ajustes.mesesFijos`): ni Proponer ni Rehacer los cambian; los meses siguientes sí cuentan a quienes participaron.
- No disponibles (botón en Programa): se guardan como `ausencias` del hermano, por semanas completas. Reemplazos con ⇄: `Motor.sugerirReemplazo`.
- En cada estudiante se muestran sus últimas dos lecciones con calificación (`Lecciones.ultimas`).

## Seguridad y datos
- Nunca subir nombres reales al repositorio (es público). Las pruebas usan datos ficticios.
- Los nombres y asignaciones reales viven solo en Supabase. Los cambios de datos se entregan al responsable como SQL para pegar en el SQL Editor.
- Nunca usar ni guardar la clave secreta de Supabase (`sb_secret_…`).
- El usuario del equipo programa, asigna, califica, anota ausencias y protege meses (rol `superintendente`). Los cambios en hermanos, nombramientos, ajustes y desproteger meses los **pide** (`js/solicitudes.js`, tabla `solicitudes`) y se aplican cuando el administrador los aprueba; el aviso es un enlace `wa.me` al número `ajustes.avisoWhatsApp`, sin nombres de terceros. El equipo no ve ningún botón ni clave de administrador (así lo pidió Hayder): el responsable entra desde la pantalla de inicio con su usuario, y solo él edita partes (usuario `administrador`, rol `admin`; activación: `supabase/migraciones/005_modo_administrador.sql`). Usuario sencillo: "equipo escuela" → `equipoescuela@congregacionpradera.app`.

## Al publicar
1. `npm test` (y con PostgreSQL si se tocan `datos.js` o `supabase/`).
2. Subir la versión del caché en `sw.js` (`const C="etp-vNN"`).
3. Commit y push a `main`: GitHub Pages publica solo.
4. Confirmaciones dentro de la app con `confirmar()`, nunca `confirm()`/`alert()` del navegador.
