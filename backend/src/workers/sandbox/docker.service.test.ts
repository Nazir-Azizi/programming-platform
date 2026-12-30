import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { runInDocker } from "./docker.service.js";

describe("Docker execution service", () => {
  it("executes JavaScript inside a container", async () => {
    const workspace = await mkdtemp(
      join(tmpdir(), "docker-js-test-")
    );

    try {
      await writeFile(
        join(workspace, "main.js"),
        'console.log("JavaScript works");'
      );

      const result = await runInDocker({
        image: "node:24-bookworm-slim",
        workspacePath: workspace,
        command: ["node", "/workspace/main.js"],
        memoryLimit: 128,
        timeLimit: 10000,
      });

      assert.equal(result.exitCode, 0, result.stderr);
      assert.match(result.stdout, /JavaScript works/);
      assert.equal(result.timedOut, false);
      assert.equal(result.memoryExceeded, false);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("executes Python inside a container", async () => {
    const workspace = await mkdtemp(
      join(tmpdir(), "docker-python-test-")
    );

    try {
      await writeFile(
        join(workspace, "main.py"),
        'print("Python works")'
      );

      const result = await runInDocker({
        image: "python:3.13-slim",
        workspacePath: workspace,
        command: ["python", "/workspace/main.py"],
        memoryLimit: 128,
        timeLimit: 10000,
      });

      assert.equal(result.exitCode, 0, result.stderr);
      assert.match(result.stdout, /Python works/);
      assert.equal(result.timedOut, false);
      assert.equal(result.memoryExceeded, false);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
  it("terminates JavaScript execution after the time limit", async () => {
    const workspace = await mkdtemp(
      join(tmpdir(), "docker-timeout-test-")
    );

    try {
      await writeFile(
        join(workspace, "main.js"),
        "while (true) {}"
      );

      const result = await runInDocker({
        image: "node:24-bookworm-slim",
        workspacePath: workspace,
        command: ["node", "/workspace/main.js"],
        memoryLimit: 128,
        timeLimit: 2000,
      });

      assert.equal(result.timedOut, true);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
  it("terminates execution when memory limit is exceeded", async () => {
    const workspace = await mkdtemp(
      join(tmpdir(), "docker-memory-test-")
    );

    try {
      await writeFile(
        join(workspace, "main.js"),
        `
        const memory = Buffer.alloc(256 * 1024 * 1024, 1);
        console.log(memory.length);
      `
      );

      const result = await runInDocker({
        image: "node:24-bookworm-slim",
        workspacePath: workspace,
        command: ["node", "/workspace/main.js"],
        memoryLimit: 64,
        timeLimit: 30000,
      });

      assert.equal(result.memoryExceeded, true);
      assert.equal(result.timedOut, false);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
  it("detects when stdout exceeds the output limit", async () => {
    const workspace = await mkdtemp(
      join(tmpdir(), "docker-output-test-")
    );

    try {
      await writeFile(
        join(workspace, "main.js"),
        `
        process.stdout.write("A".repeat(2 * 1024 * 1024));
        `
      );

      const result = await runInDocker({
        image: "node:24-bookworm-slim",
        workspacePath: workspace,
        command: ["node", "/workspace/main.js"],
        memoryLimit: 128,
        timeLimit: 10000,
      });

      assert.equal(result.outputLimitExceeded, true);
      assert.equal(result.timedOut, false);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});