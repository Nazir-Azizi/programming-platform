export type EvaluationRequest = {
  submissionId: string;

  sourceCode: string;

  language: {
    name: string;
    version: string;
  };

  limits: {
    timeLimit: number;
    memoryLimit: number;
  };

  testCases: {
    args: unknown[];
    expectedOutput: unknown;
    order: number;
  }[];
};