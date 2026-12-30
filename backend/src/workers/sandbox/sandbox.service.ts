import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import type { EvaluationRequest } from "./evaluation.types.js";
import type {
  SandboxExecutionResult,
  TestCaseExecutionResult,
} from "./sandbox.types.js";

import { getLanguageConfig } from "./language.config.js";
import { runInDocker, ContainerExecutionResult } from "./docker.service.js";

export async function executeCode(
  request: EvaluationRequest
): Promise<SandboxExecutionResult> {
  const config = getLanguageConfig(request.language.name);

  const workspacePath = await mkdtemp(
    join(tmpdir(), "evaluation-")
  );

  try {
    const harness = config.buildHarness(request);

    await writeFile(
      join(workspacePath, config.filename),
      harness,
      "utf8"
    );

    const result = await runInDocker({
      image: config.image,
      workspacePath,
      command: config.command,
      memoryLimit: request.limits.memoryLimit,
      timeLimit: request.limits.timeLimit,
    });

    return parseExecutionResult(result);
  } finally {
    await rm(workspacePath, {
      recursive: true,
      force: true,
    });
  }
}

function parseExecutionResult(
  result: ContainerExecutionResult
): SandboxExecutionResult {
  const baseResult = {
    testCaseResults: [],
    timedOut: result.timedOut,
    memoryExceeded: result.memoryExceeded,
    outputLimitExceeded: result.outputLimitExceeded,
    exitCode: result.exitCode,
    executionTime: result.executionTime,
    memoryUsed: result.memoryUsed,
  };
  
  const compilationMarker = "__COMPILATION_ERROR__";
  if (result.stdout.includes(compilationMarker)) {
    return {
      ...baseResult,
      compilationError: result.stderr || "Syntax validation failed.",
    };
  }


  if (result.timedOut || result.memoryExceeded || result.outputLimitExceeded) {
    return {
      ...baseResult,
      compilationError: null,
    };
  }

  const marker = "__EVALUATION_RESULT__";

  const resultLine = result.stdout
    .split("\n")
    .find((line) => line.startsWith(marker));

  if (!resultLine) {
    return {
      ...baseResult,
      compilationError: null,
    };
  }

  try {
    const parsed: unknown = JSON.parse(
      resultLine.slice(marker.length)
    );

    if (!Array.isArray(parsed)) {
      throw new Error("Invalid evaluation result format.");
    }

    return {
      ...baseResult,
      testCaseResults: parsed as TestCaseExecutionResult[],
      compilationError: null,
    };
  } catch {
    throw new Error("Failed to parse evaluation results.");
  }
}