import { prisma } from "../lib/prisma.js";
import type { EvaluationRequest } from "./sandbox/evaluation.types.js";
import { executeCode } from "./sandbox/sandbox.service.js";
import { analyzeEvaluation } from "./evaluation.analyzer.js";

type EvaluationJobPayload = {
  id: string;
  submissionId: string;
};

export async function processEvaluationJob(
  job: EvaluationJobPayload
) {
  const submission = await prisma.submission.findUnique({
    where: {
      id: job.submissionId,
    },
    include: {
      language: true,
      problem: {
        include: {
          testCases: {
            orderBy: {
              order: "asc",
            },
          },
        },
      },
    },
  });

  if (!submission) {
    throw new Error(`Submission not found: ${job.submissionId}`);
  }

  if (!submission.language.isActive) {
    throw new Error(
      `Programming language is inactive: ${submission.language.name}`
    );
  }

  const evaluationRequest: EvaluationRequest = {
    submissionId: submission.id,

    sourceCode: submission.code,

    language: {
      name: submission.language.name,
      version: submission.language.version,
    },

    limits: {
      timeLimit: submission.problem.timeLimit,
      memoryLimit: submission.problem.memoryLimit,
    },

    testCases: submission.problem.testCases.map((testCase) => {
      const args: unknown = JSON.parse(testCase.input);
      const expectedOutput: unknown = JSON.parse(
        testCase.expectedOutput
      );

      if (!Array.isArray(args)) {
        throw new Error(
          `Invalid test case input at order ${testCase.order}`
        );
      }

      return {
        args,
        expectedOutput,
        order: testCase.order,
      };
    }),
  };

  const executionResult = await executeCode(evaluationRequest);

  const analysis = analyzeEvaluation(
    evaluationRequest,
    executionResult
  );

  const executionTimeMillisecond =
    executionResult.testCaseResults.reduce(
      (total, result) => total + result.executionTime,
      0
    );

  const memoryUsedKilobytes =
    executionResult.testCaseResults.length > 0
      ? Math.max(
          ...executionResult.testCaseResults.map(
            (result) => result.memoryUsed
          )
        ) * 1024
      : null;

  await prisma.$transaction([
    prisma.evaluationResult.create({
      data: {
        evaluationJobId: job.id,
        verdict: analysis.verdict,
        passedTests: analysis.passedTestCases,
        totalTests: analysis.totalTestCases,
        executionTimeMillisecond,
        memoryUsedKilobytes,
      },
    }),

    prisma.evaluationJob.update({
      where: {
        id: job.id,
      },
      data: {
        status:
          analysis.verdict === "SYSTEM_ERROR"
            ? "FAILED"
            : "COMPLETED",
        completedAt: new Date(),
      },
    }),
  ]);

  return analysis;
}