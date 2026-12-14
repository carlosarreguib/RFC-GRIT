# Producción – checklist y operación

Entorno actual: Vercel (proyecto `rolling`, https://rolling-eta-five.vercel.app) + un único proyecto Supabase
(`eumeyyormlskafmdxsov`) para todo. Cada push a `main` despliega automáticamente.

## Checklist de puesta en producción

**Supabase**
- [x] Migraciones 1–10 aplicadas (`supabase db push --remote`); la 9 (`data_version`) y la 10 (políticas de lectura con InitPlan) son de rendimiento.
- [x] Datos migrados desde el Excel (66 productos, 352 empresas, 240 compras, 7.091 ventas; totales de control coinciden).
- [x] RLS activada en todas las tablas (test automático `tests/rls/rls.test.ts`).
- [ ] **Auth › Sign In / Providers: desactivar el registro público** (los usuarios los crea un admin).
- [ ] **Auth › URL Configuration**: Site URL = `https://rolling-eta-five.vercel.app`; Redirect URLs =
      `https://rolling-eta-five.vercel.app/**` y `http://localhost:3000/**` (necesario para el enlace de "olvidé mi contraseña").
- [ ] Auth › Password: longitud mínima y protección de contraseñas filtradas, según política de la empresa.
- [ ] Backups: el plan gratuito no incluye backups diarios descargables. Con plan Pro hay backups diarios (y PITR opcional);
      mientras tanto, usar la exportación completa a Excel (Configuración › Exportar todo) de forma periódica.

**Vercel**
- [x] Framework Next.js (`vercel.json`), variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
      `SUPABASE_SECRET_KEY`, `APP_URL` en el entorno *Production* (la secreta nunca como `NEXT_PUBLIC_`).
- [x] Cabeceras de seguridad (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy) en `next.config.ts`.
- [ ] Región de las funciones de Vercel cerca de la región de Supabase (Project settings › Functions) para reducir la latencia de la carga de datos.

**Aplicación**
- [x] Primer admin creado con `npm run create-admin` (contraseña temporal, cambio obligatorio en el primer acceso).
- [x] El bundle del cliente no contiene claves secretas (comprobado buscando los valores en `.next/static`).
- [x] Todas las server actions comprueban rol y validan la entrada con zod.

## Prueba de humo en producción

1. `/login` responde 200 y las cabeceras de seguridad están presentes.
2. `/api/alerts` y `/api/export/all` sin sesión no devuelven datos (redirigen a login o 401/403).
3. Entrar como admin: Dashboard, RFC, Compras, Ventas, Forecasts cargan; el banner de avisos aparece.
4. Descargar un Excel y un PDF del RFC.
5. Cerrar sesión.

## Operación

- **Migraciones nuevas**: `./node_modules/.bin/supabase db push --remote` (pide confirmación explícita en modo agente) y, después,
  `npm run db:types`; commit de `supabase/migrations` y `src/types/database.ts`.
- **Rendimiento**: el servidor guarda en memoria el último resultado del motor y lo reutiliza mientras `data_version()` no cambie.
  Cada instancia de Vercel tiene su propia copia; la primera petición tras un cambio recalcula (≈1–2 s con los datos actuales). Medido en local contra el proyecto real: primera carga del Dashboard ≈1,9 s, resto de pantallas ≈0,6–1,1 s y `/api/alerts` ≈0,2 s.
- **Restaurar un cierre de año equivocado**: pantalla *Cierre de año* › Deshacer (solo mientras no haya movimientos nuevos).
- **Usuario bloqueado / contraseña perdida**: un admin desactiva o reinicia la contraseña desde *Usuarios*. Si se pierde el único admin:
  `npm run create-admin -- email` (promociona o crea).
