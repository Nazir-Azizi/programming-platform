
import test from "node:test";
import assert from "node:assert/strict";

import { createEvaluationWorker } from "./evaluation.worker.js";

type Job = {
  id: string;
  submissionId: string;
};

function createDeferred() {
  let resolve!: () => void;

  const promise = new Promise<void>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

function createDependencies(overrides: {
  claimNextJob?: () => Promise<Job | null>;
  processJob?: (job: Job) => Promise<unknown>;
  markJobFailed?: (jobId: string) => Promise<void>;
  recoverStaleJobs?: () => Promise<void>;
} = {}) {
  return {
    claimNextJob: overrides.claimNextJob ??
      (async () => null),

    processJob: overrides.processJob ??
      (async () => undefined),

    markJobFailed: overrides.markJobFailed ??
      (async () => undefined),

    recoverStaleJobs: overrides.recoverStaleJobs ??
      (async () => undefined),

    delay: async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
    },
  };
}

const job: Job = {
  id: "job-1",
  submissionId: "submission-1",
};

test("recovers stale jobs when the worker starts", async () => {
  let recoveryCalls = 0;

  const worker = createEvaluationWorker(
    createDependencies({
      recoverStaleJobs: async () => {
        recoveryCalls++;
      },
    }),
  );

  const workerPromise = worker.start();

  await worker.stop();

  await workerPromise;

  assert.equal(recoveryCalls, 1);
});

test("claims and processes a pending job", async () => {
  let claimCalls = 0;
  let processedJob: Job | null = null;

  const processingStarted = createDeferred();
  const finishProcessing = createDeferred();

  const worker = createEvaluationWorker(
    createDependencies({
      claimNextJob: async () => {
        claimCalls++;

        return claimCalls === 1 ? job : null;
      },

      processJob: async (claimedJob) => {
        processedJob = claimedJob;
        processingStarted.resolve();

        await finishProcessing.promise;
      },
    }),
  );

  const workerPromise = worker.start();

  await processingStarted.promise;

  finishProcessing.resolve();

  await worker.stop();
  await workerPromise;

  assert.equal(claimCalls, 1);
  assert.deepEqual(processedJob, job);
});

test("marks a job as FAILED when processing throws", async () => {
  const failedJobIds: string[] = [];
  const failureHandled = createDeferred();

  let claimCalls = 0;

  const worker = createEvaluationWorker(
    createDependencies({
      claimNextJob: async () => {
        claimCalls++;

        return claimCalls === 1 ? job : null;
      },

      processJob: async () => {
        throw new Error("Evaluation failed");
      },

      markJobFailed: async (jobId) => {
        failedJobIds.push(jobId);
        failureHandled.resolve();
      },
    }),
  );

  const workerPromise = worker.start();

  await failureHandled.promise;

  await worker.stop();
  await workerPromise;

  assert.deepEqual(failedJobIds, ["job-1"]);
});

test("does not claim another job after shutdown is requested", async () => {
  let claimCalls = 0;

  const processingStarted = createDeferred();
  const finishProcessing = createDeferred();

  const worker = createEvaluationWorker(
    createDependencies({
      claimNextJob: async () => {
        claimCalls++;

        return claimCalls === 1 ? job : null;
      },

      processJob: async () => {
        processingStarted.resolve();
        await finishProcessing.promise;
      },
    }),
  );

  const workerPromise = worker.start();

  await processingStarted.promise;

  const stopPromise = worker.stop();

  finishProcessing.resolve();

  await stopPromise;
  await workerPromise;

  assert.equal(claimCalls, 1);
});

test("does not start the worker twice", async () => {
  const recoveryStarted = createDeferred();
  const finishRecovery = createDeferred();

  let recoveryCalls = 0;

  const worker = createEvaluationWorker(
    createDependencies({
      recoverStaleJobs: async () => {
        recoveryCalls++;
        recoveryStarted.resolve();

        await finishRecovery.promise;
      },
    }),
  );

  const firstStart = worker.start();

  await recoveryStarted.promise;

  const secondStart = worker.start();

  assert.equal(firstStart, secondStart);

  finishRecovery.resolve();

  await worker.stop();

  assert.equal(recoveryCalls, 1);
});
