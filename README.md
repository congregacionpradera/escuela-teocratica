# Escuela Teocrática · Congregación Pradera

[![Pruebas](https://github.com/congregacionpradera/escuela-teocratica/actions/workflows/pruebas.yml/badge.svg)](https://github.com/congregacionpradera/escuela-teocratica/actions/workflows/pruebas.yml)
[![Programa desde jw.org](https://github.com/congregacionpradera/escuela-teocratica/actions/workflows/actualizar-programa.yml/badge.svg)](https://github.com/congregacionpradera/escuela-teocratica/actions/workflows/actualizar-programa.yml)

Asignaciones de la reunión **Vida y Ministerio Cristianos** con rotación equitativa por roles, siguiendo las *Instrucciones para la reunión Vida y Ministerio Cristianos* (S-38).

**App:** https://congregacionpradera.github.io/escuela-teocratica/

## Qué hace
- **Programa automático:** cada lunes un proceso de GitHub Actions lee la *Guía de actividades* en jw.org, prueba que el programa nuevo cumpla las reglas y lo publica. Los meses nuevos aparecen solos.
- **Motor de asignaciones:** propone el mes completo respetando nombramientos, capacidades, ausencias y las reglas del S-38. Cada rol (presidir, Tesoros, perlas, conducir, lector, lectura…) rota de forma pareja entre quienes pueden hacerlo; quien no hace un rol no recibe partes de más.
- **Hoja para compartir** con auditorio principal y sala auxiliar, **mensajes individuales** por estudiante, **historial** con promedio, mínimo y máximo por grupo, y **modo administrador**.
- Se instala en el celular y funciona sin internet.

## Arquitectura

```
index.html · styles.css · app.js     Pantallas (sin lógica de reglas)
js/motor.js                          Motor de asignaciones: reglas S-38, historial, rotación, validación.
                                     Sin DOM ni almacenamiento: funciona en el navegador y en Node.
data/programa.js                     Semanas cargadas a mano (prioridad)
data/programa-auto.js                Semanas leídas de jw.org (generado)
data/congregacion.enc.json           Hermanos y capacidades, cifrados con AES-256-GCM (PBKDF2, 250 000 iteraciones)
tools/actualizar-programa.mjs        Lector de la Guía de actividades
tools/a-supabase.mjs                 Pasa un respaldo de la app a la base de datos compartida
supabase/esquema.sql                 Base de datos compartida: tablas, roles, seguridad por filas y auditoría
tests/                               Pruebas del motor y del lector de jw.org
supabase/pruebas.sql                 Pruebas de permisos de la base de datos
.github/workflows/                   Integración continua y actualización semanal del programa
```

## Calidad
Cada cambio que llega a GitHub corre automáticamente:
- **16 pruebas del motor y del lector** (`npm test`), por ejemplo:
  - ningún anciano en lectura o discursos de estudiante,
  - ayudantes del mismo sexo o de la familia,
  - una parte por persona por semana,
  - lo fijado con candado se conserva,
  - reparto parejo por rol con una congregación ficticia de 94 personas durante cuatro meses,
  - resultados reproducibles con semilla fija.
- **Pruebas de la base de datos** sobre PostgreSQL 16:
  - cada rol solo puede hacer lo suyo,
  - una congregación no ve los datos de otra,
  - las reglas del S-38 se protegen también en la base,
  - todo cambio queda registrado con autor, antes y después.

Las pruebas usan una congregación ficticia: en el repositorio no hay nombres reales sin cifrar.

## Desarrollo
Requiere Node 20 o superior. No hay dependencias que instalar.

```bash
npm run check    # sintaxis
npm test         # pruebas del motor y del lector
npm run programa # leer la Guía de actividades de jw.org
```

## Base de datos compartida (Supabase)
1. Crear un proyecto gratuito en https://supabase.com.
2. En **SQL Editor**, ejecutar `supabase/esquema.sql`.
3. En la app: Ajustes → *Respaldo sin cifrar*; luego `node tools/a-supabase.mjs respaldo.json > carga.sql` y ejecutar `carga.sql` en el SQL Editor. Ese archivo tiene nombres: no subirlo a GitHub.
4. Crear los usuarios (Authentication → Users) y su rol en la tabla `usuarios`: `admin`, `superintendente` o `lector`.
