import type { EvaluationRequest } from "./evaluation.types.js";
import { buildJavaScriptHarness } from "./javascript.harness.js";
import { buildPythonHarness } from "./python.harness.js";

type LanguageConfig = {
  image: string;
  filename: string;
  command: string[];
  buildHarness: (request: EvaluationRequest) => string;
};

const languageConfigs: Record<string, LanguageConfig> = {
  JavaScript: {
    image: "node:24-bookworm-slim",
    filename: "main.js",
    command: [
      "sh",
      "-c",
      "node --check /workspace/main.js || { echo '__COMPILATION_ERROR__'; exit 1; }; exec node /workspace/main.js",
    ],
    buildHarness: buildJavaScriptHarness,
  },

  Python: {
    image: "python:3.13-slim",
    filename: "main.py",
    command: [
      "sh",
      "-c",
      "python -c \"import ast; ast.parse(open('/workspace/main.py').read())\" || { echo '__COMPILATION_ERROR__'; exit 1; }; exec python /workspace/main.py",
    ],
    buildHarness: buildPythonHarness,
  },
};

export function getLanguageConfig(name: string): LanguageConfig {
  const config = languageConfigs[name];

  if (!config) {
    throw new Error(`Unsupported programming language: ${name}`);
  }

  return config;
}