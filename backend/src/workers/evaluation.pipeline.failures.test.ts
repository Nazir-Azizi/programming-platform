
import test from "node:test";
import assert from "node:assert/strict";

import { prisma } from "../lib/prisma.js";
import { processEvaluationJob } from "./evaluation.processor.js";
import { createEvaluationWorker } from "./evaluation.worker.js";

async function runPipelineTest(
  sourceCode: string,
  expectedVerdict:
    | "WRONG_ANSWER"
    | "RUNTIME_ERROR"
    | "COMPILATION_ERROR"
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
        name: "Pipeline Failure Test User",
        email: `pipeline-${crypto.randomUUID()}@example.com`,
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
        title: "Pipeline Failure Test",
        description: "Return the sum of two numbers.",
        difficulty: "BEGINNER",
        constraints: "Inputs are integers.",
        inputFormat: "Two integers.",
        outputFormat: "Their sum.",
        timeLimit: 5000,
        memoryLimit: 128,
      },
    });

    problemId = problem.id;

    await prisma.testCase.createMany({
      data: [
        {
          problemId,
          input: JSON.stringify([2, 3]),
          expectedOutput: JSON.stringify(5),
          type: "SAMPLE",
          order: 1,
        },
      ],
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
          SET
            status = 'PROCESSING',
            "startedAt" = NOW()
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
    if (worker) {
      await worker.stop();
    }

    if (workerPromise) {
      await workerPromise;
    }

    if (jobId) {
      await prisma.evaluationJob.deleteMany({
        where: { id: jobId },
      });
    }

    if (submissionId) {
      await prisma.submission.deleteMany({
        where: { id: submissionId },
      });
    }

    if (problemId) {
      await prisma.problem.deleteMany({
        where: { id: problemId },
      });
    }

    if (userId) {
      await prisma.user.deleteMany({
        where: { id: userId },
      });
    }
  }
}

test("pipeline detects WRONG_ANSWER", async () => {
  await runPipelineTest(
    `
class Solution {
  solve(a, b) {
    return a - b;
  }
}
`,
    "WRONG_ANSWER"
  );
});

test("pipeline detects RUNTIME_ERROR", async () => {
  await runPipelineTest(
    `
class Solution {
  solve(a, b) {
    throw new Error("Intentional runtime error");
  }
}
`,
    "RUNTIME_ERROR"
  );
});

test("pipeline detects COMPILATION_ERROR", async () => {
  await runPipelineTest(
    `
class Solution {
  solve(a, b) {
    return a + ;
  }
}
`,
    "COMPILATION_ERROR"
  );
});
