
import { prisma } from "../lib/prisma.js";
import { processEvaluationJob } from "./evaluation.processor.js";

export type EvaluationJob = {
  id: string;
  submissionId: string;
};

export async function claimNextJob(): Promise<EvaluationJob | null> {
  const jobs = await prisma.$queryRaw<EvaluationJob[]>`
    UPDATE "EvaluationJob"
    SET
      status = 'PROCESSING',
      "startedAt" = NOW()
    WHERE id = (
      SELECT id
      FROM "EvaluationJob"
      WHERE status = 'PENDING'
      ORDER BY "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, "submissionId";
  `;

  return jobs[0] ?? null;
}

export async function recoverStaleJobs(): Promise<void> {
  const staleThreshold = new Date(Date.now() - 5 * 60 * 1000);

  await prisma.evaluationJob.updateMany({
    where: {
      status: "PROCESSING",
      startedAt: {
        lt: staleThreshold,
      },
    },
    data: {
      status: "PENDING",
      startedAt: null,
    },
  });
}

export async function markJobFailed(jobId: string): Promise<void> {
  await prisma.evaluationJob.update({
    where: { id: jobId },
    data: {
      status: "FAILED",
      completedAt: new Date(),
    },
  });
}

export { processEvaluationJob };
