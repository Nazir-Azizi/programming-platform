import {
  claimNextJob,
  recoverStaleJobs,
  markJobFailed,
  processEvaluationJob,
} from "./evaluation.worker.dependencies.js";

import { createEvaluationWorker } from "./evaluation.worker.js";

const worker = createEvaluationWorker({
  claimNextJob,
  recoverStaleJobs,
  markJobFailed,
  processJob: processEvaluationJob,

  delay: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
});

export function startEvaluationWorker() {
  return worker.start();
}

export function stopEvaluationWorker() {
  return worker.stop();
}