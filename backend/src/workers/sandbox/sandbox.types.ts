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