# vod-forge

Pipeline automatizado de edición de vídeo programática, modular y reproducible construido con **Remotion**, **React**, **TypeScript**, **Zod**, **FFmpeg** y **Whisper**.

Transforma una grabación en bruto (directo de streaming o sesión de gameplay) en dos formatos listos para publicar:
1. **`LongForm` (16:9 — 1920×1080):** Vídeo principal con ritmo ágil, silencios eliminados respetando márgenes naturales de respiración (150–250 ms), J-Cuts/L-Cuts sutiles, zooms dinámicos y moderados hacia la cámara, SFX contextuales y música de fondo con auto-ducking.
2. **`ShortForm` (9:16 — 1080×1920):** Piezas cortas (30–58 s) extraídas automáticamente de los momentos de mayor energía y retención, con reencuadre vertical (`split-stack`, `floating-cam`, `cinema-crop`), subtítulos sincronizados palabra por palabra y respeto estricto de las *Safe Zones* de YouTube Shorts, TikTok e Instagram Reels.

---

## Arquitectura Desacoplada

El sistema se divide en dos bloques independientes unidos por un **Contrato de Edición JSON (`edit-plan.json`)** validado estrictamente con **Zod**:

```text
raw video + config.json
         │
         ▼
┌─────────────────────────────────────────┐
│ Bloque 1: /pipeline (Análisis Editorial)│
│  • FFprobe + FFmpeg (silencedetect,     │
│    astats RMS/Peak, loudnorm -14 LUFS)  │
│  • Whisper (faster-whisper word timings)│
│  • Heurísticas (pacing, zooms, SFX,     │
│    highlights 30-58s, ducking)          │
└───────────────────┬─────────────────────┘
                    │ edit-plan.json (Zod-validated)
                    ▼
┌─────────────────────────────────────────┐
│ Bloque 2: /src/remotion (Render Engine) │
│  • VideoSourceAdapter (single / multi)  │
│  • <SmartCamera /> & <GameplayCanvas /> │
│  • <DynamicCaptions /> (Safe Zones)     │
│  • <SoundEffectsLayer />                │
│  • <BackgroundMusicDucking />           │
│  • LongForm (16:9) & ShortForm (9:16)   │
└─────────────────────────────────────────┘
```

### Capa de Abstracción `VideoSourceAdapter`
Las composiciones de Remotion nunca se acoplan al recorte de pista única:
- **`mode: "single_track"` (Fase actual):** Recibe un único `.mp4` con gameplay + webcam fusionados (`webcamBoundingBox` manual o detección automática de esquina). En 16:9 ejecuta zooms suaves con *clamping* anti-bordes negros y límite de escala para no perder nitidez; en 9:16 recorta la webcam arriba y reencuadra el centro de acción del gameplay abajo.
- **`mode: "multi_track"` (Fase futura lista para usar):** Recibe `gameplay.mp4`, `facecam.mp4` y pistas de audio opcionales (`micAudioPath`, `gameAudioPath`). Sin tocar una sola línea de las composiciones base, `<SmartCamera />` habilita cortes nativos a cámara completa (`fullscreen_facecam`), PiP animado (`pip_emphasized`) y pantallas divididas sin pérdida de resolución (`split_screen`).

---

## Requisitos del Sistema

1. **Node.js** `>= 20` (probado con Node `24.x`) y `npm`.
2. **FFmpeg y FFprobe** disponibles en el `PATH` del sistema:
   - Windows: `winget install Gyan.FFmpeg`
   - macOS: `brew install ffmpeg`
   - Linux: `sudo apt install ffmpeg`
3. **Python 3.10+ y `faster-whisper`** *(para transcripción automática palabra por palabra)*:
   ```bash
   pip install faster-whisper
   ```
   > Si aún no tienes `faster-whisper` instalado, el modo `"provider": "auto"` continúa limpiamente sin subtítulos o puedes inyectar tu propia transcripción JSON con `"provider": "json"`.

---

## Inicio Rápido (Demo Completa en 1 Minuto)

```bash
# 1. Instalar dependencias
npm install

# 2. Sintetizar assets iniciales (/assets/sfx, /assets/music) + vídeo demo + config.json
npm run setup:demo

# 3. Ejecutar análisis y generar edit-plan.json
npm run analyze

# 4. Abrir Remotion Studio para previsualizar en tiempo real y ajustar parámetros
npm run preview

# 5. Renderizar salidas finales en /out
npm run render:long    # 16:9 (1920x1080)
npm run render:short   # 9:16 (1080x1920)
npm run render:all     # Ambos formatos
```

Para ejecutar análisis y renderizado completo de extremo a extremo:
```bash
npm run pipeline:all
```

---

## Uso con tus Propios Vídeos

1. Copia [`config.example.single-track.json`](config.example.single-track.json) (o [`config.example.multi-track.json`](config.example.multi-track.json)) a `config.json`.
2. Ajusta `source.videoPath` y `source.webcamBoundingBox` (en píxeles del vídeo original) o deja `webcamBoundingBox` vacío para usar la detección automática de esquina.
3. Ejecuta `npm run analyze`.
4. Inspecciona o afina manualmente `edit-plan.json` (cada corte, zoom, SFX y subtítulo es determinista y legible) y previsualiza con `npm run preview`.
5. Renderiza con `npm run render:all` (o selecciona un Short concreto con `npx tsx scripts/render.ts --target short --short-index 0`).

---

## Añadir Recursos Locales (`/assets/sfx` y `/assets/music`)

- **Efectos de sonido (`/assets/sfx`):** Añade archivos `.wav`, `.mp3`, `.ogg` o `.m4a` nombrados con prefijos semánticos:
  - `whoosh.*` — transiciones / saltos grandes de escena
  - `pop.*` — zooms rápidos de énfasis / reacciones
  - `impact.*` — picos intensos de reacción
  - `riser.*` — momentos de tensión
  - `notification.*` — aparición de banners o callouts
  Consulta [`assets/sfx/README.md`](assets/sfx/README.md) para más detalles.
- **Música de fondo (`/assets/music`):** Coloca tus pistas libres de derechos en `assets/music/` y referéncialas en `audio.backgroundMusicPath` (si se omite, se selecciona automáticamente la primera pista disponible). Consulta [`assets/music/README.md`](assets/music/README.md).

---

## Extensibilidad

- **Sistema de temas desacoplado (`ThemeConfig`):** Selecciona `"theme": "vice-city"`, `"minimal-dark"` o `"high-energy"` en `config.json` (o inyecta `customTheme` inline validado por [`ThemeConfigSchema`](src/shared/schemas/theme.schema.ts)). Presets en [`src/remotion/themes/`](src/remotion/themes/).
- **Agent Skills agnósticas (`.agents/skills/`):**
  - [`short-form-generator`](.agents/skills/short-form-generator/SKILL.md): flujo reutilizable para extraer y renderizar Shorts/Reels/TikToks 9:16 desde cualquier vídeo largo.
  - [`longform-vod-editor`](.agents/skills/longform-vod-editor/SKILL.md): flujo reutilizable para editar directos o gameplays horizontales 16:9 (`single_track` y `multi_track`).
  - [`remotion-theme-creator`](.agents/skills/remotion-theme-creator/SKILL.md): guía rápida para diseñar y registrar nuevos presets visuales `ThemeConfig`.
  - Consulta [`AGENTS.md`](AGENTS.md) para ver cómo los agentes deben descubrir y ejecutar estas skills.
- **Nuevas plantillas de Shorts:** Añade una variante a `ShortTemplateSchema` en [`src/shared/schemas/edit-plan.schema.ts`](src/shared/schemas/edit-plan.schema.ts) y su layout en [`SmartCameraShort`](src/remotion/components/SmartCamera.tsx).
- **Reglas editoriales personalizadas:** Todos los motores de decisión son funciones puras en [`pipeline/editorial/`](pipeline/editorial/) cubiertas por tests unitarios (`npm test`).

---

## Scripts Disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run setup:demo` | Genera SFX iniciales, música ambiente, vídeo de prueba y `config.json` |
| `npm run analyze` | Analiza audio/transcripción y genera `edit-plan.json` validado con Zod |
| `npm run preview` | Abre `remotion studio` para previsualización interactiva |
| `npm run render:long` | Renderiza `LongForm` (1920×1080) en `/out` |
| `npm run render:short` | Renderiza todos los `ShortForm` (1080×1920) en `/out` |
| `npm run render:all` | Renderiza `LongForm` y todos los `ShortForm` |
| `npm run pipeline:all` | Ejecuta `analyze` seguido de `render:all` |
| `npm run typecheck` | Verifica tipado estricto TypeScript (`tsc --noEmit`) |
| `npm test` | Ejecuta la suite de tests unitarios (Vitest) |

---

## AI-assisted development (Superpowers)

This repository uses [Superpowers](https://github.com/obra/superpowers), an agentic
skills framework that drives a brainstorm → plan → test-first → review workflow.
It is declared for the OpenCode runtime in [`opencode.json`](opencode.json) and is
tooling only: it adds no application dependencies.

- The config pins plugin `v7.0.2`. OpenCode installs it automatically and registers
  its skills for sessions started in this repository.
- Skills trigger on their own (for example `brainstorming`, `writing-plans`,
  `test-driven-development`, `systematic-debugging` and
  `verification-before-completion`); an agent can also list them with its skill tool.
- To update, bump the tag in `opencode.json`.
- Other harnesses (Claude Code, Codex, Cursor, …) install Superpowers separately;
  see the [upstream installation guide](https://github.com/obra/superpowers#installation).
