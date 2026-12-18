import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";
import { pingUrl } from "@/lib/ping";
import { PingSource } from "@/generated/prisma/client";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(_request: Request, { params }: RouteContext) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const monitoredUrl = await prisma.monitoredUrl.findUnique({
    where: { id },
    select: { url: true },
  });

  if (!monitoredUrl) {
    return NextResponse.json({ error: "URL not found" }, { status: 404 });
  }

  const result = await pingUrl(monitoredUrl.url);
  const checkedAt = new Date();

  await prisma.$transaction([
    prisma.monitoredUrl.updateMany({
      where: { id },
      data: {
        lastCheckedAt: checkedAt,
        lastSuccess: result.success,
        lastHttpStatus: result.statusCode,
        lastResponseTimeMs: result.responseTimeMs,
      },
    }),
    prisma.pingLog.createMany({
      data: [
        {
          monitoredUrlId: id,
          source: PingSource.MANUAL,
          attemptNumber: 1,
          success: result.success,
          httpStatus: result.statusCode,
          responseTimeMs: result.responseTimeMs,
          errorMessage: result.errorMessage,
        },
      ],
    }),
  ]);

  return NextResponse.json({ success: true, result });
}
