# Refrigerants RFC (GRIT)

Aplicación web que sustituye al libro `RFC_Refrigerants.xlsx`: rolling forecast, stock por posición,
coste medio ponderado (WAC), coste y margen de cada venta, y cuota F-Gas (tCO2eq) de las compras de origen China.

- **Reglas de negocio**: [`docs/DOMAIN_RULES.md`](docs/DOMAIN_RULES.md) (fuente de verdad del motor de cálculo).
- **Plan y fases**: [`docs/PLAN.md`](docs/PLAN.md) · **decisiones**: [`docs/DECISIONS.md`](docs/DECISIONS.md) · **marca**: [`docs/BRAND.md`](docs/BRAND.md).
- **Puesta en producción y operación**: [`docs/PRODUCTION.md`](docs/PRODUCTION.md).

## Arquitectura en 30 segundos

- Next.js (App Router) + TypeScript estricto, Tailwind + shadcn/ui, next-intl (es/en), TanStack Query.
- Supabase: Postgres + Auth (email y contraseña) + RLS en todas las tablas. Migraciones en `supabase/migrations`.
- **La base de datos solo guarda datos de entrada.** Todo lo calculado (stock, WAC, coste, margen, cuota, KPIs, avisos)
  lo calcula el motor puro `src/engine/`, que el servidor ejecuta sobre los datos leídos de Supabase.
  El resultado se reutiliza entre peticiones mientras `data_version()` no cambie (ver `src/lib/data/engine-cache.ts`).
- Roles `admin`, `compras`, `comercial`, `consulta`: todos ven todo, cada uno edita su parte
  (matriz en `src/lib/permissions.ts`; la base de datos aplica las mismas reglas con RLS).

## Puesta en marcha local

Requisitos: Node 22+, un proyecto Supabase.

```bash
npm install
cp .env.example .env.local        # rellena las claves (Supabase > Project settings > API)
./node_modules/.bin/supabase link --project-ref <ref>
./node_modules/.bin/supabase db push --remote   # aplica las migraciones
npm run create-admin -- tu@email.com            # crea el primer administrador (contraseña temporal)
npm run dev
```

Variables de entorno (en `.env.local` y en Vercel):

| Variable                                                           | Dónde se usa                                                                |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | cliente y servidor (públicas)                                               |
| `SUPABASE_SECRET_KEY`                                              | **solo servidor** y scripts locales: alta de usuarios, exportación completa |
| `APP_URL`                                                          | URL pública, para los enlaces de recuperación de contraseña                 |

> **Windows**: si la ruta del proyecto contiene `&`, ejecuta npm con
> `NPM_CONFIG_SCRIPT_SHELL="C:\Program Files\Git\usr\bin\bash.exe"` (Git Bash).

## Comandos

| Comando                                       | Qué hace                                                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `start`             | desarrollo, build y servidor de producción                                            |
| `npm run lint` · `typecheck` · `format:check` | calidad de código                                                                     |
| `npm test`                                    | Vitest: motor de cálculo, parsers, exportaciones, avisos, cierre de año               |
| `npm run test:rls`                            | migraciones + RLS + funciones SQL sobre Postgres real en memoria (PGlite, sin Docker) |
| `npm run test:e2e`                            | Playwright (usa el proyecto Supabase de `.env.local`; limpia lo que crea)             |
| `npm run fixtures:extract`                    | extrae los valores calculados del Excel a `tests/fixtures/` (tests dorados)           |
| `npm run test:golden:db`                      | los tests dorados con los datos leídos de Supabase                                    |
| `npm run migrate:excel`                       | migración única Excel → Supabase (ya ejecutada; `-- --dry-run` valida sin escribir)   |
| `npm run db:types`                            | regenera `src/types/database.ts` desde el proyecto Supabase                           |

`data/` y `tests/fixtures/` están en `.gitignore`: contienen clientes y precios reales.

## Operación

- **Usuarios y roles**: pantalla _Usuarios_ (solo admin). Alta con contraseña temporal; la persona debe cambiarla al entrar.
- **Mes actual simulado**: se fija desde el RFC (solo admin) y afecta a todos; vacío = mes real (Europe/Madrid).
- **Avisos de rotura de stock**: dentro de la app (banner y Dashboard). No hay emails ni tareas programadas.
- **Cierre de año**: pantalla _Cierre de año_ (solo admin). Cuatro pasos: revisión, propuesta de stock y WAC,
  inventario real y confirmación. Se puede deshacer mientras no se registren movimientos en el año nuevo.
- **Exportaciones**: Excel y PDF desde cada vista; la exportación completa de tablas es solo para admin.
- **Copias de seguridad**: las gestiona Supabase (ver `docs/PRODUCTION.md`); la exportación completa a Excel
  sirve de copia adicional legible.
