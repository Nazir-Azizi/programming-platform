import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

import { buildJavaScriptHarness } from "./javascript.harness.js";
import { buildPythonHarness } from "./python.harness.js";
import type { EvaluationRequest } from "./evaluation.types.js";

const testCases = [
  {
    args: [[2, 7, 11, 15], 9],
    expectedOutput: [0, 1],
    order: 1,
  },
];

describe("Evaluation harnesses", () => {
  it("detects JavaScript runtime errors", () => {
  const request: EvaluationRequest = {
    submissionId: "test",
    sourceCode: `
class Solution {
  solve() {
    throw new Error("Runtime failure");
  }
}`,
    language: { name: "JavaScript", version: "24" },
    limits: { timeLimit: 2000, memoryLimit: 128 },
    testCases,
  };

  const result = spawnSync(
    "node",
    ["-e", buildJavaScriptHarness(request)],
    { encoding: "utf8" }
  );

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Runtime failure/);
});

it("detects Python runtime errors", () => {
  const request: EvaluationRequest = {
    submissionId: "test",
    sourceCode: `class Solution:
    def solve(self, nums, target):
        raise RuntimeError("Runtime failure")
`,
    language: { name: "Python", version: "3.13" },
    limits: { timeLimit: 2000, memoryLimit: 128 },
    testCases,
  };

  const result = spawnSync(
    "python",
    ["-c", buildPythonHarness(request)],
    { encoding: "utf8" }
  );

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Runtime failure/);

  // console.log("Exit code:", result.status);
  // console.log("stdout:", result.stdout);
  // console.log("stderr:", result.stderr);
});

  it("executes JavaScript solution correctly", () => {
    const request: EvaluationRequest = {
      submissionId: "test",
      sourceCode: `
class Solution {
  solve(nums, target) {
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        if (nums[i] + nums[j] === target) {
          return [i, j];
        }
      }
    }
  }
}`,
      language: { name: "JavaScript", version: "24" },
      limits: { timeLimit: 2000, memoryLimit: 128 },
      testCases,
    };

    const harness = buildJavaScriptHarness(request);

    const result = spawnSync("node", ["-e", harness], {
      encoding: "utf8",
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /"output":\[0,1\]/);
    assert.match(result.stdout, /"error":null/);
  });

  it("executes Python solution correctly", () => {
    const request: EvaluationRequest = {
      submissionId: "test",
      sourceCode: `
class Solution:
    def solve(self, nums, target):
        for i in range(len(nums)):
            for j in range(i + 1, len(nums)):
                if nums[i] + nums[j] == target:
                    return [i, j]
`,
      language: { name: "Python", version: "3.13" },
      limits: { timeLimit: 2000, memoryLimit: 128 },
      testCases,
    };

    const harness = buildPythonHarness(request);

    const result = spawnSync("python", ["-c", harness], {
      encoding: "utf8",
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /"output":\s*\[0,\s*1\]/);
    assert.match(result.stdout, /"error":\s*null/);
  });
});