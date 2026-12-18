import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { isCronAuthorized } from "@/lib/auth";
import { pingUrl } from "@/lib/ping";
import { PingSource } from "@/generated/prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const NORMAL_INTERVAL_MS = 6 * 60 * 1000;
const RETRY_INTERVAL_MS = 50 * 1000;
const PROCESSING_LEASE_MS = 40 * 1000;
const MAX_URLS_PER_RUN = 20;
const PING_LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized cron request" },
      { status: 401 },
    );
  }

  try {
    const now = new Date();

    // This is a real database query on every authorized cron execution,
    // even when it returns no due URLs.
    const dueUrls = await prisma.monitoredUrl.findMany({
      where: {
        isActive: true,
        AND: [
          {
            OR: [{ nextPingAt: null }, { nextPingAt: { lte: now } }],
          },
          {
            OR: [{ processingUntil: null }, { processingUntil: { lte: now } }],
          },
        ],
      },
      orderBy: [{ nextPingAt: "asc" }, { createdAt: "asc" }],
      take: MAX_URLS_PER_RUN,
      select: {
        id: true,
        url: true,
        retryCount: true,
        nextScheduledPingAt: true,
      },
    });

    const outcomes = await Promise.all(
      dueUrls.map(async (item) => {
        // Claim the row atomically. If another overlapping cron execution
        // already claimed it, updateMany returns count 0 and we skip it.
        const claim = await prisma.monitoredUrl.updateMany({
          where: {
            id: item.id,
            isActive: true,
            AND: [
              {
                OR: [{ nextPingAt: null }, { nextPingAt: { lte: now } }],
              },
              {
                OR: [
                  { processingUntil: null },
                  { processingUntil: { lte: now } },
                ],
              },
            ],
          },
          data: {
            processingUntil: new Date(Date.now() + PROCESSING_LEASE_MS),
          },
        });

        if (claim.count === 0) {
          return { processed: false, success: null };
        }

        const attemptNumber = item.retryCount + 1;
        const result = await pingUrl(item.url);
        const checkedAt = new Date();

        // Preserve the original six-minute deadline while retrying.
        const nextNormalCheck =
          item.nextScheduledPingAt ??
          new Date(checkedAt.getTime() + NORMAL_INTERVAL_MS);

        let nextPingAt: Date;
        let nextScheduledPingAt: Date | null;
        let retryCount: number;

        if (result.success) {
          // A successful initial attempt or retry ends the retry sequence.
          nextPingAt = nextNormalCheck;
          nextScheduledPingAt = null;
          retryCount = 0;
        } else if (item.retryCount < 2) {
          // Retry one or retry two becomes eligible after 50 seconds.
          retryCount = item.retryCount + 1;
          nextPingAt = new Date(checkedAt.getTime() + RETRY_INTERVAL_MS);
          nextScheduledPingAt = nextNormalCheck;
        } else {
          // Initial attempt + two retries have all failed.
          nextPingAt = nextNormalCheck;
          nextScheduledPingAt = null;
          retryCount = 0;
        }

        // Save the latest state and one history row atomically.
        // updateMany/createMany return only row counts, avoiding sending
        // the updated rows back over the database connection.
        await prisma.$transaction([
          prisma.monitoredUrl.updateMany({
            where: { id: item.id },
            data: {
              lastCheckedAt: checkedAt,
              lastSuccess: result.success,
              lastHttpStatus: result.statusCode,
              lastResponseTimeMs: result.responseTimeMs,
              nextPingAt,
              nextScheduledPingAt,
              retryCount,
              processingUntil: null,
            },
          }),
          prisma.pingLog.createMany({
            data: [
              {
                monitoredUrlId: item.id,
                source: PingSource.SCHEDULED,
                attemptNumber,
                success: result.success,
                httpStatus: result.statusCode,
                responseTimeMs: result.responseTimeMs,
                errorMessage: result.errorMessage,
              },
            ],
          }),
        ]);

        return {
          processed: true,
          success: result.success,
        };
      }),
    );

    const processed = outcomes.filter((item) => item.processed);
    const successful = processed.filter((item) => item.success === true).length;

    // Prune old history once per day (first UTC minute of the day) to keep
    // the PingLog table from growing without bound.
    if (now.getUTCHours() === 0 && now.getUTCMinutes() === 0) {
      try {
        await prisma.pingLog.deleteMany({
          where: {
            createdAt: { lt: new Date(now.getTime() - PING_LOG_RETENTION_MS) },
          },
        });
      } catch (error) {
        console.error("Ping log cleanup error:", error);
      }
    }

    return NextResponse.json({
      success: true,
      summary: {
        due: dueUrls.length,
        processed: processed.length,
        skipped: dueUrls.length - processed.length,
        successful,
        failed: processed.length - successful,
      },
    });
  } catch (error) {
    console.error("Cron monitoring error:", error);

    return NextResponse.json(
      { error: "Monitoring execution failed" },
      { status: 500 },
    );
  }
}
