# PLAN.md – De Excel a aplicación web (Next.js + Supabase + Vercel)

Lee primero `CLAUDE.md` y `docs/DOMAIN_RULES.md`. Ejecuta las fases en orden. Al final de cada fase: tests + lint + typecheck + build en verde, resumen de lo hecho, criterios de aceptación cumplidos y **parar hasta mi OK**.

## Decisiones ya tomadas
- Usuarios con roles; **todos los roles ven todos los datos**; cada rol solo edita su parte (matriz abajo).
- Login solo con **email y contraseña** (Supabase Auth). Sin registro público: los usuarios los crea un admin.
- Edición de compras y ventas en **rejilla tipo Excel**.
- **Migración única** desde el Excel actual (no hace falta un importador permanente).
- Extras: exportar vistas a **Excel**, informes en **PDF**, **avisos de rotura de stock dentro de la app (sin email)** y **cierre de año guiado**.
- Interfaz en **español e inglés** con selector (español por defecto).
- Ya existen: repositorio en GitHub, proyecto en Vercel y proyecto en Supabase.

## Matriz de permisos (proponer como configuración en un único sitio)
| Acción | admin | compras | comercial | consulta | cotizador |
|---|---|---|---|---|---|
| Ver todo (datos, RFC, dashboard, informes, exportaciones) | ✓ | ✓ | ✓ | ✓ | – |
| Compras type Purchase y Adjustment | ✓ | ✓ | – | – | – |
| Compras type Opening | ✓ | – | – | – | – |
| Ventas type Sale | ✓ | – | ✓ | – | – |
| Ventas type Adjustment | ✓ | ✓ | – | – | – |
| Empresas (clientes / proveedores) | ✓ | ✓ | ✓ | – | – |
| Productos, recetas, listas, statuses, settings, cuotas | ✓ | – | – | – | – |
| Usuarios y roles | ✓ | – | – | – | – |
| Cierre de año | ✓ | – | – | – | – |
| Cotizador: calcular, generar la oferta y confirmarla (crea ventas Quotation) | ✓ | – | ✓ | – | ✓ (solo lo del cliente; solo sus ofertas) |
| Costes de cotización, tasa de cuota UE y formatos de envase | ✓ | – | – | – | – |


Rol `cotizador` (2026-12-18): solo ve el Cotizador (calculadora y sus propias ofertas) y su cuenta (cambiar contraseña, idioma). No lee ninguna tabla directamente (RLS) ni recibe costes, márgenes, reparto CN ni cuota; el servidor lee por él con la clave privada y pasa solo lo que sale en la oferta. El resto de pantallas y exportaciones le devuelven al Cotizador.
---

## Fase 0 – Preparación (la hago yo, tú solo verificas)
- Copiar `CLAUDE.md` en la raíz y `PLAN.md` + `DOMAIN_RULES.md` en `docs/`.
- Copiar el Excel a `data/RFC_Refrigerants.xlsx`.
- Variables de entorno en `.env.local` y en Vercel (comprueba en la documentación actual de Supabase si el proyecto usa claves *publishable/secret* o *anon/service_role* y nómbralas en consecuencia):
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (o ANON), `SUPABASE_SECRET_KEY` (o SERVICE_ROLE), `APP_URL` (Resend y CRON_SECRET descartados: sin emails ni cron).
- En Supabase Auth: desactivar el registro público y configurar las URLs de redirección (local y Vercel).
**Aceptación**: verificas que existen los ficheros y variables (sin imprimir valores secretos) y que `data/` y `tests/fixtures/` están en `.gitignore`.

## Fase 1 – Base del proyecto
- Crear la app Next.js (App Router, TS strict, ESLint, Tailwind, shadcn/ui), estructura de carpetas:
  `src/app`, `src/engine`, `src/lib/supabase`, `src/lib/excel`, `src/components`, `src/i18n`, `supabase/migrations`, `scripts`, `tests`.
- Configurar Vitest, Playwright, scripts npm de `CLAUDE.md`, Prettier.
- next-intl con `es` y `en`, selector de idioma en la cabecera y formato de números/fechas según locale (es: 1.234,5 · en: 1,234.5).
- Layout base: barra lateral con Dashboard, RFC, Compras, Ventas, Purchase Forecast, Sales Forecast, Productos, Empresas, Configuración, Usuarios.
- GitHub Actions: lint + typecheck + test en cada PR.
**Aceptación**: `npm run build` pasa; la app arranca, cambia de idioma y se despliega como preview en Vercel.

## Fase 2 – Motor de cálculo y tests dorados (sin base de datos)
Es la fase más importante: todo lo demás depende de que el motor replique el Excel.
- `src/lib/excel/parse.ts`: lector del Excel con `exceljs` que devuelve **solo los datos de entrada** (sección 11 de DOMAIN_RULES) con tipos del dominio. Se reutilizará en la migración.
- `scripts/extract-fixtures.ts` (`npm run fixtures:extract`): extrae los **valores calculados en caché** del Excel (exceljs `cell.result`) de Purchases, Sales, Products, RFC (B4:P51) y Dashboard a `tests/fixtures/*.json` (gitignored).
- `src/engine/`: módulos puros y tipados:
  - `types.ts` (entradas/salidas), `lines.ts` (R1–R9), `positions.ts` (derivación de posiciones), `rfc.ts` (stock, WAC, estados, resumen), `costing.ts` (R10–R12), `movements.ts` (lista unificada), `filters.ts` + `kpis.ts` (Dashboard), `forecasts.ts` (Purchase/Sales Forecast), `quality.ts` (controles), `index.ts` (`runEngine(input, { currentMonth })`).
- Tests (Vitest):
  - unitarios por regla con casos pequeños escritos a mano (incluye: consumo de previsiones, previsión caducada, umbral de pipeline, split EU/CN con y sin % manual, ze refrigerante/aerosol/mezcla inválida, WAC con stock negativo, coste no-stock con componente < 5 %, posiciones pendientes);
  - **dorados**: cargar el Excel con el parser, ejecutar el motor con currentMonth = 2026-12-01 y comparar línea a línea con los fixtures (tolerancia 1e-6) y con los valores de la sección 10. Las desviaciones de la sección 9 deben dar el valor corregido.
- Rendimiento: el motor completo con los datos reales debe ejecutarse en < 300 ms en Node.
**Aceptación**: todos los tests verdes; informe de diferencias = 0 salvo las desviaciones documentadas.

## Fase 3 – Base de datos, RLS y semillas
- Migraciones SQL (Supabase CLI) con, como mínimo:
  - `profiles` (id = auth.users.id, full_name, role enum admin/compras/comercial/consulta, rep_id, locale, alerts_opt_in, active).
  - `settings` (fila única), `quotas` (year PK).
  - `statuses` (name, basis enum, probability), `markets` (name, channel enum), `reps`, `incoterms`.
  - `companies` (name único, role enum, market_id).
  - `products` (campos de DOMAIN_RULES 1.4 + `aerosol_grade_product_id`), `recipe_components` (product_id, component_product_id, share, PK compuesta, check 0–1).
  - `purchases` (entrada de DOMAIN_RULES 11 + created_by/updated_by/timestamps; qty nullable solo en Opening).
  - `sales` (entrada + `eu_pct_by_component jsonb` {componente: 0–1} + `aerosol_pct` + auditoría mínima).
  - `stock_alert_state`, `alert_log`, `year_closes` (snapshot jsonb).
  - Checks de dominio (rangos, enums) y triggers `updated_at`.
- Función SQL `current_role()` y políticas RLS según la matriz (select para todo usuario autenticado y activo; insert/update/delete por rol y, en compras/ventas, por `type`).
- Semillas: statuses, markets, incoterms, reps, categorías, settings de DOMAIN_RULES 1.
- `npm run db:types` y cliente Supabase tipado (servidor, cliente y admin).
**Aceptación**: migraciones aplican en limpio; tests de RLS (con usuarios de prueba de cada rol) demuestran que cada rol solo puede escribir lo permitido.

## Fase 4 – Autenticación, usuarios e idioma
- Login con email y contraseña, "olvidé mi contraseña", cambio de contraseña, cierre de sesión. Rutas protegidas (consulta la forma actual recomendada por Next.js/Supabase para proteger rutas y refrescar la sesión).
- `scripts/create-admin.ts` (`npm run create-admin -- email`) para el primer admin.
- Página Usuarios (solo admin): crear usuario (email + contraseña temporal o invitación), asignar rol y comercial, activar/desactivar.
- Preferencia de idioma en el perfil (con cookie de respaldo).
**Aceptación**: e2e: admin crea un usuario "comercial", este entra, ve todo y no puede editar compras.

## Fase 5 – Migración inicial desde el Excel
- `scripts/migrate-from-excel.ts` (`npm run migrate:excel`), ejecutado en local con la clave secreta:
  - reutiliza el parser de la Fase 2; inserta en orden (listas → empresas → productos y recetas → settings/cuotas → compras → ventas) en lotes y en transacción;
  - se niega a ejecutarse si las tablas ya tienen datos salvo con `--reset`;
  - genera `data/migration-report.md`: recuentos (66 / 352 / 240 / 7 091), empresas o productos no resueltos, líneas con datos obligatorios vacíos y las 17 aperturas de 2027 con qty = 0.
- Verificación: cargar los datos **desde la BD**, ejecutar el motor y comparar con los mismos valores dorados de la Fase 2.
**Aceptación**: recuentos exactos y comparación con el Excel sin diferencias (salvo desviaciones documentadas).

## Fase 6 – Pantallas de datos (rejillas tipo Excel)
- Elegir la rejilla con estos requisitos: licencia válida para uso comercial interno, virtualización (≥ 10 000 filas), edición en línea, editores desplegables/fecha/número, **copiar y pegar rangos desde Excel**, columnas fijas, filtros y orden por columna. Evaluar primero Glide Data Grid (MIT). Si propones AG Grid, comprueba que el portapapeles y la selección de rangos no requieren licencia Enterprise. Justifica la elección antes de implementarla.
- **Compras** y **Ventas**:
  - columnas de entrada editables según rol; columnas calculadas (de la salida del motor) en gris y solo lectura; panel desplegable con los kg por posición de la línea;
  - en Ventas, columnas de % EU por componente con split y columna % aerosol, habilitadas solo cuando la receta del producto las necesita;
  - validación en vivo (sección 8 de DOMAIN_RULES) con celdas en rojo y mensajes; no se guarda una fila inválida;
  - alta, duplicar, borrar (con confirmación), pegado masivo con validación previa e informe de errores;
  - filtro por defecto: año actual y siguiente (opción "todo"), búsqueda, filtros por columna;
  - guardado por fila con control de concurrencia optimista (`updated_at`): si otro usuario la cambió, avisar;
  - tras cada guardado se recalcula el motor y se refrescan las columnas calculadas (las previsiones dependen de otras líneas).
- **Productos**: listado + ficha con editor de receta (suma ≤ 100 %, Self % calculado), y vista de coste de referencia y coste no-stock calculados.
- **Empresas**, **Configuración** (settings, statuses con probabilidad, mercados→canal, comerciales, incoterms, cuotas por año).
**Aceptación**: e2e: un comercial pega 3 líneas de venta desde el portapapeles, una con error queda marcada, las válidas se guardan y el RFC refleja el cambio.

## Fase 7 – RFC, Dashboard y calendarios
- **RFC**: resumen de stock (posiciones × 12 meses con primer mes de rotura, mínimo y mes del mínimo), resumen de WAC, y detalle por posición (bloque de DOMAIN_RULES 3.2–3.4) con estados en color. Selector de "mes actual" simulado para admin (equivale al override).
- **Dashboard**: filtros de 5.2, KPIs de 5.3, gráficos y bloques de 5.4 y 5.5, controles de calidad (5.6) con enlace a las líneas afectadas. Los filtros se reflejan en la URL (se pueden compartir).
- **Purchase Forecast** y **Sales Forecast** según secciones 6 y 7, con el formato de mes actual / meses futuros.
**Aceptación**: con los datos migrados y currentMonth = 2026-12-01, todas las cifras de la sección 10 aparecen en pantalla (test e2e que las compruebe).

## Fase 8 – Exportaciones Excel y PDF
- Excel (`exceljs`, en servidor): botón "Exportar" en cada rejilla y vista, respetando filtros, con formatos numéricos y cabeceras en el idioma del usuario. Exportación completa (todas las tablas en hojas separadas) para admin.
- PDF (`@react-pdf/renderer`, A4 apaisado): informe de Dashboard (filtros aplicados, KPIs, gráficos, alarmas), informe RFC (stock y WAC por posición) y calendarios de compras y ventas. Cabecera con nombre de la app, fecha/hora de generación y usuario.
**Aceptación**: los ficheros se abren correctamente; las cifras coinciden con la pantalla.

## Fase 9 – Avisos de rotura de stock en la app (sin email) – HECHA
Decisión 2026-12-14: no se envían emails ni hay tareas programadas. Los avisos se muestran solo en la interfaz.
- Banner visible en todas las pantallas de la app, calculado por el motor en cada petición (`/api/alerts`, sin estado en base de datos). Se carga después de la página para no retrasarla y se refresca al guardar datos o cambiar el mes simulado. Se puede plegar; la elección se guarda solo en el navegador.
- Roturas "reales" (banner rojo): posiciones, sin Totales, con stock final < 0 en el año RFC: primer mes, mínimo y mes del mínimo, con enlace al RFC.
- Posiciones con rotura **pendientes de inventario** (apertura sin cargar o con 0 kg): se listan aparte, en un aviso ámbar más suave, con enlace a Compras. Se muestran (no se ocultan) para que coincidan con el KPI del Dashboard.
- El bloque de alarmas del Dashboard marca también esas posiciones como "pendiente de inventario".
**Aceptación**: tests del motor con datos con y sin roturas, comparación con el Excel real (4 posiciones, todas pendientes de inventario) y e2e del banner.

## Fase 10 – Cierre de año guiado (solo admin)
Asistente en pasos:
1. **Revisión previa**: líneas con fecha pasada todavía en Quotation/Request/Forecast, aperturas pendientes, cuota del año siguiente sin informar.
2. **Propuesta**: para cada posición, stock de cierre del último mes del año RFC y su WAC.
3. **Inventario real**: el admin ajusta kg y coste por posición (precargados con la propuesta) y ve las diferencias.
4. **Confirmación**: en una transacción, crea las líneas Opening del nuevo año (producto + origen o grado, fecha = nueva opening_date, qty en kg, precio = coste), avanza `settings.opening_date` un año, pide la cuota del nuevo año y guarda un snapshot en `year_closes`.
5. **Deshacer**: posible mientras no se hayan creado movimientos en el nuevo año (borra esas Opening y restaura la fecha).
**Aceptación**: e2e en una base de prueba: cierre de 2027 → RFC 2028 arranca con los stocks confirmados y el histórico no cambia.

## Fase 11 – Endurecimiento y producción
- Revisión de seguridad: RLS de todas las tablas, ninguna clave secreta en el bundle del cliente, validación zod en todas las server actions, cabeceras de seguridad.
- Rendimiento: cachear la ejecución del motor por petición y revalidar tras escrituras; medir tiempos (objetivo: páginas < 1,5 s con los datos reales).
- Accesibilidad básica (teclado en la rejilla, contraste) y estados vacíos/errores traducidos.
- README con instalación, variables, migración, roles y operación (cierre de año, avisos).
- Despliegue a producción en Vercel, aplicar migraciones al proyecto Supabase de producción y ejecutar la migración de datos.
**Aceptación**: checklist de producción completa y prueba de humo en la URL de producción.

## Fase 12 – Cotizador (sustituye a «Quotation Tool – Refrigerants.xlsx»)
Decisiones del 2026-12-17. Reglas de cálculo en `docs/DOMAIN_RULES.md` §12.
- **Calculadora** (`/quotes`): cabecera (cliente, idioma, incoterm y lugar, fecha prevista, notas) y líneas (incluir, producto, formato, kg, precio por kg con la tasa incluida, royalty, contenedores y €/contenedor). Calcula en el navegador, con el motor, coste/kg, tasa, precio, beneficio, margen, tCO2eq CN y €/tCO2eq. Cada línea despliega su receta con el % CN editable por componente y el % de grado aerosol cuando la receta lleva ze. Totales de las líneas incluidas y cuota CN restante del año. **No se guarda nada** hasta confirmar.
- **Oferta para el cliente**: PDF y Excel en el idioma de la oferta (ES = EXW Avinyó, EN = DAP por defecto; incoterm elegible), sin costes ni márgenes. Se puede generar como borrador sin confirmar.
- **Confirmar**: la función SQL `confirm_quote` crea, en una transacción, la oferta numerada `Q-AAAA-NNNN` (año de la fecha prevista), sus líneas y una venta por línea: type Sale, status Quotation, fecha = fecha prevista, mercado del cliente, comercial del usuario, precio = precio por kg tecleado (con tasa) y notas «Oferta Q-…». El servidor recalcula todo y valida cada venta antes de escribir.
- **Ofertas confirmadas** (`/quotes/offers`): lista con importe, autor y estado actual de sus ventas; regenerar PDF/Excel y duplicar como borrador nuevo.
- **Costes de cotización** (`/quotes/costs`, solo admin): coste EU/CN por producto, con sugerencias (última compra por origen y WAC del mes actual) y botón «copiar». Precarga local con `node data/scripts/seed-quote-costs.mjs --apply` (fuera del repositorio).
- **Configuración**: `quota_fee_eur_per_t` (por defecto 3 €/tCO2eq) y formatos de envase.
**Aceptación**: tests del motor con las fórmulas de §12 sobre costes y precios de ejemplo (los reales no se versionan), tests RLS de las tablas nuevas y de `confirm_quote`, tests del documento de oferta en ES y EN y e2e: un comercial calcula R-410A, descarga el PDF borrador, confirma y la venta Quotation aparece con precio = base + tasa; un usuario consulta no puede confirmar ni editar costes.
