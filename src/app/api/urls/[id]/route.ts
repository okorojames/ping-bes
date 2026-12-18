import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body: unknown = await request.json().catch(() => null);

  if (
    typeof body !== "object" ||
    body === null ||
    !("isActive" in body) ||
    typeof body.isActive !== "boolean"
  ) {
    return NextResponse.json(
      { error: "isActive must be a boolean" },
      { status: 400 },
    );
  }

  try {
    const updated = await prisma.monitoredUrl.updateMany({
      where: { id },
      data: body.isActive
        ? {
            isActive: true,
            nextPingAt: new Date(),
            nextScheduledPingAt: null,
            retryCount: 0,
            processingUntil: null,
          }
        : {
            isActive: false,
            nextPingAt: null,
            nextScheduledPingAt: null,
            retryCount: 0,
            processingUntil: null,
          },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: "URL not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "URL not found or update failed" },
      { status: 404 },
    );
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const deleted = await prisma.monitoredUrl.deleteMany({ where: { id } });

    if (deleted.count === 0) {
      return NextResponse.json({ error: "URL not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "URL not found" }, { status: 404 });
  }
}
