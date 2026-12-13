// Child process: runs jobs sent by the pool over IPC, one at a time.
import { runJob } from './job.js';
import type { JobSpec } from './types.js';

process.on('message', (msg: { id: number; job: JobSpec }) => {
  void (async () => {
    try {
      const result = await runJob(msg.job);
      process.send!({ id: msg.id, result });
    } catch (e) {
      process.send!({ id: msg.id, harnessError: String((e as Error)?.stack ?? e) });
    }
  })();
});
process.send!({ ready: true });
