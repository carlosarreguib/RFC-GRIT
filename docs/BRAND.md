# Identidad corporativa (GRIT)

Referencia para el diseño de la interfaz. Colores del logotipo de GRIT, dados por el usuario (2026-12-14).

| Elemento del logotipo | Pantone aproximado |
|---|---|
| Verde principal (letra G) | Pantone 367 C |
| Verde claro (anillo exterior) | Pantone 7487 C |
| Amarillo lima (anillo exterior) | Pantone 396 C |
| Gris oscuro (texto GRIT) | Pantone 447 C |

## Cómo usarlos
- Los Pantone son la referencia de marca; la web necesita RGB/hex. La conversión Pantone → RGB es aproximada y depende de la fuente, así que **los valores hex finales deben salir del logotipo original** (selector de color sobre el fichero del logo) o de la guía de marca de GRIT. Pendiente: pedir el logo al usuario.
- Cuando se definan, declararlos como tokens CSS en `src/app/globals.css` (por ejemplo `--brand-green`, `--brand-green-light`, `--brand-lime`, `--brand-ink`) y enlazarlos con los tokens de shadcn (`--primary`, `--accent`, …), con variante oscura.
- Los colores de marca **no** sustituyen a la paleta de los gráficos (`--viz-1…4`, validada por daltonismo, ver `docs/DECISIONS.md`); se usan en la identidad: cabecera, botón principal, enlaces y marca.
- Comprobar el contraste de texto sobre cada color (el amarillo lima y el verde claro no valen como color de texto sobre blanco).

## Aplicación en la interfaz (2026-12-14)
Los tokens viven en `src/app/globals.css` (bloque `:root`, con variante `.dark`). **Los hex son la conversión sRGB habitual de cada Pantone, no los del logo**: cuando se tengan los valores exactos, basta cambiar estas cuatro líneas.

| Token | Hex (provisional) | Pantone | Uso |
|---|---|---|---|
| `--brand-green` | `#a4d65e` | 367 C | `--primary`: botones, elemento activo del menú, selector de idioma, foco; fondo de las cabeceras de tablas exportadas a PDF/Excel (tinte) |
| `--brand-green-light` | `#8dd58e` | 7487 C | franja superior (degradado) |
| `--brand-lime` | `#d7df23` | 396 C | franja superior (degradado); nunca como texto |
| `--brand-ink` | `#3c3b35` | 447 C | `--foreground` (texto) y texto sobre el verde |
| `--brand-green-text` | `#3f6a12` (derivado) | – | enlaces e icono de marca sobre blanco (`text-brand-text`) |

- El texto sobre el verde de marca es **gris oscuro** (6,6:1), no blanco (1,9:1). Texto verde sobre blanco: 6,4:1. Gris secundario sobre fondo/tinte/menú: 5,6–6,2:1. Todo ≥ 4,5:1 (AA); la auditoría axe lo comprueba en las 12 pantallas.
- Neutros ligeramente cálidos (`--muted`, `--border`, `--sidebar`) para que combinen con el gris 447 C. Los gráficos siguen con su paleta validada (`--viz-1…4`).
- Las franjas superior de la app y del login usan el degradado verde → verde claro → lima.
