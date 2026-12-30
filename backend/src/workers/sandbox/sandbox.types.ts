/*
export type TestCaseExecutionResult = {
  order: number;

  stdout: string;
  stderr: string;

  executionTime: number;
  memoryUsed: number;

  exitCode: number | null;

  timedOut: boolean;
  memoryExceeded: boolean;

  // order: number;
  output: unknown;
  error: string | null;
};

export type SandboxExecutionResult = {
  compilationError: string | null;
  testCaseResults: TestCaseExecutionResult[];
};
*/

export type TestCaseExecutionResult = {
  order: number;
  output: unknown;
  error: string | null;
};

export type SandboxExecutionResult = {
  compilationError: string | null;
  testCaseResults: TestCaseExecutionResult[];

  timedOut: boolean;
  memoryExceeded: boolean;
  outputLimitExceeded: boolean;

  exitCode: number | null;
  executionTime: number;
  memoryUsed: number;
};