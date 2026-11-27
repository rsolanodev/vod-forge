import path from 'node:path';
import { runAnalysisPipeline } from './plan-builder.js';

function parseArgs(argv: string[]): { configPath: string; outPath?: string } {
  let configPath = 'config.json';
  let outPath: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--config' || arg === '-c') && argv[i + 1]) {
      configPath = argv[++i]!;
    } else if ((arg === '--out' || arg === '-o') && argv[i + 1]) {
      outPath = argv[++i]!;
    }
  }
  return { configPath, outPath };
}

async function main() {
  const { configPath, outPath } = parseArgs(process.argv.slice(2));
  const projectRoot = process.cwd();

  console.log('\n=== vod-forge :: Editorial Analysis Pipeline ===\n');

  const { plan, editPlanPath, warnings } = await runAnalysisPipeline({
    projectRoot,
    configPath,
    editPlanOutputPath: outPath,
  });

  console.log('\n--- Edit Plan Summary ---');
  console.log(`  Source mode       : ${plan.source.mode}`);
  console.log(`  Raw duration      : ${plan.stats.rawDurationSec.toFixed(2)}s`);
  console.log(
    `  Edited LongForm   : ${plan.stats.editedLongDurationSec.toFixed(2)}s (-${plan.stats.silenceRemovedSec.toFixed(2)}s silence removed)`,
  );
  console.log(`  Segments kept     : ${plan.stats.totalSegments}`);
  console.log(`  Camera cues       : ${plan.stats.totalCameraCues}`);
  console.log(`  SFX cues          : ${plan.stats.totalSfxCues}`);
  console.log(`  Words captioned   : ${plan.stats.totalWordsTranscribed}`);
  console.log(`  Shorts extracted  : ${plan.stats.totalShortsExtracted}`);
  for (const s of plan.shorts) {
    console.log(
      `    - ${s.id}: ${s.durationSec.toFixed(1)}s | score ${s.score}/100 | template=${s.template} | "${s.hookText}"`,
    );
  }
  console.log(`  Output JSON       : ${path.relative(projectRoot, editPlanPath)}`);

  if (warnings.length > 0) {
    console.log('\n--- Notes / Warnings ---');
    for (const w of warnings) {
      console.log(`  [!] ${w}`);
    }
  }

  console.log('\nNext steps:');
  console.log('  1. Preview & tweak visually : npm run preview');
  console.log('  2. Render 16:9 LongForm     : npm run render:long');
  console.log('  3. Render 9:16 ShortForm(s) : npm run render:short');
  console.log('  4. Render everything        : npm run render:all\n');
}

main().catch((err) => {
  console.error('\n[vod-forge] Analysis pipeline failed:');
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
