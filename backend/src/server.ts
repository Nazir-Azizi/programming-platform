
import { createServer } from "node:http";
import app from "./app.js";
import { prisma } from "./lib/prisma.js";
// import { startEvaluationWorker, stopEvaluationWorker } from "./workers/evaluation.worker.js";
import {
  startEvaluationWorker,
  stopEvaluationWorker,
} from "./workers/evaluation.worker.runtime.js";

const workerPromise = startEvaluationWorker().catch((error) => {
  console.error("Evaluation worker failed:", error);
});

const PORT = Number(process.env.PORT) || 3000;

const server = createServer(app);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});


async function shutdown(signal: string) {
  console.log(`${signal} received. Shutting down...`);

  server.close();

  await stopEvaluationWorker();

  await workerPromise;

  await prisma.$disconnect();

  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
