# DOMAIN_RULES.md – Reglas de negocio (réplica del Excel RFC_Refrigerants.xlsx)

Fuente de verdad del motor de cálculo (`src/engine/`). Cada regla indica de qué parte del Excel sale. Si una regla y el Excel no coinciden, manda este documento (las desviaciones intencionadas están en la sección 9).

Unidades: kg en las líneas; **t (mT) = kg / 1000** en el RFC; precios y WAC en €/kg; valor de stock en k€ = t × €/kg; cuota en tCO2eq = kg × GWP / 1000.

---

## 0. Glosario
- **Año RFC**: 12 meses empezando en `settings.opening_date` (hoy 01/01/2027).
- **Mes actual (`currentMonth`)**: primer día del mes de `settings.current_month_override` si existe; si no, primer día del mes de hoy (Europe/Madrid). Debe ser inyectable en el motor.
- **Status / Basis**: cada línea tiene un estado; el estado determina su *basis* (Confirmed, Forecast, Pipeline, Lost, Opening, Adjustment).
- **Counted kg**: kg que realmente cuentan para stock, importes contados y cuota.
- **Posición de stock**: unidad de inventario. Producto de stock + origen (solo para HFC con split EU/CN) o grado (refrigerante / aerosol en R-1234ze).
- **WAC**: coste medio ponderado móvil por posición y mes.
- **Reclaimed (Rec.)**: producto reciclado. En ventas, la *product key* añade " (Rec.)", salvo en los productos regenerados "R-xxx Reg", cuyo nombre ya lo indica (2026-12-23).
- **Canal**: propio de cada línea de venta (`sales.channel`, Integration o Distribution). Al elegir el cliente se propone su canal predeterminado (`companies.default_channel`), editable. Si la línea no tiene canal, se usa el del mercado (ES/PT → Integration; EU y Non-EU → Distribution). Cambio de 2026-12-22.

---

## 1. Datos maestros y valores semilla

### 1.1 Statuses (Excel: Lists!tblStatuses) – probabilidad editable por admin
| Status | Basis | Probability |
|---|---|---|
| Request | Pipeline | 0.10 |
| Quotation | Pipeline | 0.30 |
| Agreement | Pipeline | 0.70 |
| Forecast | Forecast | 1.00 |
| Purchase Order | Confirmed | 1.00 |
| Delivered | Confirmed | 1.00 |
| Lost | Lost | 0.00 |

### 1.2 Otras listas
- Tipos de compra: `Purchase`, `Opening`, `Adjustment`. Tipos de venta: `Sale`, `Adjustment`.
- Mercados → canal por defecto (solo si la línea no tiene canal propio): `ES/PT` → `Integration`; `EU` → `Distribution`; `Non-EU` → `Distribution`.
- Orígenes: `EU`, `CN`.
- Comerciales (reps): `FM`, `JT`, `MM`, `CA` (editable).
- Incoterms: `DAP`, `DDP`, `FCA`, `CPT`, `CIF`, `EXW`, `FOB`.
- Categorías: `HFC`, `HFO`, `HC`, `Others` (este orden se usa para ordenar calendarios).
- Reclaimed: `Yes` / `No` (en BD: boolean).
- Empresas: nombre único, rol (`Customer`, `Supplier`, `Both`), mercado (solo clientes).

### 1.3 Settings (Excel: Settings)
- `opening_date` = 2027-01-01
- `current_month_override` = null
- `pipeline_threshold` = 0.60 (null = desactivado)
- `quotas`: año 2023–2040 → cuota anual tCO2eq (hoy todas vacías).

### 1.4 Productos (Excel: Products!tblProducts, 66 productos)
Campos de entrada: `name` (único), `trade_name`, `category`, `is_stock`, `split_eu_cn`, `default_eu_pct` (0–1), `gwp_ar4`, `std_cost_eur_kg` (opcional), receta.

- **Productos de stock (14)**: R-134a, R-410A, R-125, R-32, R-227ea, R-1234ze, R-1234ze (A), R-1234yf, R-448A, R-449A, R-513A, R-454B, R-454C, R-455A.
- **Split EU/CN (5)**: R-134a, R-410A, R-125, R-32, R-227ea (default_eu_pct = 1).
- **Grado aerosol**: R-1234ze (A) es el grado aerosol de R-1234ze. Modélalo de forma genérica: `products.aerosol_grade_product_id` (en R-1234ze apunta a R-1234ze (A)).
- **Receta**: lista de (componente, share 0–1). Componentes posibles:
  - De stock (13): R-134a, R-410A, R-125, R-32, R-227ea, R-1234ze, R-1234yf, R-448A, R-449A, R-513A, R-454B, R-454C, R-455A. (El contenido de ze se registra siempre contra R-1234ze; R-1234ze (A) tiene receta 100 % R-1234ze.)
  - Base no-stock (7): CO2, R-143a, R-152a, R-290, R-600, R-600a, R-601a.
  - `self_pct` = max(0, 1 − Σ shares) → el propio producto como componente no-stock.
  - `recipe_total` = Σ shares + self_pct; debe ser 1 (validación: ningún share < 0 ni > 1 y Σ shares ≤ 1).
  - Ejemplos: R-404A = 0.04 R-134a + 0.44 R-125 + 0.52 R-143a. R-407C = 0.52 R-134a + 0.46 R-410A + 0.02 R-125 (así está en el Excel; respétalo).

---

## 2. Reglas por línea (Purchases y Sales)

### R1. Probabilidad efectiva
`eff_prob` = probabilidad manual de la línea si existe; si no, probabilidad del status; si no hay status, 0.

### R2. Basis
1. type = Opening → `Opening`
2. type = Adjustment → `Adjustment`
3. si basis del status = Pipeline **y** `pipeline_threshold` no es null **y** eff_prob ≥ threshold → `Confirmed`
4. si no → basis del status

### R3. Month key / Year / Month
Fecha de la línea (compras: `delivery_date`; ventas: `date`) → primer día de su mes, año y número de mes.

### R4. Importes
- Compras: `amount` = qty × price si type ∈ {Purchase, Opening}; si no, 0.
- Ventas: `amount` = qty × price si type = Sale; si no, 0.
- `weighted_amount` = amount × eff_prob (ambas tablas).

### R5. Counted kg (regla clave: "consumo de previsiones")
- basis ∈ {Opening, Adjustment, Confirmed} → qty (null = 0).
- basis = Forecast:
  - si month_key < currentMonth → 0 (las previsiones de meses pasados caducan).
  - si no → qty × max(0, F − C) / F, donde, para la misma clave (**compras**: producto + origen + month_key; **ventas**: producto + canal + month_key):
    - F = Σ qty de las líneas con basis Forecast,
    - C = Σ qty de las líneas con basis Confirmed y type Purchase (compras) / Sale (ventas) **más** las líneas type Adjustment de la misma clave (un ajuste refleja el stock real medido en planta, así que también consume la previsión; decisión de 2026-12-11). Las líneas Opening no consumen.
  - Es decir, la previsión es un "presupuesto" que se va consumiendo con las líneas confirmadas reales.
- basis ∈ {Pipeline, Lost} → 0.
- `counted_amount` = amount × counted_kg / qty (0 si qty = 0).

### R6. Reparto a posiciones de stock – compras
Para cada componente de stock c con share s (receta del producto):
- c con split EU/CN → posición `c EU` si origin = EU, `c CN` si origin = CN: counted_kg × s.
- c = R-1234ze → si el producto es R-1234ze (A): posición `R-1234ze (A)`; si no: posición `R-1234ze`. Cantidad: counted_kg × s. El origen es opcional para estos dos productos.
- resto de componentes de stock → posición `c`: counted_kg × s.
- Línea Opening de R-1234ze / R-1234ze (A) con qty vacía → kg "pendiente" (null), no 0.

### R7. Reparto a posiciones de stock – ventas
- Componentes con split: `eu` = % EU de la línea para ese componente (columna por componente) o, si está vacío, `default_eu_pct` del componente (por defecto 1). `c EU` = counted × s × eu; `c CN` = counted × s × (1 − eu).
- R-1234ze: `a` (fracción aerosol) = 1 si el producto es R-1234ze (A); 0 si el producto es R-1234ze; si no, `aerosol_pct` de la línea.
  - Si la receta contiene ze y `a` no es un número entre 0 y 1 → la línea es **inválida para ze**: sus kg de ze quedan null (pendiente) y su coste queda vacío.
  - `R-1234ze` = counted × s × (1 − a); `R-1234ze (A)` = counted × s × a.
- Resto de componentes de stock: counted × s.
- Productos que hoy contienen ze en receta (requieren `aerosol_pct` en ventas): R-450A, R-456A, R-470A, R-470B, R-480A, R-481A, RS-100.

### R8. Sales origin (etiqueta de origen de la venta)
Sobre los componentes con split: A = Σ s × eu; B = Σ s × (1 − eu).
A + B = 0 → `n/a`; B = 0 → `EU`; A = 0 → `CN`; si no → `Mixed`.

### R9. CO2 equivalente y cuota
- Compras: `tco2eq` = qty × GWP / 1000 (usa qty, no counted).
- Compras: `quota_tco2eq` = counted_kg × GWP / 1000 **solo si** type = Purchase y origin = CN; si no, 0.
- Ventas (solo para la lista de movimientos): `tco2eq` = qty × GWP / 1000; `quota_tco2eq` = 0.

---

## 3. RFC: stock y WAC por posición (Excel: hoja RFC, secciones 1, 1b y 2)

### 3.1 Posiciones (19) y totales (6)
R-134a EU, R-134a CN, [R-134a Total], R-410A EU, R-410A CN, [R-410A Total], R-125 EU, R-125 CN, [R-125 Total], R-32 EU, R-32 CN, [R-32 Total], R-227ea EU, R-227ea CN, [R-227ea Total], R-1234ze, R-1234ze (A), [R-1234ze Total], R-1234yf, R-448A, R-449A, R-513A, R-454B, R-454C, R-455A.
Derívalas de los datos maestros (is_stock, split_eu_cn, aerosol_grade_product_id), no las escribas a mano. Total = suma de sus posiciones (null si alguna es null).

### 3.2 Flujo mensual (para cada posición p y mes m del año RFC; todo en t)
- `opening[m0]` = Σ kg de p de las líneas **type Opening con month_key = opening_date** / 1000. Null si la posición no tiene ninguna línea Opening con qty numérica (estado "Pending opening stock").
- `opening[m>0]` = `closing[m−1]`.
- `purchases_confirmed` = Σ kg de p, compras type Purchase, basis Confirmed, month_key = m.
- `purchases_forecast` = ídem con basis Forecast.
- `adjustments_in` = Σ kg de p, compras type Adjustment, month_key = m.
- `sales_confirmed` = Σ kg de p, ventas type Sale, basis Confirmed, month_key = m.
- `sales_forecast` = ídem basis Forecast.
- `adjustments_out` = Σ kg de p, ventas type Adjustment, month_key = m.
- `reclaimed_sales` (informativo) = Σ kg de p, ventas type Sale con reclaimed = true, month_key = m.
- `closing` = opening + purchases_confirmed + purchases_forecast + adjustments_in − sales_confirmed − sales_forecast − adjustments_out.
- Si alguna línea de venta con month_key entre opening_date y m es inválida para ze (R7), las posiciones R-1234ze y R-1234ze (A) quedan null desde ese mes ("Pending aerosol %").

### 3.3 WAC (€/kg)
- `wac_open` = Σ(kg Opening × price) / Σ kg Opening de la posición. Null si no hay kg o si alguna línea Opening con kg > 0 no tiene precio.
- Para cada mes m, con `prev` = WAC del mes anterior (o `wac_open` en m0), `base` = max(opening[m], 0), `pk` = purchases_confirmed + purchases_forecast (t), `pv` = Σ(kg de p × price) / 1000 de las compras type Purchase con month_key = m (las de basis Pipeline/Lost aportan 0 porque sus kg contados son 0):
  - si existe alguna compra del mes con kg de p > 0 y sin precio → WAC null ("Pending cost").
  - si base + pk ≤ 0 → WAC = prev.
  - si prev es null → WAC = pv / pk si pk > 0; si no, null.
  - si no → WAC = (base × prev + pv) / (base + pk).
- **Ajuste de WAC** (decisión del negocio, 2026-12-16): si el mes m tiene alguna compra type Adjustment de la posición con `price` informado, `WAC[m]` = ese precio (con varias, la de fecha de entrega más tardía) y sustituye al calculado; los meses siguientes continúan desde ese valor. Sin precio, el ajuste no toca el WAC. El ajuste anula también el "Pending cost" de ese mes. Se aplica el mismo criterio que a las compras (precio del producto sobre los kg de cada posición).
- `stock_value_k€` = closing × WAC (null si alguno es null).

### 3.4 Estado y resumen
- Estado por mes: `Pending opening stock` → `Pending aerosol %` → `Pending cost` → `BREAK` si round(closing, 3) < 0 → `OK`.
- Resumen por fila (posiciones y totales): primer mes con round(closing, 3) < 0, stock mínimo, mes del mínimo.
- "Posiciones con rotura" (KPI) = posiciones (sin contar los Totales) que tienen primer mes de rotura.

---

## 4. Costes de producto y coste / margen de venta

### R10. Coste de referencia del producto (Products: Cost ref)
- `std_cost` si existe; si no, el precio de la compra type Purchase con counted_kg > 0 y price > 0 con la **fecha de entrega más reciente** del producto (empate → la creada más tarde). Si no hay, null.

### R11. Coste no-stock del producto (Products: Non-stock cost)
- Para los componentes base no-stock (CO2, R-143a, R-152a, R-290, R-600, R-600a, R-601a) y para `self_pct` (valorado al coste de referencia del propio producto):
  - si algún componente con share ≥ 0.05 (o self_pct ≥ 0.05) no tiene coste de referencia → null;
  - si no → Σ share × coste_ref (los componentes < 5 % sin coste cuentan como 0).

### R12. Coste y margen de una venta
- Solo si type = Sale, counted_kg > 0 y date ≥ opening_date (y el mes está dentro del año RFC).
- `cost` = Σ_posiciones (kg de la línea en p × WAC[p, month_key]) + counted_kg × non_stock_cost(producto).
- `cost` = null si: la línea es inválida para ze; non_stock_cost es null; o alguna posición con kg > 0 no tiene WAC ese mes.
- `margin` = counted_amount − cost (null si cost es null o price = 0). `margin_pct` = margin / counted_amount.

---

## 5. Lista unificada de movimientos, filtros y KPIs (Excel: RFC sección 3 + Dashboard)

### 5.1 Movimiento (una fila por línea de compra o venta)
Campos: source (Purchases/Sales), type (Purchase, Opening, Adjustment in | Sale, Adjustment out), date, month_key, year, month, product, product_key, category, reclaimed, company (proveedor o cliente), rep (Resp. en compras), market (solo ventas), channel (solo ventas), origin (compras: EU/CN; ventas: sales origin), incoterm, status, basis, qty_kg, price, amount, counted_kg, counted_amount, weighted_amount, cost, margin, tco2eq, quota_tco2eq, notes. Orden: por fecha.

### 5.2 Filtros del Dashboard (todos con "All")
Type, Product, Category, Year, Month, Status (All, Counted = counted_kg ≠ 0, Confirmed = basis Confirmed, Forecast = basis Forecast, o un status concreto), Company, Sales rep, Market, Channel, Origin (EU, CN, Mixed, n/a), Reclaimed, Incoterm, Min/Max kg (sobre qty), Min/Max €/kg (sobre price; sin precio = 0), Stock product (solo para la proyección de stock).
- `mask_all` = todos los filtros; `mask_no_date` = todos menos Year y Month.
- `chart_year` = Year del filtro o, si es All, el año de currentMonth.

### 5.3 KPIs (sobre `mask_all`)
- Ventas contadas (t y k€): Σ counted_kg / counted_amount de type Sale.
- Compras contadas (t y k€): ídem type Purchase (no incluye Opening).
- Margen (k€) = Σ margin de ventas. Margen % = Σ margin / Σ counted_amount de las ventas que tienen margen.
- Precio medio venta = Σ counted_amount / Σ counted_kg (ventas). Ídem compras.
- Nº de líneas = nº de movimientos filtrados.
- Bruto ofertado (k€) = Σ amount de ventas (todos los estados).
- Pipeline ponderado (k€) = Σ weighted_amount de ventas con basis Pipeline.
- Conversión = (nº ventas Purchase Order + Delivered) / (nº Purchase Order + Delivered + Lost).
- Ventas recicladas (t) = Σ counted_kg ventas con reclaimed.
- Posiciones con rotura (del RFC, sin filtros).
- Cuota restante (tCO2eq) = cuota anual de chart_year − acumulado previsto a diciembre (ver 5.5).
- Nº de ventas con margen.

### 5.4 Gráficos y bloques (por mes de chart_year salvo que se indique)
1. Ventas vs compras contadas (t) por mes – `mask_no_date`.
2. Top 10 clientes por ventas contadas (k€) – `mask_all`; cliente vacío → "(sin cliente)".
3. Cuota F-Gas: consumo CN acumulado vs cuota anual – sin filtros (ver 5.5).
4. Margen por mes (k€) – `mask_no_date`.
5. Proyección de stock del año RFC para "Stock product": si es All → serie "EU + posiciones simples" (Σ posiciones no-total − Σ posiciones CN; null si R-1234ze o R-1234ze (A) son null) y serie "CN" (Σ posiciones CN); si es un producto con split → su posición EU y su posición CN; si no → su posición.
6. Alarmas de stock: rejilla posiciones × meses del año RFC (negativos en rojo) + lista de roturas (posición, primer mes < 0, mínimo, mes del mínimo) o "Sin roturas previstas".
7. Tabla de ventas contadas y margen por mes de chart_year (sin filtros).

### 5.5 Tabla de cuota F-Gas (chart_year, sin filtros)
Por mes: consumo real = Σ quota_tco2eq de compras basis Confirmed; consumo previsto = Σ quota_tco2eq de todas las compras (Confirmed + Forecast contadas); acumulado previsto; cuota anual; cuota restante = cuota − acumulado; % usado = acumulado / cuota. Vacíos si no hay cuota.

### 5.6 Controles de calidad de datos
- Compras con campos obligatorios vacíos (ver sección 8).
- Ventas con campos obligatorios vacíos.
- Productos con receta ≠ 100 % (redondeo a 6 decimales).

---

## 6. Purchase Forecast (calendario de compras)
Filtros: Year (sin All), Origin (All/EU/CN), Category, Product, Supplier, View (Counted / Confirmed only / Forecast only). Solo líneas type Purchase; valores = counted_kg.
- Tabla por origen (kg × 12 meses + total): fila EU y fila CN **excluyen** R-1234ze y R-1234ze (A); fila Total incluye todo (también líneas con origen vacío). Si Origin ≠ All, la fila Total es la de ese origen incluyendo ze con ese origen.
- Tabla de cuota CN por mes (View aplicada; filtros de producto no): tCO2eq, acumulado, cuota anual, cuota restante, % usado.
- Calendario por producto: productos con counted_kg > 0 en el año tras filtros, agrupados y ordenados por categoría (HFC, HFO, HC, Others) y nombre; 12 meses + total kg + tCO2eq (total × GWP / 1000).
- Formato: mes actual con borde rojo; meses futuros sombreados (previsión); ceros atenuados.

## 7. Sales Forecast (calendario de ventas)
Filtros: Year, Channel, Market, Category, Product, Customer, Sales rep, Reclaimed, View. Solo type Sale; valores = counted_kg.
- Tabla por canal (Distribution, Integration, Total, "de las cuales recicladas") × 12 meses + total.
- Calendario por product key (los reciclados como "R-xxx (Rec.)"; los regenerados como "R-xxx Reg", sin "(Rec.)"), ordenado por categoría y nombre, 12 meses + total.
- Mismo formato de mes actual / futuro.

---

## 8. Campos obligatorios (validación en formularios/rejillas y control de calidad)
**Compras**: type, delivery_date, product, reclaimed, qty (en Opening puede estar vacía = pendiente, nunca 0 ficticio), origin (excepto R-1234ze y R-1234ze (A)), price en Opening de los grados ze; si type = Purchase: supplier, price y status.
**Ventas**: type, date, product, reclaimed, qty, market; `aerosol_pct` entre 0 y 1 si la receta contiene ze y el producto no es R-1234ze ni R-1234ze (A); status salvo Adjustment; customer y price salvo Adjustment o status Forecast.
Rangos: qty > 0; price ≥ 0; probabilidades y porcentajes entre 0 y 1; fechas entre 2020-01-01 y 2040-12-31.

---

## 9. Desviaciones intencionadas respecto al Excel (correcciones)
1. **Sales Forecast, enero, fila Integration**: en el Excel (celda D17) filtra por "Distribution". La app debe calcular Integration correctamente.
2. **Stock de apertura**: el Excel suma *todas* las líneas Opening sin mirar la fecha (al cambiar de año se duplicaría). La app solo usa las Opening con month_key = opening_date.
3. **Lógica ze**: usar la de las celdas actuales del Excel (R7), no la de la plantilla antigua de la tabla.
4. **Estados "pendiente" generalizados**: las reglas de "Pending opening stock / Pending cost" que el Excel aplica solo a ze se aplican a todas las posiciones (qty vacía ≠ 0).
5. **Etiquetas**: en el Dashboard las filas ze se llaman "R-1234ze" y "R-1234ze (A)" (el Excel las rotulaba "EU/CN" por error).
6. **Purchase Forecast**: la fila Total usa los mismos criterios que EU/CN (en el Excel una compra sin proveedor o categoría podía contar en EU/CN y no en Total).
7. **Consumo de previsiones por ajustes** (decisión del negocio, 2026-12-11): las líneas type Adjustment consumen previsión (ver R5). Si el Excel no lo hace, puede haber diferencias en counted_kg de previsiones; los tests dorados deben documentarlas.
9. **Ajustes de compra con kg negativos o cero** (decisión del negocio, 2026-12-16): una compra type Adjustment admite qty negativa (baja el stock) o 0 (solo corrige el WAC mediante su precio). Un ajuste negativo no consume previsión. Purchase y Opening siguen exigiendo qty ≥ 0 (> 0 en Purchase). Así un único registro en Compras corrige stock y WAC del mes.
10. **Cotizador**: las incoherencias del Excel de cotización no se replican; ver §12.6.
8. **Opening con qty = 0** (decisión del negocio, 2026-12-11): una línea Opening con qty = 0 cuenta como *pendiente de inventario* ("Pending opening stock"), no como stock 0 confirmado. Los valores 0 de la sección 10 para esas posiciones se mostrarán como pendientes; se revisará en la Fase 2.

---

## 10. Valores de referencia para tests

### 10a. Calculados por el Excel original (`npm test`, tests dorados contra `data/RFC_Refrigerants.xlsx`)
Condiciones: currentMonth = 2026-12-01, opening_date = 2027-01-01, pipeline_threshold = 0.60, datos tal como están en el Excel.

**Ventas 2026** (type Sale, year 2026): counted_kg = 607 869.7; counted_amount = 20 600 850.17; Distribution = 237 155.0 kg; Integration = 370 714.7 kg (el Excel muestra 368 930.7 por el error de la sección 9.1; el valor correcto es 370 714.7); amount bruto = 55 200 364.41; pipeline ponderado = 5 543 343.707; conversión = 0.984447900466563; recicladas = 59 141.6 kg.
**Compras 2026** (type Purchase): counted_kg = 728 222; counted_amount = 15 696 603.40; EU sin ze = 463 885; CN sin ze = 233 900; quota_tco2eq = 214 505.5 (de las cuales Confirmed = 173 719.5); diciembre CN = 40 786.
**Cuota CN por año** (counted): 2023 = 349 117.4; 2024 = 221 520; 2025 = 177 760; 2026 = 214 505.5.
**Dashboard con Year = 2026 y resto All**: nº líneas = 3 617; precio medio venta = 33.8902402439207; precio medio compra = 21.5546954088176; posiciones con rotura = 4; el ranking de clientes se comprueba contra los datos (`tests/fixtures-db/`), no se documenta con importes.
**RFC 2027 (closing, t)**: R-134a EU = −18.5 los 12 meses; R-410A EU = 0, 0, −10.8 (desde marzo); R-410A CN = 0, 0, −7.2 (desde marzo); R-513A = 0 hasta julio y −0.165 desde agosto; R-1234ze = 1.0; R-1234ze (A) = 0.01; resto = 0. WAC: R-1234ze = 4.15; R-1234ze (A) = 2.00; resto null. Valor stock R-1234ze = 4.15 k€.
**Por línea**: además, el script de fixtures extrae del Excel los valores calculados de cada línea (basis, eff_prob, amount, counted_kg, counted_amount, kg por posición, sales origin, tco2eq, quota) y los tests deben coincidir con tolerancia 1e-6.

### 10b. Sobre los datos reales de Supabase (recarga histórica de compras del 2026-12-17)
Las compras se sustituyeron por `data/Compras.xlsx` (819 Purchase, todas Delivered; las devoluciones se netearon contra su compra original por proveedor + artículo + lote + precio y las 6 sin original se cargaron como Adjustment negativo; 21 Opening conservadas). Estos valores **no los calcula el Excel**: salen de la propia base de datos y se regeneran con `npm run fixtures:extract:db` (`tests/fixtures-db/snapshot.json`, gitignored) tras cualquier recarga o cambio de datos. Los tests dorados (`npm run test:golden:db`) y los e2e (`tests/e2e/expected.ts`) los leen de ahí, así que **no hay que copiar cifras a mano**. Condiciones: currentMonth = 2026-12-01, opening_date = 2027-01-01, pipeline_threshold = 0.60. Cifras a 2026-12-17 (orientativas; la base de datos es la fuente):

- **Valores independientes del motor** (suma directa de las filas, Purchase Delivered): 2023 = 225 líneas, 1 690 070.1 kg, 13 980 379.59 €; 2024 = 145, 1 110 714 kg, 16 283 577.79 €; 2025 = 253, 972 251.225 kg, 15 851 206.92 €; 2026 = 196, 1 100 623.419 kg, 18 013 368.79 €. Cuota CN (counted, tCO2eq) 2023 = 1 087 170.2; 2024 = 285 567.9; 2025 = 198 953.0; 2026 = 175 322.3 (diciembre 2026 = 15 730). El motor debe coincidir con estas sumas.
- **Dashboard Year = 2026**: ventas contadas 608.27 t (20 611.05 k€), compras 1 100.62 t (18 013.37 k€), 3 719 líneas, precio medio venta 33.8847, precio medio compra 16.3665, bruto ofertado 55 210.56 k€, pipeline ponderado 5 543.34 k€, conversión 98.4 %, recicladas 59.14 t.
- **Purchase / Sales Forecast 2026**: compras EU sin ze 714 943.4 kg, CN sin ze 355 243 kg, total 1 100 623.4 kg; ventas Distribution 237 155 kg, Integration 371 114.7 kg, total 608 269.7 kg; enero Integration 31 244 kg.
- **RFC 2027**: roturas previstas en R-513A (primera en feb-27, mínimo −20.165 t) y R-410A CN (mar-27, −7.2 t), ambas pendientes de inventario (Opening con 0 kg); R-134a EU abre con 21 t a 20.3 €/kg; R-410A EU abre con 15 t a 18 €/kg; R-1234ze = 1.0 t (WAC 4.15), R-1234ze (A) = 0.01 t (WAC 2.00).
- Las ventas (7 095 líneas) no se tocaron en la recarga; la diferencia con las 7 091 de la migración inicial son altas manuales posteriores.

---

## 11. Mapeo de migración desde el Excel (solo columnas de entrada)
- **Settings**: C5 opening_date, C7 override, C9 pipeline_threshold; tabla `tblQuota` (E4:F22).
- **Lists**: tablas `tblStatuses`, `tblPurchaseTypes`, `tblSalesTypes`, `tblMarkets`, `tblOrigins`, `tblReps`, `tblIncoterms`, `tblReclaimed`, `tblCompanies` (352 empresas reales; la tabla ocupa 353 filas pero la fila 322 está vacía). Las columnas X:AO son calculadas: ignorarlas.
- **Products** (`tblProducts`, cabecera fila 4, A5:AF70): entrada A–H (Product, Trade name, Category, Stock, Split EU/CN, Default EU %, GWP (AR4), Std cost) y J–AC (receta). Calculadas: I, AD, AE, AF. Nota en A71 sobre ze.
- **Purchases** (`tblPurchases`, cabecera fila 4, 240 filas): entrada A–N (Type, Resp., Order, Delivery, Product, Recl., Qty (kg), Origin, Supplier, Price (€/kg) – la cabecera contiene un salto de línea –, Incoterm, Status, Prob., Notes) y AS (Source). Resto calculado.
- **Sales** (`tblSales`, cabecera fila 3, 7 091 filas): entrada A–S (Type, Rep., Date, Product, Rec., Qty (kg), Market, Customer, Price (€/kg), Incoterm, Status, Probability, M–Q = % EU de R-134a, R-410A, R-125, R-32, R-227ea, R = % aerosol del ze, Notes). Las notas a veces son números: guárdalas como texto. Resto calculado.
- Recuentos esperados tras importar: 66 productos, 352 empresas, 240 compras (221 Purchase + 19 Opening), 7 091 ventas.
- Las 17 líneas Opening de 2027 con qty = 0 se importan tal cual y se listan en el informe de migración como "pendientes de inventario".

---

## 12. Cotizador (sustituye a «Quotation Tool – Refrigerants.xlsx»; decisiones del 2026-12-17)

Solo se guardan **entradas**: la tabla de costes (`quote_costs`), el factor de tasa (`settings.quota_fee_eur_per_t`), el tipo del IGF y los portes por defecto (`settings.igf_eur_per_t`, `freight_eur`, `freight_free_from_kg`), los formatos de envase con su depósito y, al confirmar, la oferta con sus líneas. Los resultados guardados en `quote_lines` (coste, beneficio, tCO2eq, beneficio CN) son una foto de la oferta y el motor no los usa.

### 12.1 Receta y origen
- La receta de una línea es la del producto: sus componentes más `self_pct` (el propio producto), como en R11.
- Cada componente tiene coste EU y coste CN (€/kg) en `quote_costs`. Un componente **sin coste CN** no puede venir de China: su % CN es 0. El % CN de **todos** los componentes empieza en **0 %** y el usuario lo cambia en cada línea (0–100 %). Un componente con solo coste CN y sin coste EU queda como «falta coste» hasta que se le pone un % CN. La columna `quote_costs.default_cn_pct` ya no se usa (decisión 2026-12-18).

### 12.2 Coste, tasa y precio (por kg)
- `coste_kg = Σ share × ((1 − %CN) × costeEU + %CN × costeCN)`. Si a un componente con share ≥ 0,05 le falta el coste del origen que usa, el coste de la línea es nulo («falta coste») y la oferta no se puede confirmar. Por debajo de 0,05 cuenta como 0.
- `tasa_kg = GWP(producto) × quota_fee_eur_per_t / 1000` (3 €/t equivale al 0,003 del Excel).
- **IGF** (Impuesto sobre los Gases Fluorados, decisión 2026-12-18): `igf_kg = min(GWP × igf_eur_per_t / 1000, 100)` si GWP ≥ 150; si no, 0. `igf_eur_per_t` = 15 €/tCO2eq por defecto, editable por un admin en Configuración. Productos muestra la columna IGF (€/kg), calculada.
- El usuario teclea el **precio del gas** (`precio_gas`, sin tasa ni IGF), obligatorio, y marca en cada línea si cobra la tasa UE (`pass_fee`) y el IGF (`charge_igf`). Lo no marcado no se cobra ni sale en la oferta: una tasa UE no cobrada la asume la empresa (menos margen); un IGF no cobrado no se aplica (cliente exento).
- `precio_kg` (precio de venta) = `precio_gas + (pass_fee ? tasa_kg : 0)`. El IGF es un impuesto: no es ingreso ni entra en el margen. Lo que paga el cliente por kg es `precio_kg + (charge_igf ? igf_kg : 0)`. `quote_lines.base_price` guarda el precio del gas.
- Cantidad: `kg = nº de envases × kg por envase`.
- `beneficio_kg = precio_kg − coste_kg − royalty − contenedores × coste_contenedor / kg`; `margen = beneficio_kg / precio_kg`.

### 12.3 Totales de la línea
- ingreso = kg × precio_kg; coste = kg × (coste_kg + royalty); envío = contenedores × coste_contenedor; beneficio = kg × beneficio_kg.
- `tCO2eq = kg × Σ GWP(componente) × share × %CN / 1000` (solo lo producido en China).
- `beneficio_CN = Σ kg × share × %CN × (precio_gas − costeCN(componente))` (precio sin tasa ni IGF); `€/tCO2eq = beneficio_CN / tCO2eq` y «–» si tCO2eq = 0.

### 12.4 Totales de la oferta
- Solo cuentan las líneas con «incluir» marcado y completas (producto, nº de envases entero > 0, kg por envase > 0 y precio del gas). Todas las columnas usan el mismo criterio.
- Margen total = Σ beneficio / Σ ingreso. Como referencia se muestra la cuota CN restante del año de la fecha prevista (§5.5) y lo que quedaría tras la oferta.

### 12.5 Confirmación → Ventas
- Una venta por línea incluida: type Sale, status Quotation, fecha = fecha prevista, producto, kg, mercado del cliente (obligatorio), cliente, comercial = el del perfil del usuario que confirma, incoterm de la oferta, precio = `precio_kg`, `eu_pct_by_component` = 1 − %CN de cada componente con reparto EU/CN, `aerosol_pct` de la línea cuando la receta lleva ze (R7), notas «Oferta Q-AAAA-NNNN».
- El servidor recalcula cada línea y valida la venta con las reglas de §8 antes de escribir. La numeración es correlativa por año de la fecha prevista.
- La oferta al cliente (igual para todos los roles) tiene las columnas: producto (y nombre comercial), clasificación de seguridad (A1, A2L, A2 o A3; `products.safety_class`), formato, nº de envases («10 × 10 kg»), precio del gas (€/kg) y, solo si alguna línea las cobra, tasa UE (€/kg) e IGF (€/kg) («—» en las líneas que no las cobran). **Sin importes ni fila de totales**: debajo de las líneas solo el desglose de:
  - **Depósito de envases**: por tipo de envase, nº total de envases de ese tipo en la oferta × depósito unitario = importe (`packaging_formats.deposit_eur`: 12L 50 €, 27L 90 €, 61L 130 €; botellones e ISO tank, 0, no salen).
  - **Portes**: uno por oferta (`quotes.freight_eur`). Por defecto `freight_eur` (30 €) si la oferta suma menos de `freight_free_from_kg` (100 kg) y «incluidos» (0) a partir de ahí; se puede cambiar en cada oferta.
- **Condiciones generales de venta**: texto de la empresa por idioma (`settings.sale_terms_es` / `sale_terms_en`, solo admin). Cada oferta empieza con el del idioma de la oferta; el usuario puede cambiarlo solo para esa oferta (operaciones puntuales). Sale al final del PDF y del Excel, en gris claro. Al confirmar se guarda en `quotes.terms`.
- Notas al pie: unidades, tasa UE e IGF (si salen), depósito y seguridad. Nunca costes ni márgenes. Una oferta confirmada se regenera con los precios, la tasa y el IGF guardados en sus líneas y los portes guardados; el depósito unitario es el vigente del formato.

### 12.6 Desviaciones respecto al Excel de cotización (incoherencias de su apartado 11, corregidas)
1. Precios y costes tecleados a mano en la hoja STUDY (R-1234yf, R-134a, R-290) no existen: todo sale de la receta, la tabla de costes y la línea.
2. Las referencias a filas o bloques equivocados (Z de R-1233zd y R-290, AA de R-134a, `% Comp.!AK22`) desaparecen: el cálculo es el mismo para todos los productos.
3. El beneficio CN se calcula en todas las líneas con una única fórmula (precio base, sin tasa); en el Excel solo existía en 10 filas y con dos variantes.
4. Los totales de tCO2eq y beneficio CN filtran por «incluir», igual que el resto.
5. Se teclea el precio del gas; la tasa UE y el IGF se calculan y se marcan por línea, igual en ES y EN; los factores son parámetros.
6. Sin tipo de cambio (todo en €) ni columna «Cont.»: el envío es contenedores × coste por contenedor.
7. Las líneas manuales de las hojas Customer se sustituyen por líneas normales de la calculadora (cualquier producto, formato, kg y precio).
