
import Docker from "dockerode";
import { PassThrough } from "node:stream";
import { performance } from "node:perf_hooks";

const docker = new Docker();

const MAX_OUTPUT_SIZE = 1024 * 1024; // 1 MB per stream
const STATS_INTERVAL = 250;
const STREAM_DRAIN_TIMEOUT = 1000;

type ContainerExecutionOptions = {
  image: string;
  workspacePath: string;
  command: string[];
  memoryLimit: number;
  timeLimit: number;
};

export type ContainerExecutionResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  memoryExceeded: boolean;
  outputLimitExceeded: boolean;
  executionTime: number;
  memoryUsed: number;
};

type ExecutionOutcome =
  | { type: "exit"; statusCode: number }
  | { type: "timeout" }
  | { type: "output-limit" };

export async function checkDockerConnection(): Promise<boolean> {
  try {
    await docker.ping();
    return true;
  } catch (error) {
    console.error("Docker connection failed:", error);
    return false;
  }
}

export async function runInDocker(
  options: ContainerExecutionOptions
): Promise<ContainerExecutionResult> {
  const startedAt = performance.now();

  let container: Docker.Container | undefined;

  let timedOut = false;
  let outputLimitExceeded = false;
  let memoryUsed = 0;
  let finished = false;

  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];

  let stdoutLength = 0;
  let stderrLength = 0;

  let resolveOutputLimit!: () => void;

  const outputLimitPromise = new Promise<void>((resolve) => {
    resolveOutputLimit = resolve;
  });

  function collectOutput(
    stream: PassThrough,
    target: Buffer[],
    getLength: () => number,
    setLength: (length: number) => void
  ) {
    stream.on("data", (chunk: Buffer) => {
      const remaining = MAX_OUTPUT_SIZE - getLength();

      if (remaining <= 0) {
        outputLimitExceeded = true;
        resolveOutputLimit();
        return;
      }

      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk);

      const accepted = buffer.subarray(0, remaining);

      target.push(accepted);
      setLength(getLength() + accepted.length);

      if (buffer.length > remaining) {
        outputLimitExceeded = true;
        resolveOutputLimit();
      }
    });
  }

  const stdoutStream = new PassThrough();
  const stderrStream = new PassThrough();

  collectOutput(
    stdoutStream,
    stdoutChunks,
    () => stdoutLength,
    (length) => {
      stdoutLength = length;
    }
  );

  collectOutput(
    stderrStream,
    stderrChunks,
    () => stderrLength,
    (length) => {
      stderrLength = length;
    }
  );

  let timeout: ReturnType<typeof setTimeout> | undefined;
  let outputStream: NodeJS.ReadableStream | undefined;

  let monitorPromise: Promise<void> | undefined;

  try {
    container = await docker.createContainer({
      Image: options.image,
      Cmd: options.command,
      WorkingDir: "/workspace",
      User: "1000:1000",

      HostConfig: {
        Binds: [`${options.workspacePath}:/workspace:ro`],
        NetworkMode: "none",
        ReadonlyRootfs: true,

        Memory: options.memoryLimit * 1024 * 1024,
        MemorySwap: options.memoryLimit * 1024 * 1024,

        NanoCpus: 1_000_000_000,
        PidsLimit: 64,

        CapDrop: ["ALL"],
        SecurityOpt: ["no-new-privileges:true"],

        Tmpfs: {
          "/tmp": "rw,noexec,nosuid,size=64m",
        },
      },
    });

    outputStream = await container.attach({
      stream: true,
      stdout: true,
      stderr: true,
    });

    docker.modem.demuxStream(
      outputStream,
      stdoutStream,
      stderrStream
    );

    await container.start();

    const streamEnded = new Promise<void>((resolve) => {
      outputStream!.once("end", resolve);
      outputStream!.once("close", resolve);
      outputStream!.once("error", resolve);
    });

    const waitPromise = container.wait();

    monitorPromise = (async () => {
      while (!finished) {
        try {
          const stats = await container!.stats({
            stream: false,
          });

          const usage = stats.memory_stats?.usage ?? 0;

          memoryUsed = Math.max(
            memoryUsed,
            usage / (1024 * 1024)
          );
        } catch {
          // Container may already have stopped.
        }

        if (!finished) {
          await new Promise((resolve) =>
            setTimeout(resolve, STATS_INTERVAL)
          );
        }
      }
    })();

    const timeoutPromise = new Promise<ExecutionOutcome>((resolve) => {
      timeout = setTimeout(() => {
        resolve({ type: "timeout" });
      }, options.timeLimit);
    });

    const outputPromise = outputLimitPromise.then(
      (): ExecutionOutcome => ({ type: "output-limit" })
    );

    const outcomePromise = waitPromise.then(
      (result): ExecutionOutcome => ({
        type: "exit",
        statusCode: result.StatusCode,
      })
    );

    const outcome = await Promise.race([
      outcomePromise,
      timeoutPromise,
      outputPromise,
    ]);

    if (outcome.type === "timeout") {
      timedOut = true;
      await container.kill().catch(() => {});
    }

    if (outcome.type === "output-limit") {
      outputLimitExceeded = true;
      await container.kill().catch(() => {});
    }

    let exitCode: number | null = null;

    if (outcome.type === "exit") {
      exitCode = outcome.statusCode;
    } else {
      await waitPromise.catch(() => {});
    }

    // Allow Docker's attach stream to deliver remaining output.
    await Promise.race([
      streamEnded,
      new Promise((resolve) =>
        setTimeout(resolve, STREAM_DRAIN_TIMEOUT)
      ),
    ]);

    finished = true;

    await monitorPromise;

    const inspection = await container.inspect();

    return {
      stdout: Buffer.concat(stdoutChunks).toString("utf8"),
      stderr: Buffer.concat(stderrChunks).toString("utf8"),
      exitCode,
      timedOut,
      memoryExceeded: inspection.State.OOMKilled,
      outputLimitExceeded,
      executionTime: performance.now() - startedAt,
      memoryUsed,
    };
  } finally {
    finished = true;

    if (timeout) {
      clearTimeout(timeout);
    }

    outputStream?.destroy();
    stdoutStream.destroy();
    stderrStream.destroy();

    if (container) {
      await container.remove({ force: true }).catch(() => {});
    }

    if (monitorPromise) {
      await monitorPromise.catch(() => {});
    }
  }
}
