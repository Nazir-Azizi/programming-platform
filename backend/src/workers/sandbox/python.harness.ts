import type { EvaluationRequest } from "./evaluation.types.js";

export function buildPythonHarness(
  request: EvaluationRequest
): string {
  const testCases = JSON.stringify(request.testCases);

  return `
import json
import asyncio

${request.sourceCode}

test_cases = json.loads(${JSON.stringify(testCases)})
results = []

async def run_tests():
    for test_case in test_cases:
        try:
            solution = Solution()
            output = solution.solve(*test_case["args"])

            if asyncio.iscoroutine(output):
                output = await output

            serialized_output = json.dumps(output)

            results.append({
                "order": test_case["order"],
                "output": json.loads(serialized_output),
                "error": None
            })

        except Exception as error:
            results.append({
                "order": test_case["order"],
                "output": None,
                "error": str(error)
            })

    print("__EVALUATION_RESULT__" + json.dumps(results))

asyncio.run(run_tests())
`;
}