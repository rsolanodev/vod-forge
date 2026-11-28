# AGENTS.md — Guía para Agentes de `vod-forge`

Este documento define cómo los agentes de IA deben operar en este repositorio, descubrir y ejecutar las **Agent Skills** ubicadas en `.agents/skills/`, y respetar las invariantes de arquitectura y calidad editorial.

---

## Arquitectura del Repositorio

`vod-forge` desacopla el análisis inteligente del renderizado de vídeo mediante un contrato JSON validado con **Zod** (`edit-plan.json`):

- **`src/shared/`**: Esquemas Zod (`ProjectConfigSchema`, `EditPlanSchema`, `ThemeConfigSchema`) y la capa de abstracción [`VideoSourceAdapter`](src/shared/video-source-adapter.ts) (`single_track` y `multi_track`).
- **`pipeline/`**: Ingesta FFmpeg/FFprobe, transcripción palabra por palabra (`faster-whisper` vía `pipeline/scripts/transcribe.py`), motores editoriales puros en `pipeline/editorial/` y generador de `edit-plan.json`.
- **`src/remotion/`**: Composiciones `LongForm` (16:9 — 1920×1080) y `ShortForm` (9:16 — 1080×1920), componentes reutilizables (`<SmartCamera />`, `<GameplayCanvas />`, `<DynamicCaptions />`, `<SoundEffectsLayer />`, `<BackgroundMusicDucking />`) y presets de temas visuales en `src/remotion/themes/`.
- **`.agents/skills/`**: Skills reutilizables y completamente agnósticas de canal, creador o juego.

---

## Uso de Skills (`.agents/skills/`)

Antes de ejecutar cualquier tarea de edición, extracción de clips o creación de temas visuales, **lee primero el `SKILL.md` correspondiente** (y sus archivos bajo `references/` cuando necesites tablas de calibración, *Safe Zones* o tokens de diseño).

| Skill | Ubicación | Cuándo activarla |
| :--- | :--- | :--- |
| **`short-form-generator`** | [`.agents/skills/short-form-generator/SKILL.md`](.agents/skills/short-form-generator/SKILL.md) | Cuando se pida crear un Short, Reel o TikTok (9:16, 1080×1920) a partir de un vídeo largo o directo, ajustar encuadres verticales, subtítulos palabra por palabra o *Safe Zones*. |
| **`longform-vod-editor`** | [`.agents/skills/longform-vod-editor/SKILL.md`](.agents/skills/longform-vod-editor/SKILL.md) | Cuando se pida editar una grabación horizontal (16:9, 1920×1080), eliminar silencios con márgenes naturales, aplicar zooms moderados, J/L-cuts, auto-ducking o migrar entre `single_track` y `multi_track`. |
| **`remotion-theme-creator`** | [`.agents/skills/remotion-theme-creator/SKILL.md`](.agents/skills/remotion-theme-creator/SKILL.md) | Cuando se pida crear o registrar un nuevo preset visual (`ThemeConfig`) con paleta, tipografía y decoraciones propias sin modificar los componentes core de Remotion. |

### Protocolo de Ejecución con Skills

1. **Seleccionar la skill adecuada:** Revisa el frontmatter YAML (`name` y `description`) en `.agents/skills/*/SKILL.md` y carga las instrucciones antes de modificar archivos o lanzar comandos.
2. **Inspeccionar el material antes de configurar:** Usa `ffprobe` y extrae fotogramas de muestra en `single_track` para medir `webcamBoundingBox` y `gameplayActionBox` sin solapamientos.
3. **Generar y auditar `edit-plan.json` (puerta de QA obligatoria):** Ejecuta `npm run analyze -- --config <config.json> --out edit-plan.json` y audita segmentos, ganchos, zooms, `layoutCues`, SFX y transcripción **antes** de lanzar un render largo.
4. **Verificar visualmente fotogramas clave:** Usa `npx remotion still` (con y sin `--props='{"showSafeZoneGuides":true}'`) para confirmar legibilidad, relación de aspecto y respeto de *Safe Zones*.
5. **Renderizar el producto final:** Ejecuta `npm run render:short`, `npm run render:long` o `npm run render:all`.

---

## Comandos Principales

```bash
npm run analyze -- --config config.json --out edit-plan.json  # Analiza y genera edit-plan.json
npm run preview                                               # Abre Remotion Studio
npm run render:long                                           # Renderiza 16:9 en out/
npm run render:short                                          # Renderiza 9:16 en out/
npm run render:all                                            # Renderiza ambos formatos
npm run typecheck                                             # Verificación estricta tsc --noEmit
npm test                                                      # Suite unitaria Vitest
```

---

## Invariantes Técnicas y Editoriales

- **Agnosticismo total de canal y fuente:** Nunca acoples lógica específica de un creador, juego o recorte `single_track` dentro de las composiciones; usa `config.json`, `ThemeConfig` y `VideoSourceAdapter`.
- **Contrato Zod estricto:** Todo cambio en `config.json`, `edit-plan.json` o `ThemeConfig` debe pasar por los esquemas de `src/shared/schemas/` y quedar cubierto en `tests/`.
- **Calidad editorial humana:**
  - Mantener márgenes de respiración natural (`150–250 ms`) al cortar silencios.
  - Usar curvas `spring` calibradas o Bézier suaves (nunca interpolaciones lineales rígidas) y respetar *cooldowns* en zooms y SFX.
  - Respetar estrictamente las *Safe Zones* verticales (`universal` por defecto) y preservar la relación de aspecto de la cámara en transiciones de layout.
- **Limpieza del repositorio:** Mantener fuera de Git los vídeos brutos (`input/`), renders (`out/`), temporales de Remotion (`public/`, `.remotion/`) y configuraciones locales (`config.json`, `edit-plan.json`).
