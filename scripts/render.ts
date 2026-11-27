import fs from 'node:fs/promises';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { EditPlanSchema } from '../src/shared/index.js';

type RenderTarget = 'long' | 'short' | 'all';

interface RenderCliOptions {
  target: RenderTarget;
  planPath: string;
  outDir: string;
  shortIndex?: number;
  crf: number;
  concurrency?: number;
}

function parseArgs(argv: string[]): RenderCliOptions {
  let target: RenderTarget = 'all';
  let planPath = 'edit-plan.json';
  let outDir = 'out';
  let shortIndex: number | undefined;
  let crf = 18;
  let concurrency: number | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--target' || arg === '-t') && argv[i + 1]) {
      const val = argv[++i]!;
      if (val === 'long' || val === 'short' || val === 'all') {
        target = val;
      } else {
        throw new Error(`Invalid --target "${val}". Expected "long", "short", or "all".`);
      }
    } else if ((arg === '--plan' || arg === '-p') && argv[i + 1]) {
      planPath = argv[++i]!;
    } else if ((arg === '--out-dir' || arg === '-o') && argv[i + 1]) {
      outDir = argv[++i]!;
    } else if (arg === '--short-index' && argv[i + 1]) {
      shortIndex = Number(argv[++i]!);
    } else if (arg === '--crf' && argv[i + 1]) {
      crf = Number(argv[++i]!);
    } else if (arg === '--concurrency' && argv[i + 1]) {
      concurrency = Number(argv[++i]!);
    }
  }

  return { target, planPath, outDir, shortIndex, crf, concurrency };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const projectRoot = process.cwd();
  const resolvedPlanPath = path.resolve(projectRoot, opts.planPath);
  const resolvedOutDir = path.resolve(projectRoot, opts.outDir);

  console.log(`\n=== vod-forge :: Remotion Render Engine (${opts.target}) ===\n`);

  const rawJson = JSON.parse(await fs.readFile(resolvedPlanPath, 'utf-8')) as unknown;
  const plan = EditPlanSchema.parse(rawJson);

  // Ensure public/edit-plan.json stays synced if the user manually edited edit-plan.json
  const publicDir = path.resolve(projectRoot, 'public');
  await fs.mkdir(publicDir, { recursive: true });
  await fs.writeFile(
    path.join(publicDir, 'edit-plan.json'),
    `${JSON.stringify(plan, null, 2)}\n`,
    'utf-8',
  );
  await fs.mkdir(resolvedOutDir, { recursive: true });

  console.log('[1/2] Bundling Remotion project...');
  const serveUrl = await bundle({
    entryPoint: path.resolve(projectRoot, 'src', 'remotion', 'index.ts'),
    publicDir,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        extensionAlias: {
          ...(config.resolve?.extensionAlias ?? {}),
          '.js': ['.ts', '.tsx', '.js'],
        },
      },
    }),
  });

  console.log('[2/2] Rendering requested composition(s)...');

  if (opts.target === 'long' || opts.target === 'all') {
    const inputProps = { plan };
    const composition = await selectComposition({
      serveUrl,
      id: 'LongForm',
      inputProps,
    });

    const outPath = path.join(resolvedOutDir, `${plan.projectId}-long-16x9.mp4`);
    console.log(
      `\n  -> Rendering LongForm (${composition.width}x${composition.height} @ ${composition.fps}fps, ${composition.durationInFrames} frames)...`,
    );

    await renderMedia({
      composition,
      serveUrl,
      codec: 'h264',
      audioCodec: 'aac',
      crf: opts.crf,
      concurrency: opts.concurrency,
      outputLocation: outPath,
      inputProps,
      onProgress: ({ progress }) => {
        process.stdout.write(`\r     Progress: ${Math.round(progress * 100)}%`);
      },
    });
    console.log(`\n     Saved: ${path.relative(projectRoot, outPath)}`);
  }

  if (opts.target === 'short' || opts.target === 'all') {
    if (plan.shorts.length === 0) {
      console.log('\n  [!] No Shorts present in edit-plan.json. Skipping ShortForm render.');
    } else {
      const indices =
        opts.shortIndex !== undefined
          ? [opts.shortIndex]
          : plan.shorts.map((_, idx) => idx);

      for (const idx of indices) {
        const shortPlan = plan.shorts[idx];
        if (!shortPlan) {
          throw new Error(`Short index ${idx} out of bounds (available: 0..${plan.shorts.length - 1}).`);
        }

        const inputProps = {
          plan,
          shortIndex: idx,
          showSafeZoneGuides: false,
        };
        const composition = await selectComposition({
          serveUrl,
          id: 'ShortForm',
          inputProps,
        });

        const outPath = path.join(
          resolvedOutDir,
          `${plan.projectId}-${shortPlan.id}-9x16.mp4`,
        );
        console.log(
          `\n  -> Rendering ${shortPlan.id} (${composition.width}x${composition.height} @ ${composition.fps}fps, ${composition.durationInFrames} frames)...`,
        );

        await renderMedia({
          composition,
          serveUrl,
          codec: 'h264',
          audioCodec: 'aac',
          crf: opts.crf,
          concurrency: opts.concurrency,
          outputLocation: outPath,
          inputProps,
          onProgress: ({ progress }) => {
            process.stdout.write(`\r     Progress: ${Math.round(progress * 100)}%`);
          },
        });
        console.log(`\n     Saved: ${path.relative(projectRoot, outPath)}`);
      }
    }
  }

  console.log('\nRender complete.\n');
}

main().catch((err) => {
  console.error('\n[vod-forge] Render failed:');
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
