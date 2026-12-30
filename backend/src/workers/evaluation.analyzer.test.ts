
import test from "node:test";
import assert from "node:assert/strict";

import { analyzeEvaluation } from "./evaluation.analyzer.js";
import type { EvaluationRequest } from "./sandbox/evaluation.types.js";
import type { SandboxExecutionResult } from "./sandbox/sandbox.types.js";

const request: EvaluationRequest = {
  submissionId: "test-submission",
  sourceCode: "",
  language: { name: "JavaScript", version: "24" },
  limits: { timeLimit: 1000, memoryLimit: 128 },
  testCases: [
    { args: [2, 3], expectedOutput: 5, order: 1 },
    { args: [[1, 2]], expectedOutput: [1, 2], order: 2 },
  ],
};

function createResult(
  overrides: Partial<SandboxExecutionResult> = {},
): SandboxExecutionResult {
  return {
    compilationError: null,
    testCaseResults: [
      { order: 1, output: 5, error: null },
      { order: 2, output: [1, 2], error: null },
    ],
    timedOut: false,
    memoryExceeded: false,
    outputLimitExceeded: false,
    exitCode: 0,
    executionTime: 100,
    memoryUsed: 20,
    ...overrides,
  };
}

test("returns ACCEPTED when all test cases pass", () => {
  assert.equal(
    analyzeEvaluation(request, createResult()).verdict,
    "ACCEPTED",
  );
});

test("returns WRONG_ANSWER when an output differs", () => {
  const result = createResult({
    testCaseResults: [
      { order: 1, output: 10, error: null },
      { order: 2, output: [1, 2], error: null },
    ],
  });

  assert.equal(analyzeEvaluation(request, result).verdict, "WRONG_ANSWER");
});

test("returns RUNTIME_ERROR when a test case throws an error", () => {
  const result = createResult({
    testCaseResults: [
      { order: 1, output: null, error: "Runtime failure" },
      { order: 2, output: [1, 2], error: null },
    ],
  });

  assert.equal(analyzeEvaluation(request, result).verdict, "RUNTIME_ERROR");
});

test("returns COMPILATION_ERROR when compilation fails", () => {
  const result = createResult({
    compilationError: "Syntax error",
    exitCode: 1,
  });

  assert.equal(analyzeEvaluation(request, result).verdict, "COMPILATION_ERROR");
});

test("returns TIME_LIMIT_EXCEEDED when execution times out", () => {
  const result = createResult({ timedOut: true, exitCode: null });

  assert.equal(analyzeEvaluation(request, result).verdict, "TIME_LIMIT_EXCEEDED");
});

test("returns MEMORY_LIMIT_EXCEEDED when memory limit is exceeded", () => {
  const result = createResult({ memoryExceeded: true, exitCode: null });

  assert.equal(analyzeEvaluation(request, result).verdict, "MEMORY_LIMIT_EXCEEDED");
});

test("returns RUNTIME_ERROR when the process exits unsuccessfully", () => {
  const result = createResult({ exitCode: 1 });

  assert.equal(analyzeEvaluation(request, result).verdict, "RUNTIME_ERROR");
});

test("returns SYSTEM_ERROR when a test result is missing", () => {
  const result = createResult({
    testCaseResults: [
      { order: 1, output: 5, error: null },
    ],
  });

  assert.equal(analyzeEvaluation(request, result).verdict, "SYSTEM_ERROR");
});

test("returns SYSTEM_ERROR when output limit is exceeded", () => {
  const result = createResult({ outputLimitExceeded: true });

  assert.equal(analyzeEvaluation(request, result).verdict, "SYSTEM_ERROR");
});
