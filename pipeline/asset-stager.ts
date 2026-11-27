import fs from 'node:fs/promises';
import path from 'node:path';
import type { SfxType } from '../src/shared/index.js';
import type { AvailableSfxMap } from './editorial/sfx-director.js';

const SFX_TYPES: SfxType[] = ['whoosh', 'pop', 'riser', 'impact', 'notification'];
const AUDIO_EXTENSIONS = ['.wav', '.mp3', '.ogg', '.m4a'];

function toPosixRelative(fromDir: string, targetFile: string): string {
  return path.relative(fromDir, targetFile).split(path.sep).join('/');
}

/**
 * Stages a local file into `public/` so Remotion `staticFile()` can serve it reliably
 * across Windows, macOS, and Linux. Uses hard links when on the same volume (instant, zero extra disk),
 * falling back to file copy when cross-device or already present.
 */
export async function stageFileIntoPublic(
  sourcePath: string,
  publicDir: string,
  targetRelativePath: string,
): Promise<string> {
  const destPath = path.resolve(publicDir, targetRelativePath);
  await fs.mkdir(path.dirname(destPath), { recursive: true });

  const resolvedSource = path.resolve(sourcePath);
  if (resolvedSource === destPath) {
    return toPosixRelative(publicDir, destPath);
  }

  try {
    const [srcStat, dstStat] = await Promise.all([fs.stat(resolvedSource), fs.stat(destPath)]);
    if (srcStat.ino === dstStat.ino && srcStat.dev === dstStat.dev) {
      return toPosixRelative(publicDir, destPath);
    }
    if (srcStat.size === dstStat.size && srcStat.mtimeMs <= dstStat.mtimeMs) {
      return toPosixRelative(publicDir, destPath);
    }
    await fs.rm(destPath, { force: true });
  } catch {
    // Destination does not exist yet
  }

  try {
    await fs.link(resolvedSource, destPath);
  } catch {
    await fs.copyFile(resolvedSource, destPath);
  }

  return toPosixRelative(publicDir, destPath);
}

/**
 * Scans `assets/sfx` for supported SFX files (`whoosh`, `pop`, `riser`, `impact`, `notification`),
 * stages them into `public/assets/sfx/`, and returns a map of public-relative paths.
 */
export async function stageAndDiscoverSfx(
  sfxDir: string,
  publicDir: string,
): Promise<AvailableSfxMap> {
  const map: AvailableSfxMap = {};

  let entries: string[];
  try {
    entries = await fs.readdir(sfxDir);
  } catch {
    return map;
  }

  for (const sfxType of SFX_TYPES) {
    const match = entries.find((file) => {
      const lower = file.toLowerCase();
      const ext = path.extname(lower);
      const base = path.basename(lower, ext);
      return AUDIO_EXTENSIONS.includes(ext) && (base === sfxType || base.startsWith(`${sfxType}-`) || base.startsWith(`${sfxType}_`));
    });

    if (match) {
      const fullPath = path.join(sfxDir, match);
      const publicRel = await stageFileIntoPublic(fullPath, publicDir, `assets/sfx/${match}`);
      map[sfxType] = publicRel;
    }
  }

  return map;
}

/**
 * Resolves and stages background music from explicit config path or first audio file in `assets/music`.
 */
export async function stageBackgroundMusic(
  projectRoot: string,
  publicDir: string,
  configuredMusicPath?: string,
): Promise<{ src: string; title: string } | null> {
  let musicFilePath: string | null = null;

  if (configuredMusicPath) {
    const resolved = path.resolve(projectRoot, configuredMusicPath);
    try {
      await fs.access(resolved);
      musicFilePath = resolved;
    } catch {
      return null;
    }
  } else {
    const musicDir = path.resolve(projectRoot, 'assets', 'music');
    try {
      const files = await fs.readdir(musicDir);
      const firstAudio = files
        .filter((f) => AUDIO_EXTENSIONS.includes(path.extname(f).toLowerCase()))
        .sort()[0];
      if (firstAudio) {
        musicFilePath = path.join(musicDir, firstAudio);
      }
    } catch {
      return null;
    }
  }

  if (!musicFilePath) return null;

  const fileName = path.basename(musicFilePath);
  const publicSrc = await stageFileIntoPublic(musicFilePath, publicDir, `assets/music/${fileName}`);
  const title = path.basename(fileName, path.extname(fileName));

  return { src: publicSrc, title };
}
