export type EvaluationJob = {
  id: string;
  submissionId: string;
};

export type WorkerDependencies = {
  claimNextJob: () => Promise<EvaluationJob | null>;
  recoverStaleJobs: () => Promise<void>;
  markJobFailed: (jobId: string) => Promise<void>;
  processJob: (job: EvaluationJob) => Promise<unknown>;
  delay: (milliseconds: number) => Promise<void>;
};

const POLLING_INTERVAL = 1000;
const RECOVERY_INTERVAL = 60_000;

export function createEvaluationWorker(
  dependencies: WorkerDependencies
) {
  let isRunning = false;
  let workerPromise: Promise<void> | null = null;

  async function run(): Promise<void> {
    console.log("Evaluation worker started");

    try {
      await dependencies.recoverStaleJobs();

      let lastRecovery = Date.now();

      while (isRunning) {
        try {
          if (Date.now() - lastRecovery >= RECOVERY_INTERVAL) {
            await dependencies.recoverStaleJobs();
            lastRecovery = Date.now();
          }

          if (!isRunning) break;

          const job = await dependencies.claimNextJob();

          if (!job) {
            await dependencies.delay(POLLING_INTERVAL);
            continue;
          }

          try {
            await dependencies.processJob(job);
          } catch (error) {
            console.error(
              `Failed to process evaluation job ${job.id}:`,
              error
            );

            await dependencies.markJobFailed(job.id);
          }
        } catch (error) {
          console.error("Evaluation worker error:", error);

          if (isRunning) {
            await dependencies.delay(POLLING_INTERVAL);
          }
        }
      }
    } finally {
      isRunning = false;
      console.log("Evaluation worker stopped");
    }
  }

  function start(): Promise<void> {
    if (workerPromise) return workerPromise;

    isRunning = true;
    workerPromise = run();

    return workerPromise;
  }

  async function stop(): Promise<void> {
    if (!workerPromise) return;

    isRunning = false;

    await workerPromise;
    workerPromise = null;
  }

  return { start, stop };
}