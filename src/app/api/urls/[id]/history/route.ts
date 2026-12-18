import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const history = await prisma.pingLog.findMany({
    where: { monitoredUrlId: id },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      source: true,
      attemptNumber: true,
      success: true,
      httpStatus: true,
      responseTimeMs: true,
      errorMessage: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ history });
}
