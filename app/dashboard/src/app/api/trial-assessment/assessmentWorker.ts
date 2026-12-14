import { createInterface } from "node:readline";
import { execFile } from "node:child_process";

export function assessmentWorker(command: string, args: string[], repository: string, input: unknown, timeout: number, env?: NodeJS.ProcessEnv, onProgress?: (stage: string) => void, maxBuffer = 512 * 1024) {
  return new Promise<unknown>((resolve, reject) => {
    const child = execFile(command, args, { cwd: repository, timeout, maxBuffer, env }, (error, stdout) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(stdout)); } catch (error) { reject(error); }
    });
    if (onProgress && child.stderr) {
      const lines = createInterface({ input: child.stderr });
      lines.on("line", (line) => {
        if (line.startsWith("assessment-stage:")) onProgress(line.slice("assessment-stage:".length));
      });
    }
    child.stdin?.on("error", (error: NodeJS.ErrnoException) => {
      // Archive extractors can exit without reading stdin. Use their exit status.
      if (error.code !== "EPIPE") reject(error);
    });
    child.stdin?.end(JSON.stringify(input));
  });
}
