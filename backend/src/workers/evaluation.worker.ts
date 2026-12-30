
// import { prisma } from "../lib/prisma.js";
// import { processEvaluationJob } from "./evaluation.processor.js";

// async function claimNextJob() {
//   const jobs = await prisma.$queryRaw<
//     { id: string; submissionId: string }[]
//   >`
//     UPDATE "EvaluationJob"
//     SET
//       status = 'PROCESSING',
//       "startedAt" = NOW()
//     WHERE id = (
//       SELECT id
//       FROM "EvaluationJob"
//       WHERE status = 'PENDING'
//       ORDER BY "createdAt" ASC
//       FOR UPDATE SKIP LOCKED
//       LIMIT 1
//     )
//     RETURNING id, "submissionId";
//   `;

//   return jobs[0] ?? null;
// }

// const POLLING_INTERVAL = 1000;
// const RECOVERY_INTERVAL = 60_000;

// const delay = (ms: number) =>
//   new Promise((resolve) => setTimeout(resolve, ms));

// let isRunning = true;
// let lastRecovery = Date.now();

// export async function startEvaluationWorker() {
//   console.log("Evaluation worker started");

//   try {
//     await recoverStaleJobs();

//     while (isRunning) {
//       if (Date.now() - lastRecovery >= RECOVERY_INTERVAL) {
//         await recoverStaleJobs();
//         lastRecovery = Date.now();
//       }

//       if (!isRunning) break;

//       try {
//         const job = await claimNextJob();

//         if (!job) {
//           await delay(POLLING_INTERVAL);
//           continue;
//         }

//         try {
//           await processEvaluationJob(job);
//         } catch (error) {
//           console.error(`Evaluation job ${job.id} failed:`, error);

//           await prisma.evaluationJob.update({
//             where: { id: job.id },
//             data: {
//               status: "FAILED",
//               completedAt: new Date(),
//             },
//           });
//         }
//       } catch (error) {
//         console.error("Worker error:", error);
//         await delay(POLLING_INTERVAL);
//       }
//     }
//   } finally {
//     // await prisma.$disconnect();
//     console.log("Evaluation worker stopped");
//   }
// }

// export function stopEvaluationWorker() {
//   if (!isRunning) return;

//   console.log("Worker shutdown requested. Finishing current job...");
//   isRunning = false;
// }

// // process.on("SIGINT", stopEvaluationWorker);
// // process.on("SIGTERM", stopEvaluationWorker);

// async function recoverStaleJobs(): Promise<void> {
//   const staleThreshold = new Date(Date.now() - 5 * 60 * 1000);

//   await prisma.evaluationJob.updateMany({
//     where: {
//       status: "PROCESSING",
//       startedAt: {
//         lt: staleThreshold,
//       },
//     },
//     data: {
//       status: "PENDING",
//       startedAt: null,
//     },
//   });
// }





// import { prisma } from "../lib/prisma.js";
// import { processEvaluationJob } from "./evaluation.processor.js";

// type EvaluationJob = {
//   id: string;
//   submissionId: string;
// };

// type WorkerDependencies = {
//   claimNextJob: () => Promise<EvaluationJob | null>;
//   processJob: (job: EvaluationJob) => Promise<unknown>;
//   markJobFailed: (jobId: string) => Promise<void>;
//   recoverStaleJobs: () => Promise<void>;
//   delay: (ms: number) => Promise<void>;
// };

// const POLLING_INTERVAL = 1000;
// const RECOVERY_INTERVAL = 60_000;

// function createDelay(ms: number): Promise<void> {
//   return new Promise((resolve) => setTimeout(resolve, ms));
// }

// export function createEvaluationWorker(
//   dependencies: WorkerDependencies,
// ) {
//   let isRunning = false;
//   let workerPromise: Promise<void> | null = null;

//   async function run(): Promise<void> {
//     let lastRecovery = Date.now();

//     console.log("Evaluation worker started");

//     try {
//       await dependencies.recoverStaleJobs();

//       while (isRunning) {
//         try {
//           if (Date.now() - lastRecovery >= RECOVERY_INTERVAL) {
//             await dependencies.recoverStaleJobs();
//             lastRecovery = Date.now();
//           }

//           if (!isRunning) break;

//           const job = await dependencies.claimNextJob();

//           if (!job) {
//             await dependencies.delay(POLLING_INTERVAL);
//             continue;
//           }

//           try {
//             await dependencies.processJob(job);
//           } catch (error) {
//             console.error(`Evaluation job ${job.id} failed:`, error);

//             await dependencies.markJobFailed(job.id);
//           }
//         } catch (error) {
//           console.error("Worker error:", error);

//           if (isRunning) {
//             await dependencies.delay(POLLING_INTERVAL);
//           }
//         }
//       }
//     } finally {
//       isRunning = false;
//       console.log("Evaluation worker stopped");
//     }
//   }

//   function start(): Promise<void> {
//     if (workerPromise) {
//       return workerPromise;
//     }

//     isRunning = true;
//     workerPromise = run();

//     return workerPromise;
//   }

//   async function stop(): Promise<void> {
//     if (!workerPromise) return;

//     isRunning = false;

//     await workerPromise;
//     workerPromise = null;
//   }

//   return { start, stop };
// }

// async function claimNextJob(): Promise<EvaluationJob | null> {
//   const jobs = await prisma.$queryRaw<EvaluationJob[]>`
//     UPDATE "EvaluationJob"
//     SET
//       status = 'PROCESSING',
//       "startedAt" = NOW()
//     WHERE id = (
//       SELECT id
//       FROM "EvaluationJob"
//       WHERE status = 'PENDING'
//       ORDER BY "createdAt" ASC
//       FOR UPDATE SKIP LOCKED
//       LIMIT 1
//     )
//     RETURNING id, "submissionId";
//   `;

//   return jobs[0] ?? null;
// }

// async function recoverStaleJobs(): Promise<void> {
//   const staleThreshold = new Date(Date.now() - 5 * 60 * 1000);

//   await prisma.evaluationJob.updateMany({
//     where: {
//       status: "PROCESSING",
//       startedAt: {
//         lt: staleThreshold,
//       },
//     },
//     data: {
//       status: "PENDING",
//       startedAt: null,
//     },
//   });
// }

// const worker = createEvaluationWorker({
//   claimNextJob,
//   processJob: processEvaluationJob,
//   recoverStaleJobs,

//   markJobFailed: async (jobId) => {
//     await prisma.evaluationJob.update({
//       where: { id: jobId },
//       data: {
//         status: "FAILED",
//         completedAt: new Date(),
//       },
//     });
//   },

//   delay: createDelay,
// });

// export function startEvaluationWorker(): Promise<void> {
//   return worker.start();
// }

// export function stopEvaluationWorker(): Promise<void> {
//   return worker.stop();
// }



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