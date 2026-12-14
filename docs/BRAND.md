# Identidad corporativa (GRIT)

Referencia para el diseño de la interfaz. Colores del logotipo de GRIT, dados por el usuario (2026-12-14).

| Elemento del logotipo | Pantone aproximado |
|---|---|
| Verde principal (letra G) | Pantone 367 C |
| Verde claro (anillo exterior) | Pantone 7487 C |
| Amarillo lima (anillo exterior) | Pantone 396 C |
| Gris oscuro (texto GRIT) | Pantone 447 C |

## Cómo usarlos
- Los Pantone son la referencia de marca; la web usa los hex **medidos sobre el fichero del logotipo** (media de los píxeles de cada zona de color, 2026-12-14).
- Los tokens CSS viven en `src/app/globals.css` (`--brand-green`, `--brand-green-light`, `--brand-lime`, `--brand-ink`) y se enlazan con los de shadcn (`--primary`, `--accent`, …), con variante oscura.
- Los colores de marca **no** sustituyen a la paleta de los gráficos (`--viz-1…4`, validada por daltonismo, ver `docs/DECISIONS.md`); se usan en la identidad: cabecera, botón principal, enlaces y marca.
- Comprobar el contraste de texto sobre cada color (el amarillo lima y el verde claro no valen como color de texto sobre blanco).

## Logotipo
- Origen: JPG del logo facilitado por el usuario (361 × 122 px, fondo blanco). Se le quitó el fondo (blanco → transparente) y se guardó en `src/assets/brand/grit-logo.png` (logo completo) y `src/assets/brand/grit-mark.png` (solo el símbolo circular).
- Componentes: `GritLogo` y `GritMark` en `src/components/brand/grit-logo.tsx` (con `next/image`).
- Dónde aparece: menú lateral (logo completo, enlaza al Dashboard), cabecera móvil (símbolo + "Refrigerants RFC"), pantallas de acceso (logo grande sobre la tarjeta), favicon (`src/app/favicon.ico`) e icono de Apple (`src/app/apple-icon.png`), y cabecera de los PDF exportados (`src/lib/export/pdf/logo.ts`, PNG de 240 px incrustado).
- El logo se muestra siempre completo y sin recolorear. Si llega una versión vectorial (SVG) o de más resolución, basta sustituir los PNG y regenerar los iconos.

## Aplicación en la interfaz
| Token | Hex (del logo) | Pantone | Uso |
|---|---|---|---|
| `--brand-green` | `#94c257` | 367 C | `--primary`: botones, elemento activo del menú, selector de idioma; tinte de las cabeceras de tablas exportadas a PDF/Excel (`#e5f0d6`) |
| `--brand-green-light` | `#7dc091` | 7487 C | franja superior (degradado) |
| `--brand-lime` | `#dadc07` | 396 C | franja superior (degradado); nunca como texto |
| `--brand-ink` | `#343434` | 447 C | `--foreground` (texto) y texto sobre el verde |
| `--brand-green-text` | `#3f6a12` (derivado) | – | enlaces, iconos de marca y textos verdes sobre blanco (`text-brand-text`) |
| `--ring` | `#5f8a2e` (derivado) | – | anillo de foco (4,1:1 sobre blanco; los elementos no textuales piden 3:1) |

- El texto sobre el verde de marca es **gris oscuro** (6,0:1), no blanco (2,1:1). Texto verde sobre blanco: 6,4:1. Gris del logo sobre blanco: 12,5:1. Gris secundario sobre fondo/tinte/menú: 5,6–6,2:1. Todo ≥ 4,5:1 (AA); la auditoría axe lo comprueba en las 12 pantallas.
- Neutros ligeramente cálidos (`--muted`, `--border`, `--sidebar`) para que combinen con el gris 447 C. Los gráficos siguen con su paleta validada (`--viz-1…4`).
- Las franjas superiores de la app y del login usan el degradado verde → verde claro → lima.
