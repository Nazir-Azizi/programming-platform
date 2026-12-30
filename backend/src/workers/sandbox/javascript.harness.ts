import type { EvaluationRequest } from "./evaluation.types.js";

export function buildJavaScriptHarness(
  request: EvaluationRequest
): string {
  const testCases = JSON.stringify(request.testCases);

  return `
${request.sourceCode}

async function runTests() {
  const testCases = ${testCases};
  const results = [];

  for (const testCase of testCases) {
    try {
      const solution = new Solution();

      const output = await solution.solve(...testCase.args);
      const serializedOutput = JSON.stringify(output);

      if (serializedOutput === undefined) {
        throw new Error("Return value is not JSON serializable");
      }

      results.push({
        order: testCase.order,
        output: JSON.parse(serializedOutput),
        error: null
      });
    } catch (error) {
      results.push({
        order: testCase.order,
        output: null,
        error: String(error)
      });
    }
  }

  console.log("__EVALUATION_RESULT__" + JSON.stringify(results));
}

runTests();
`;
}