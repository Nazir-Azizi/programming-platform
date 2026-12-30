
import test from "node:test";
import assert from "node:assert/strict";

import { prisma } from "../lib/prisma.js";
import { processEvaluationJob } from "./evaluation.processor.js";

test(
  "processes a JavaScript submission and saves its evaluation result",
  { timeout: 120_000 },
  async () => {
    let userId: string | undefined;
    let problemId: string | undefined;
    let submissionId: string | undefined;
    let jobId: string | undefined;

    try {
      // 1. Create a test user.
      const user = await prisma.user.create({
        data: {
          name: "Evaluation Test User",
          email: `evaluation-test-${crypto.randomUUID()}@example.com`,
          passwordHash: "test-password-hash",
        },
      });

      userId = user.id;

      // 2. Get or create the JavaScript language.
      const language = await prisma.programmingLanguage.upsert({
        where: { name: "JavaScript" },
        update: {},
        create: {
          name: "JavaScript",
          version: "24",
        },
      });

      // 3. Create a test problem.
      const problem = await prisma.problem.create({
        data: {
          title: "Integration Test - Sum",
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

      // 4. Create test cases.
      await prisma.testCase.createMany({
        data: [
          {
            problemId: problem.id,
            input: JSON.stringify([2, 3]),
            expectedOutput: JSON.stringify(5),
            type: "SAMPLE",
            order: 1,
          },
          {
            problemId: problem.id,
            input: JSON.stringify([10, -4]),
            expectedOutput: JSON.stringify(6),
            type: "HIDDEN",
            order: 2,
          },
        ],
      });

      // 5. Create a submission.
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
          problemId: problem.id,
        },
      });

      submissionId = submission.id;

      // 6. Create its evaluation job.
      const job = await prisma.evaluationJob.create({
        data: {
          submissionId: submission.id,
        },
      });

      jobId = job.id;

      // 7. Process the job.
      const analysis = await processEvaluationJob({
        id: job.id,
        submissionId: submission.id,
      });

      // 8. Verify the returned analysis.
      assert.equal(analysis.verdict, "ACCEPTED");
      assert.equal(analysis.passedTestCases, 2);
      assert.equal(analysis.totalTestCases, 2);

      // 9. Verify the database records.
      const savedJob = await prisma.evaluationJob.findUnique({
        where: { id: job.id },
        include: {
          result: true,
        },
      });

      assert.ok(savedJob);
      assert.equal(savedJob.status, "COMPLETED");
      assert.ok(savedJob.completedAt);

      assert.ok(savedJob.result);
      assert.equal(savedJob.result.verdict, "ACCEPTED");
      assert.equal(savedJob.result.passedTests, 2);
      assert.equal(savedJob.result.totalTests, 2);

      console.log("Evaluation processor integration test passed.");
    } finally {
      // 10. Clean up test records.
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
);
