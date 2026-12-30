import type { EvaluationRequest } from "./sandbox/evaluation.types.js";
import type {
  SandboxExecutionResult,
  TestCaseExecutionResult,
} from "./sandbox/sandbox.types.ts";
import { isDeepStrictEqual } from "node:util";

export type EvaluationVerdict =
  | "ACCEPTED"
  | "WRONG_ANSWER"
  | "COMPILATION_ERROR"
  | "RUNTIME_ERROR"
  | "TIME_LIMIT_EXCEEDED"
  | "MEMORY_LIMIT_EXCEEDED"
  | "SYSTEM_ERROR";

export type EvaluationAnalysis = {
  verdict: EvaluationVerdict;
  passedTestCases: number;
  totalTestCases: number;
};

function areEqual(actual: unknown, expected: unknown): boolean {
  return isDeepStrictEqual(actual, expected);
}

export function analyzeEvaluation(
  request: EvaluationRequest,
  result: SandboxExecutionResult
): EvaluationAnalysis {
  const totalTestCases = request.testCases.length;

  if (result.timedOut) {
    return {
      verdict: "TIME_LIMIT_EXCEEDED",
      passedTestCases: 0,
      totalTestCases,
    };
  }

  if (result.memoryExceeded) {
    return {
      verdict: "MEMORY_LIMIT_EXCEEDED",
      passedTestCases: 0,
      totalTestCases,
    };
  }

  if (result.outputLimitExceeded) {
    return {
      verdict: "SYSTEM_ERROR",
      passedTestCases: 0,
      totalTestCases,
    };
  }

  if (result.compilationError) {
    return {
      verdict: "COMPILATION_ERROR",
      passedTestCases: 0,
      totalTestCases,
    };
  }

  if (result.exitCode !== 0) {
    return {
      verdict: "RUNTIME_ERROR",
      passedTestCases: 0,
      totalTestCases,
    };
  }

  const resultsByOrder = new Map(
    result.testCaseResults.map((item) => [item.order, item])
  );

  let passedTestCases = 0;

  for (const testCase of request.testCases) {
    const execution = resultsByOrder.get(testCase.order);

    if (!execution) {
      return {
        verdict: "SYSTEM_ERROR",
        passedTestCases,
        totalTestCases,
      };
    }

    if (execution.error !== null) {
      return {
        verdict: "RUNTIME_ERROR",
        passedTestCases,
        totalTestCases,
      };
    }

    if (!areEqual(execution.output, testCase.expectedOutput)) {
      return {
        verdict: "WRONG_ANSWER",
        passedTestCases,
        totalTestCases,
      };
    }

    passedTestCases++;
  }

  return {
    verdict: "ACCEPTED",
    passedTestCases,
    totalTestCases,
  };
}