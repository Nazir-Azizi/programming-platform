
import test from "node:test";
import assert from "node:assert/strict";

import { prisma } from "../lib/prisma.js";
import { processEvaluationJob } from "./evaluation.processor.js";
import { createEvaluationWorker } from "./evaluation.worker.js";

async function runLimitTest(
  sourceCode: string,
  timeLimit: number,
  memoryLimit: number,
  expectedVerdict: "TIME_LIMIT_EXCEEDED" | "MEMORY_LIMIT_EXCEEDED"
) {
  let userId: string | undefined;
  let problemId: string | undefined;
  let submissionId: string | undefined;
  let jobId: string | undefined;

  let worker: ReturnType<typeof createEvaluationWorker> | undefined;
  let workerPromise: Promise<void> | undefined;

  try {
    const user = await prisma.user.create({
      data: {
        name: "Resource Limit Test User",
        email: `limit-test-${crypto.randomUUID()}@example.com`,
        passwordHash: "test-password-hash",
      },
    });

    userId = user.id;

    const language = await prisma.programmingLanguage.upsert({
      where: { name: "JavaScript" },
      update: {},
      create: {
        name: "JavaScript",
        version: "24",
      },
    });

    const problem = await prisma.problem.create({
      data: {
        title: "Resource Limit Test",
        description: "Return a value.",
        difficulty: "BEGINNER",
        constraints: "No constraints.",
        inputFormat: "No arguments.",
        outputFormat: "A number.",
        timeLimit,
        memoryLimit,
      },
    });

    problemId = problem.id;

    await prisma.testCase.create({
      data: {
        problemId,
        input: JSON.stringify([]),
        expectedOutput: JSON.stringify(1),
        type: "SAMPLE",
        order: 1,
      },
    });

    const submission = await prisma.submission.create({
      data: {
        code: sourceCode,
        languageId: language.id,
        userId,
        problemId,
      },
    });

    submissionId = submission.id;

    const job = await prisma.evaluationJob.create({
      data: { submissionId },
    });

    jobId = job.id;

    worker = createEvaluationWorker({
      claimNextJob: async () => {
        const jobs = await prisma.$queryRaw<
          { id: string; submissionId: string }[]
        >`
          UPDATE "EvaluationJob"
          SET status = 'PROCESSING', "startedAt" = NOW()
          WHERE id = ${job.id}::uuid
            AND status = 'PENDING'
          RETURNING id, "submissionId";
        `;

        return jobs[0] ?? null;
      },

      recoverStaleJobs: async () => {},

      markJobFailed: async (failedJobId) => {
        await prisma.evaluationJob.update({
          where: { id: failedJobId },
          data: {
            status: "FAILED",
            completedAt: new Date(),
          },
        });
      },

      processJob: processEvaluationJob,

      delay: (milliseconds) =>
        new Promise((resolve) => setTimeout(resolve, milliseconds)),
    });

    workerPromise = worker.start();

    const deadline = Date.now() + 90_000;
    let savedJob = null;

    while (Date.now() < deadline) {
      savedJob = await prisma.evaluationJob.findUnique({
        where: { id: job.id },
        include: { result: true },
      });

      if (
        savedJob?.status === "COMPLETED" ||
        savedJob?.status === "FAILED"
      ) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    assert.ok(savedJob, "Evaluation job was not found");
    assert.equal(savedJob.status, "COMPLETED");
    assert.ok(savedJob.result, "Evaluation result was not saved");
    assert.equal(savedJob.result.verdict, expectedVerdict);
  } finally {
    if (worker) await worker.stop();
    if (workerPromise) await workerPromise;

    if (jobId) {
      await prisma.evaluationJob.deleteMany({ where: { id: jobId } });
    }

    if (submissionId) {
      await prisma.submission.deleteMany({ where: { id: submissionId } });
    }

    if (problemId) {
      await prisma.problem.deleteMany({ where: { id: problemId } });
    }

    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  }
}

test(
  "pipeline detects TIME_LIMIT_EXCEEDED",
  { timeout: 120_000 },
  async () => {
    await runLimitTest(
      `
class Solution {
  solve() {
    while (true) {}
  }
}
`,
      1000,
      128,
      "TIME_LIMIT_EXCEEDED"
    );
  }
);

test(
  "pipeline detects MEMORY_LIMIT_EXCEEDED",
  { timeout: 120_000 },
  async () => {
    await runLimitTest(
      `
class Solution {
  solve() {
    const buffer = Buffer.alloc(512 * 1024 * 1024);
    buffer.fill(1);
    return buffer.length;
  }
}
`,
      10000,
      128,
      "MEMORY_LIMIT_EXCEEDED"
    );
  }
);
