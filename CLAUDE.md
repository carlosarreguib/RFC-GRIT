# CLAUDE.md – Refrigerants RFC (app web)

## Qué es este proyecto

Aplicación web que sustituye al libro Excel `RFC_Refrigerants.xlsx` ("Refrigerants RFC – Rolling forecast, stock, cost and F-Gas quota model").
Una distribuidora de gases refrigerantes (HFC / HFO / HC) la usa para:

1. Registrar compras y ventas (incluido pipeline y previsiones).
2. Proyectar el stock mensual por posición (producto y, en algunos HFC, origen EU/CN) durante el año RFC.
3. Valorar el stock a coste medio ponderado (WAC) y calcular coste y margen de cada venta.
4. Controlar la cuota F-Gas (tCO2eq) consumida por las compras de origen China.

Documentos que debes leer antes de trabajar (y `docs/BRAND.md` cuando toques el diseño: colores corporativos de GRIT):

- `docs/PLAN.md` → fases, tareas, criterios de aceptación y checkpoints.
- `docs/DOMAIN_RULES.md` → reglas de negocio exactas (fuente de verdad del motor de cálculo) y valores de referencia para tests.

## Forma de trabajar

- Trabaja **fase a fase** según `docs/PLAN.md`. Al terminar cada fase: ejecuta tests, lint y build, resume lo hecho, enumera los criterios de aceptación cumplidos y **para y espera mi OK** antes de empezar la siguiente.
- Antes de empezar una fase, si algo de las reglas es ambiguo, pregúntame en lugar de suponer.
- No cambies reglas de negocio de `docs/DOMAIN_RULES.md` sin preguntarme. Si detectas una incoherencia, avísame.
- Commits pequeños y descriptivos, en inglés, **directamente en `main`**. No crear ramas ni PR (decisión de 2026-12-11).
- Consulta la documentación actual de cada librería (Next.js, Supabase, next-intl, etc.) antes de usarla: no asumas APIs de versiones antiguas.

## Stack

- Next.js (App Router, última versión estable) + TypeScript `strict`, runtime Node.js, despliegue en Vercel.
- Supabase: Postgres + Auth (email y contraseña) + RLS. Cliente con `@supabase/ssr`. Migraciones SQL con Supabase CLI en `supabase/migrations`. Tipos generados en `src/types/database.ts`.
- UI: Tailwind CSS + shadcn/ui. Rejilla editable tipo Excel (ver Fase 6 del plan). Gráficos: Recharts.
- Datos en cliente: TanStack Query. Validación: zod (compartida cliente/servidor).
- i18n: next-intl, locales `es` (por defecto) y `en`, selector en la cabecera, preferencia guardada en el perfil.
- Exportación: `exceljs` (Excel) y `@react-pdf/renderer` (PDF).
- Sin emails ni tareas programadas (decisión 2026-12-14): los avisos de rotura de stock se muestran solo dentro de la app (banner y Dashboard). Resend y Vercel Cron quedan descartados.
- Tests: Vitest (unitarios, motor de cálculo) y Playwright (e2e de flujos clave).

## Arquitectura (decisiones fijas)

- **En la base de datos solo se guardan datos de entrada.** Todo lo calculado (basis, kg contados, kg por posición, stock, WAC, coste, margen, cuota, KPIs) lo calcula el **motor de cálculo** en `src/engine/`.
- `src/engine/` es TypeScript puro: sin I/O, sin Supabase, sin React, determinista. Recibe datos maestros, líneas, ajustes y `currentMonth` (inyectable) y devuelve todos los resultados. Debe tener tests exhaustivos.
- El servidor carga todos los datos (paginando: PostgREST devuelve como máximo 1000 filas por petición), ejecuta el motor y sirve los resultados. Cachea por petición y revalida tras cada escritura.
- Las claves secretas de Supabase (service role / secret key) solo se usan en el servidor y en scripts locales, nunca en el cliente.
- RLS activado en **todas** las tablas. Las server actions comprueban además el rol.
- Fechas de mes como `date` (primer día del mes). Zona horaria de negocio: `Europe/Madrid`.
- Importes y cantidades en Postgres como `numeric`; en TS como `number`. Redondea solo al mostrar, salvo las reglas que indiquen redondeo explícito.
- Identificadores de código, tablas y columnas en inglés. Textos de interfaz siempre vía next-intl (nunca texto literal en componentes).

## Datos sensibles

- El Excel original va en `data/RFC_Refrigerants.xlsx` y la carpeta `data/` está en `.gitignore`. Contiene clientes y precios reales: no lo subas al repositorio ni copies sus datos a fixtures versionados. Los fixtures derivados van en `tests/fixtures/` (también en `.gitignore`).

## Comandos (actualízalos cuando existan)

- Existen: `npm run dev` · `build` · `lint` · `typecheck` · `test` (Vitest) · `test:e2e` (Playwright) · `format` · `format:check`
- `npm run fixtures:extract` (extrae los valores calculados del Excel a `tests/fixtures/`, necesario para los tests dorados; sin Excel/fixtures esos tests se omiten)
- `npm run test:rls` (migraciones + RLS sobre Postgres real en memoria con PGlite, sin Docker) · `npm run db:types:offline` (regenera `src/types/database.ts` desde las migraciones) · `npm run db:types` (contra el proyecto Supabase enlazado)
- `node data/scripts/seed-quote-costs.mjs [--apply] [--overwrite]` (precarga local de la tabla de costes del cotizador con la hoja Costs del Excel de cotización; vive en `data/`, fuera del repositorio; sin `--apply` solo informa)
- `npm run create-admin -- email` (crea o promociona al primer admin; usa `.env.local`)
- `npm run migrate:excel` (migración única Excel → Supabase, ya ejecutada; `-- --dry-run` valida sin tocar la base de datos) · `npm run test:golden:db` (tests dorados sobre los datos de Supabase; valores esperados en `tests/fixtures-db/`, gitignored, regenerables con `npm run fixtures:extract:db` tras cada recarga histórica; los tests dorados contra el Excel siguen en `npm test`)
- Scripts de Python que editen ficheros: usar `PYTHONUTF8=1` y `open(..., encoding="utf-8")` (con la codificación por defecto de Windows se corrompen los caracteres no ASCII y Turbopack falla con "failed to convert rope into string")
- e2e: Supabase limita los inicios de sesión por IP (~30 cada 5 min). Los specs guardan una sesión por rol (`tests/e2e/session.ts`) y la reutilizan; no hagas login en cada test. Los e2e de vistas fijan `settings.current_month_override = 2026-12-01` y lo restauran a `null`
- Rejilla: ver `docs/DECISIONS.md` (usar `DynamicDataSheetGrid`)
- Supabase CLI en esta versión: usar siempre `--remote` (`./node_modules/.bin/supabase db push --remote`)
- Los e2e de usuarios (`tests/e2e/users.spec.ts`) usan el proyecto Supabase real con usuarios `e2e-…@example.com` que borran al terminar; se omiten sin claves en `.env.local`
- El rol de un usuario vive en `profiles.role` (el trigger crea todos los perfiles como `consulta` porque GoTrue fija `app_metadata` después del insert): siempre escribirlo explícitamente al crear usuarios
- **Windows**: la ruta del proyecto contiene `&`, que rompe los shims `.cmd` de `npm run`. Ejecuta npm con `NPM_CONFIG_SCRIPT_SHELL` apuntando a Git Bash (`C:\Program Files\Git\usr\bin\bash.exe`). En CI (Linux) no hace falta.
