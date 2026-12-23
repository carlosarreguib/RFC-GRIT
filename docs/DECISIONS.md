# Decisiones técnicas

## Rejilla tipo Excel (Fase 6) – `react-datasheet-grid`

Requisitos del plan: licencia válida para uso comercial interno, virtualización (≥ 10 000 filas), edición en línea, editores desplegables/fecha/número, **copiar y pegar rangos desde Excel**, columnas fijas, filtros y orden por columna.

| Candidata | Licencia | React 19 | Pegar/copiar rangos | Veredicto |
|---|---|---|---|---|
| **react-datasheet-grid 4.11** | MIT | sí (peer ^19) | **incluido** (copia y pega bloques TSV) | **elegida** |
| Glide Data Grid 6.0 | MIT | no (peer ≤ 18) | copiar sí; pegar propio | descartada: sin soporte React 19; canvas, editores desplegables/fechas por código |
| AG Grid Community 37 | MIT | sí | selección de rangos y portapapeles de rangos son **Enterprise** | descartada por el criterio del plan |
| Handsontable | no comercial | – | sí | descartada: licencia |
| TanStack Table + Virtual | MIT | sí | todo a mano | descartada: coste de construir la edición y el portapapeles |

Cómo cubre los requisitos: virtualiza filas y columnas con TanStack Virtual (la carga con 3 500 filas × 30 columnas es fluida); columnas propias (`createTextColumn` + parsers por idioma); pegado de rangos nativo; solo el número de fila queda fijo (el gutter de la librería): las columnas de datos no se pueden congelar porque la virtualización de columnas desmonta las que salen de la vista; filtros y orden por columna y buscador global se implementan sobre los datos (la librería no los trae).

Lecciones: `DataSheetGrid` (por defecto) es la variante **estática** y congela `columns`, `rowClassName` y `createRow` en el primer render; hay que usar `DynamicDataSheetGrid`. Los valores de las celdas viven en `<input>`, no en `textContent` (los tests deben leer `inputValue`).

## Guardado por fila (Fase 6)
- Cada fila se valida en el cliente (mismas funciones que el servidor) y se guarda sola cuando es válida (debounce 450 ms); una fila inválida no se guarda y queda marcada en rojo.
- Concurrencia optimista: la acción compara `updated_at`; si cambió, devuelve `conflict` y la rejilla avisa sin sobrescribir.
- Tras guardar, el cliente refresca (TanStack Query) las columnas calculadas, que salen del motor en el servidor.

## Rol y usuarios (Fase 4)
`profiles.role` es la fuente de verdad. GoTrue fija `app_metadata` **después** del insert, así que el trigger crea todos los perfiles como `consulta` y el servidor escribe el rol explícitamente.

## Gráficos y vistas de solo lectura (Fase 7)
- Gráficos con Recharts siguiendo la guía de visualización: barras ≤ 24 px con extremo redondeado, líneas de 2 px, una sola escala por gráfico (nunca doble eje), leyenda cuando hay ≥ 2 series, línea de referencia discontinua (cuota anual, cero), rejilla discreta y **vista en tabla** bajo cada gráfico. Colores en variables CSS (`--viz-1…4`, con variante oscura), en el orden categórico fijo (azul, naranja, aguamarina, amarillo).
- Los filtros del Dashboard y de los calendarios viven en la URL: la página se vuelve a renderizar en el servidor y la vista se puede compartir.
- "Mes actual simulado" = `settings.current_month_override`; es global (afecta a todos) y solo lo cambia un admin desde el RFC.
- Las cifras se muestran con 1 decimal como máximo en los calendarios de kg y con decimales fijos en las tablas de cuota (tCO2eq).

## Exportaciones (Fase 8)
- Un único punto de entrada: `GET /api/export/<dashboard|rfc|purchase-forecast|sales-forecast|all>?format=xlsx|pdf&<filtros>` (los filtros son los de la URL de la pantalla, así el fichero contiene lo que se ve) y `POST /api/export/<purchases|sales>` con los ids de las filas que la rejilla está mostrando (búsqueda, filtros y orden incluidos).
- Excel con `exceljs` en el servidor: cabecera en negrita con filtro y fila fija, anchos, formatos numéricos (kg `#,##0.000`, importes `#,##0.00`, porcentajes `0.0%`) y fechas reales; las cabeceras salen en el idioma del usuario. La exportación completa (solo admin) trae cada tabla de entrada en su hoja, con Compras y Ventas en el orden de columnas del Excel original.
- PDF con `@react-pdf/renderer` (A4 vertical desde 2026-12-23; antes apaisado). Las tablas ajustan el ancho de cada columna a su contenido y, si no caben, reducen la letra (mínimo 5,5 pt) en lugar de salirse del margen; en el PDF el stock se muestra con 1 decimal y las previsiones en kg enteros (pantalla y Excel conservan sus decimales); los gráficos del Dashboard van uno por fila a todo el ancho. La oferta del cotizador mantiene su diseño. Resto: cabecera con nombre de la app, fecha y hora (Europe/Madrid) y usuario; pie con paginación. Los gráficos del Dashboard se dibujan con primitivas SVG del propio PDF (no se pasa por imagen). Solo se usan caracteres que tiene Helvetica (sin ≠, →, ≥).
- Los tests leen de vuelta los ficheros generados (exceljs y `unpdf`) y comparan las cifras con las de la sección 10.

## Avisos de rotura y guías de interfaz (Fase 9)
- Los avisos no se guardan: `stockAlerts(rfc)` (motor) los deriva del RFC en cada petición. Sin tablas, sin cron, sin email.
- Las posiciones con rotura y apertura pendiente de inventario salen en un aviso aparte y más suave (no se ocultan: el KPI del Dashboard las cuenta). Cambiarlo es un cambio de presentación, no de regla de negocio.
- Se aplicaron las guías `web-design-guidelines` (instaladas con `npx skills add vercel-labs/agent-skills`, no versionadas): enlace de salto al contenido, `transition` explícito en lugar de `transition-all`, `prefers-reduced-motion`, `color-scheme`/`theme-color`, `text-wrap: balance`, `touch-action: manipulation`, `translate="no"` en el nombre de marca, iconos decorativos con `aria-hidden` y botones con `aria-expanded`.

## Cierre de año guiado (Fase 10)
- Pantalla `/year-close`, solo admin (menú oculto y acceso denegado al resto). Cuatro pasos: revisión previa (avisos que no bloquean), propuesta (stock de cierre y WAC del último mes del año RFC, `closeProposal` en el motor), inventario real (kg y €/kg editables con diferencias) y confirmación (con cuota del año nuevo opcional).
- Una línea Opening por posición del RFC: producto de stock (el grado aerosol para la posición aerosol) y origen EU/CN (EU en las posiciones sin split, como en las aperturas importadas), fecha = nueva `opening_date`, `source = 'Year close'`. Stock proyectado negativo o sin calcular se propone como 0 kg y queda marcado. Las posiciones sin stock se crean con qty 0 (el RFC las trata como "pendiente de inventario", igual que las aperturas con qty 0 ya existentes).
- La confirmación es una sola transacción en Postgres: `close_year(p_lines, p_quota, p_snapshot)` (security invoker: RLS la deja solo para admin). El servidor recalcula la propuesta y solo acepta del cliente los kg y el coste por posición; rechaza el cierre si el cliente tiene una fecha de apertura desactualizada o si ya existen Opening en la fecha nueva.
- El snapshot de `year_closes` guarda por posición lo propuesto y lo final, los ids de las Opening creadas y la cuota anterior.
- Deshacer (`undo_year_close`): solo el último cierre no deshecho y solo si `settings.opening_date` sigue siendo la del cierre y no se ha creado, después del cierre, ninguna compra ni venta con fecha del año nuevo (las previsiones que ya existían antes del cierre no cuentan). Borra las Opening creadas, restaura la fecha y la cuota anterior y marca `undone_at`; el histórico de cierres se conserva.
- El histórico de líneas no se toca: las Opening del año cerrado siguen en la base de datos y el motor solo lee las del primer mes del año RFC activo.

## Endurecimiento y rendimiento (Fase 11)
- Cabeceras de seguridad en `next.config.ts` (CSP con `'unsafe-inline'` para scripts y estilos porque Next y Tailwind inyectan inline, y solo el propio origen y Supabase para conexiones; HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`).
- Caché del motor: el servidor guarda en memoria el último `EngineResult` y lo reutiliza mientras `data_version()` (una consulta que hace un hash de las tablas de entrada) no cambie. Sin esa función (migración sin aplicar) se recalcula en cada petición. Todos los usuarios activos leen los mismos datos (RLS), así que el resultado se comparte; la llamada a `data_version()` exige sesión.
- El cuello de botella de la primera carga era RLS: `using (is_active_user())` se evaluaba por fila. Con `(select is_active_user())` se evalúa una vez por consulta (migración 10, mismas reglas de acceso).
- Accesibilidad: auditoría automática axe (WCAG 2.1 A/AA) en login y las 11 pantallas (`tests/e2e/a11y.spec.ts`). Las celdas de las rejillas se nombran con el encabezado de su columna, las regiones con scroll son accesibles por teclado, y se corrigieron contrastes.
- Estados de error y vacío: `error.tsx`, `global-error.tsx`, `not-found.tsx` y `loading.tsx` traducidos.

## Revisión de la interfaz y logo de GRIT (2026-12-14)
- Logo oficial de GRIT (PNG con fondo transparente, `src/assets/brand/`) en el menú lateral, la cabecera móvil, las pantallas de acceso, el favicon y la cabecera de los PDF. Los colores de marca pasan a ser los medidos sobre el logo (ver `docs/BRAND.md`).
- Menú lateral agrupado en Operación / Datos maestros / Administración y fijo al desplazar la página.
- Tablas de datos maestros (`EditableTable`): lo que no se puede editar (rol sin permiso o clave de una fila existente) se lee como texto, no como campo desactivado; "Guardar" y "Descartar" solo aparecen en filas con cambios (resaltadas); cifras alineadas a la derecha; cabecera fija dentro de un contenedor con scroll; estado vacío.
- Dashboard: los 16 indicadores se agrupan en cuatro bloques (volumen, precios y margen, pipeline, stock y cuota) y se marcan en rojo las roturas, el margen negativo o la cuota superada. La barra de filtros muestra cuántos hay activos y pliega los secundarios ("Más filtros"), que se abren solos si alguno está en uso.
- Usuarios: la lista va antes del formulario de alta; la contraseña temporal se asigna desde un botón que despliega el campo.
- Cada pantalla tiene su título de pestaña ("Productos · Refrigerants RFC").

## Formatos de envase, clasificación de seguridad y cifras (2026-12-18)
- Formatos de envase del cotizador, de menor a mayor: 12L, 27L, 61L, Botellón horizontal, Botellón vertical, Medio ISO Tank e ISO Tank (en inglés: 12L, 27L, 61L, Horizontal Drum, Vertical Drum, Half ISO Tank, ISO Tank). Migraciones `20261218000001` y `20261218000002`; sustituyen a Bidón y Botellón.
- `products.safety_class` (A1, A2L, A2, A3, opcional) se edita en Productos y sale en la oferta con una nota (ISO 817 / ASHRAE 34). Los valores precargados salen de ASHRAE 34 y hay que revisarlos.
- Cifras en pantalla, Excel y PDF: los precios y costes en €/kg llevan **2 decimales**; el resto de importes (€, k€, margen, valor de stock, €/tCO2eq) y la cuota (tCO2eq) van **sin decimales y redondeados** (no truncados; `Intl.NumberFormat` redondea). Toneladas, kg y porcentajes no cambian. Solo es presentación: la base de datos y el motor conservan toda la precisión.

## Rol «cotizador» (2026-12-18)
- Nuevo rol `cotizador` para quien solo debe generar ofertas: usa la calculadora, genera el PDF/Excel y confirma (crea la oferta numerada y sus ventas Quotation, como el comercial), ve sus propias ofertas y gestiona su cuenta (contraseña e idioma). Nada más: el resto de pantallas, exportaciones y APIs le devuelven al Cotizador (o 403).
- Solo ve lo que ve el cliente: en la calculadora no hay costes, royalty, envío, margen, beneficio, reparto CN, tCO2eq ni cuota. Lo que no ve tampoco llega a su navegador (el servidor no envía `costs` ni `quotaRemaining`, ni el coste estándar de los productos).
- Seguridad en base de datos (migraciones `20261218000003` y `20261218000004`): `can_read_data()` sustituye a `is_active_user()` en todas las políticas de lectura, así que el rol no lee ninguna tabla (solo su perfil). El servidor lee por él con el cliente privilegiado (`dataClient`) y solo pasa campos seguros. `confirm_quote` pasó a `security definer` y comprueba el rol (admin, comercial o cotizador): es la única vía de escritura de este rol.
- Si falta el coste de algún componente al confirmar, el cotizador recibe un aviso genérico («faltan datos internos, avisa a un administrador»), no el detalle.
- Cada pantalla nueva debe llamar a `requireUser()` (rechaza al cotizador por defecto); solo el shell, el Cotizador y la cuenta usan `requireUser({ allowQuoteOnly: true })`.

## Oferta: precio del gas, tasa UE, IGF, envases, depósito y portes (2026-12-18)
- Reglas en `DOMAIN_RULES.md` §12. Migración `20261218000005`.
- En cada línea se teclean nº de envases, kg por envase y **precio del gas** (sin tasa ni IGF); la tasa UE y el IGF se calculan y cada línea tiene su casilla para cobrarlos. Lo no marcado no se cobra ni sale en la oferta. Por defecto las dos casillas están **desmarcadas**.
- La venta creada al confirmar lleva precio = gas + tasa UE si se cobra; el IGF (impuesto) no es ingreso. `quote_lines.base_price` cambió de significado (antes: precio con tasa); no había ofertas guardadas.
- IGF: 15 €/tCO2eq × GWP para GWP ≥ 150, con tope de 100 €/kg; el tipo es editable en Configuración → Ofertas. Productos muestra la columna IGF calculada (no se guarda).
- La oferta (PDF y Excel, igual para todos los roles) no lleva importes ni totales: solo las líneas y debajo el depósito por tipo de envase y una línea de portes. Admin y comercial siguen viendo en la calculadora sus columnas internas.
- Depósito por envase en Configuración → Formatos (12L 50 €, 27L 90 €, 61L 130 €). Portes por defecto en Configuración → Ofertas (30 € por debajo de 100 kg; incluidos desde 100 kg), editables en cada oferta.

## Condiciones generales de venta en la oferta (2026-12-18)
- Un único texto de la empresa, igual para todos los clientes, en español y en inglés: lo guarda un admin en Configuración → Ofertas (migración `20261218000006`).
- En la calculadora sale al final, ya relleno con el texto del idioma de la oferta. Solo para una operación puntual, el usuario lo cambia en esa oferta (no cambia el de la empresa) y puede restablecerlo. Al cambiar el idioma, si no se ha tocado, pasa al del otro idioma.
- PDF y Excel: al final, título y texto en gris claro, respetando los saltos de línea. La oferta confirmada guarda su texto (`quotes.terms`) y se regenera con él.

## Canal por línea de venta (2026-12-22)
- Un cliente de ES/PT puede comprar como Distribution o como Integration, así que el canal deja de depender solo del mercado. Migración `20261222000001`.
- `sales.channel` (editable en la rejilla de Ventas, junto a Mercado) y `companies.default_channel` (Empresas, columna Canal): al elegir el cliente en una línea se propone su canal; se puede cambiar.
- Si una línea no tiene canal (pegada desde Excel, creada por una oferta confirmada), el motor usa el canal del mercado. La migración rellenó todas las ventas y empresas existentes con el canal de su mercado, así que las cifras no cambian.

## Productos regenerados "R-xxx Reg" (2026-12-23)

- Los regenerados que se venden son productos propios, separados del virgen porque su coste es distinto: R-448A, R-23, R-134a, R-407C, R-427A, R-507A, R-404A, R-453A, R-410A, R-449A, R-442A, R-407F y R-422D, cada uno como "R-xxx Reg".
- Copian del virgen categoría, GWP, clase de seguridad y nombre comercial. No copian la receta: cada uno es una **posición de stock propia** (receta 100 % él mismo, sin reparto EU/CN, orden de stock 14–26 tras las 14 posiciones vírgenes), con su stock, su WAC y su línea en el RFC. Tienen su fila Opening de 0 kg a 2027-01-01 pendiente de inventario.
- Las 772 ventas históricas recicladas de esos 13 productos pasaron a su producto Reg (siguen marcadas como recicladas).
- Al elegir un producto Reg en las rejillas de compras y ventas se marca "reciclado" (se puede desmarcar); al volver a un producto no Reg se desmarca. Al confirmar una oferta, la venta se crea marcada si el producto es Reg y con el canal por defecto del cliente (`confirm_quote`, migración 20261223000001).
