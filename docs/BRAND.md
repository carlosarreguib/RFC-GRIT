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
