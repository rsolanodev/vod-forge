import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ExecResult {
  stdout: string;
  stderr: string;
}

export async function runBinary(
  command: string,
  args: string[],
  options?: { cwd?: string; maxBufferBytes?: number },
): Promise<ExecResult> {
  const { stdout, stderr } = await execFileAsync(command, args, {
    cwd: options?.cwd,
    maxBuffer: options?.maxBufferBytes ?? 64 * 1024 * 1024,
    windowsHide: true,
  });
  return {
    stdout: stdout.toString(),
    stderr: stderr.toString(),
  };
}

export async function checkBinaryAvailable(command: string, args = ['-version']): Promise<boolean> {
  try {
    await runBinary(command, args);
    return true;
  } catch {
    return false;
  }
}
