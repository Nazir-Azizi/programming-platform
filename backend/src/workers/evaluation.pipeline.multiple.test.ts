
import test from "node:test";
import assert from "node:assert/strict";

import { prisma } from "../lib/prisma.js";
import { processEvaluationJob } from "./evaluation.processor.js";
import { createEvaluationWorker } from "./evaluation.worker.js";

test(
  "evaluation worker processes multiple submissions",
  { timeout: 120_000 },
  async () => {
    const user = await prisma.user.create({
      data: {
        name: "Multiple Pipeline Test User",
        email: `multiple-pipeline-${crypto.randomUUID()}@example.com`,
        passwordHash: "test-password-hash",
      },
    });

    let problemId: string | undefined;
    const jobIds: string[] = [];
    const submissionIds: string[] = [];

    try {
      const language = await prisma.programmingLanguage.upsert({
        where: { name: "JavaScript" },
        update: {},
        create: { name: "JavaScript", version: "24" },
      });

      const problem = await prisma.problem.create({
        data: {
          title: "Multiple Pipeline Test - Sum",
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
          {
            problemId,
            input: JSON.stringify([10, -4]),
            expectedOutput: JSON.stringify(6),
            type: "HIDDEN",
            order: 2,
          },
        ],
      });

      // Create three independent submissions and jobs.
      for (let i = 0; i < 3; i++) {
        const submission = await prisma.submission.create({
          data: {
            code: `
class Solution {
  solve(a, b) {
    return a + b;
  }
}
`,
            languageId: language.id,
            userId: user.id,
            problemId,
          },
        });

        submissionIds.push(submission.id);

        const job = await prisma.evaluationJob.create({
          data: { submissionId: submission.id },
        });

        jobIds.push(job.id);
      }

      const worker = createEvaluationWorker({
        claimNextJob: async () => {
          const jobs = await prisma.$queryRaw<
            { id: string; submissionId: string }[]
          >`
            UPDATE "EvaluationJob"
            SET
              status = 'PROCESSING',
              "startedAt" = NOW()
            WHERE id = (
              SELECT id
              FROM "EvaluationJob"
              WHERE status = 'PENDING'
                AND id IN (
                  SELECT unnest(${jobIds}::uuid[])
                )
              ORDER BY "createdAt" ASC
              FOR UPDATE SKIP LOCKED
              LIMIT 1
            )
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

      const workerPromise = worker.start();

      try {
        const deadline = Date.now() + 90_000;
        let completedJobs = 0;

        while (Date.now() < deadline) {
          const jobs = await prisma.evaluationJob.findMany({
            where: { id: { in: jobIds } },
            include: { result: true },
          });

          completedJobs = jobs.filter(
            (job) =>
              job.status === "COMPLETED" ||
              job.status === "FAILED"
          ).length;

          if (completedJobs === 3) break;

          await new Promise((resolve) => setTimeout(resolve, 200));
        }

        const results = await prisma.evaluationJob.findMany({
          where: { id: { in: jobIds } },
          include: { result: true },
        });

        assert.equal(results.length, 3);
        assert.equal(completedJobs, 3);

        for (const result of results) {
          assert.equal(result.status, "COMPLETED");
          assert.ok(result.result);
          assert.equal(result.result.verdict, "ACCEPTED");
          assert.equal(result.result.passedTests, 2);
          assert.equal(result.result.totalTests, 2);
        }

        console.log("Multiple evaluation pipeline test passed.");
      } finally {
        await worker.stop();
        await workerPromise;
      }
    } finally {
      await prisma.evaluationJob.deleteMany({
        where: { id: { in: jobIds } },
      });

      await prisma.submission.deleteMany({
        where: { id: { in: submissionIds } },
      });

      if (problemId) {
        await prisma.problem.deleteMany({
          where: { id: problemId },
        });
      }

      await prisma.user.deleteMany({
        where: { id: user.id },
      });
    }
  }
);
