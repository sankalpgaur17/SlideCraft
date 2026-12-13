import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { JobResult, JobSpec } from './types.js';

const CHILD = fileURLToPath(new URL('./child.ts', import.meta.url));

interface Worker {
  proc: ChildProcess;
  ready: Promise<void>;
  jobs: number;
}

export interface PoolOptions {
  size: number;
  /** ms for one job (all of its runs). */
  timeoutMs: (job: JobSpec) => number;
  /** Recycle a child after this many jobs (keeps memory numbers honest). */
  maxJobs?: number;
  /** Heap limit per child, MB. */
  heapMb?: number;
}

export type JobOutcome =
  | { kind: 'result'; result: JobResult }
  | { kind: 'timeout'; ms: number }
  | { kind: 'crash'; detail: string };

/** Runs each job in a child process; a hang is killed at its timeout and a crash is reported. */
export class Pool {
  private idle: Worker[] = [];
  private waiting: Array<(w: Worker) => void> = [];
  private all = new Set<Worker>();
  private next = 1;

  constructor(private readonly o: PoolOptions) {}

  private spawn(): Worker {
    const proc = fork(CHILD, [], {
      execArgv: ['--import', 'tsx', `--max-old-space-size=${this.o.heapMb ?? 4096}`],
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      env: {
        ...process.env,
        TSX_TSCONFIG_PATH: fileURLToPath(new URL('../../tsconfig.json', import.meta.url)),
      },
    });
    proc.stderr?.on('data', () => {});
    const ready = new Promise<void>((res, rej) => {
      const on = (m: { ready?: boolean }) => {
        if (m?.ready) {
          proc.off('message', on);
          res();
        }
      };
      proc.on('message', on);
      proc.once('exit', (code) => rej(new Error(`child exited during start (${code})`)));
    });
    ready.catch(() => {});
    const w: Worker = { proc, ready, jobs: 0 };
    this.all.add(w);
    return w;
  }

  private acquire(): Promise<Worker> {
    const w = this.idle.pop();
    if (w) return Promise.resolve(w);
    if (this.all.size < this.o.size) return Promise.resolve(this.spawn());
    return new Promise((res) => this.waiting.push(res));
  }

  private release(w: Worker, dead: boolean): void {
    if (dead || w.jobs >= (this.o.maxJobs ?? 60)) {
      this.all.delete(w);
      if (!dead) w.proc.kill('SIGKILL');
      if (this.waiting.length) this.waiting.shift()!(this.spawn());
      return;
    }
    const waiter = this.waiting.shift();
    if (waiter) waiter(w);
    else this.idle.push(w);
  }

  async run(job: JobSpec): Promise<JobOutcome> {
    const w = await this.acquire();
    try {
      await w.ready;
    } catch (e) {
      this.release(w, true);
      return { kind: 'crash', detail: String(e) };
    }
    w.jobs++;
    const id = this.next++;
    const ms = this.o.timeoutMs(job);
    return new Promise<JobOutcome>((resolve) => {
      let stderr = '';
      const onErr = (d: Buffer) => {
        stderr = (stderr + d.toString()).slice(-2000);
      };
      w.proc.stderr?.on('data', onErr);
      const done = (o: JobOutcome, dead: boolean) => {
        clearTimeout(timer);
        w.proc.off('message', onMsg);
        w.proc.off('exit', onExit);
        w.proc.stderr?.off('data', onErr);
        this.release(w, dead);
        resolve(o);
      };
      const onMsg = (m: { id?: number; result?: JobResult; harnessError?: string }) => {
        if (m.id !== id) return;
        if (m.result) done({ kind: 'result', result: m.result }, false);
        else done({ kind: 'crash', detail: `harness: ${m.harnessError}` }, false);
      };
      const onExit = (code: number | null, sig: string | null) =>
        done(
          { kind: 'crash', detail: `child exited (${code ?? sig}): ${stderr.slice(-600)}` },
          true,
        );
      const timer = setTimeout(() => {
        w.proc.kill('SIGKILL');
        done({ kind: 'timeout', ms }, true);
      }, ms);
      w.proc.on('message', onMsg);
      w.proc.once('exit', onExit);
      w.proc.send({ id, job });
    });
  }

  close(): void {
    for (const w of this.all) w.proc.kill('SIGKILL');
    this.all.clear();
    this.idle = [];
  }
}
