import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/auth";
import { validatePublicUrl } from "@/lib/url-validation";

export const runtime = "nodejs";

const MAX_URLS = 20;

// Only the fields rendered by the dashboard, to keep database egress small.
const monitoredUrlListSelect = {
  id: true,
  name: true,
  url: true,
  isActive: true,
  lastCheckedAt: true,
  lastHttpStatus: true,
  lastResponseTimeMs: true,
  lastSuccess: true,
  createdAt: true,
} as const;

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const urls = await prisma.monitoredUrl.findMany({
    orderBy: { createdAt: "desc" },
    select: monitoredUrlListSelect,
  });

  return NextResponse.json({ urls });
}

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);

  if (typeof body !== "object" || body === null || !("url" in body)) {
    return NextResponse.json({ error: "URL is required" }, { status: 400 });
  }

  const rawUrl = body.url;
  const rawName = "name" in body ? body.name : null;

  try {
    const safeUrl = await validatePublicUrl(rawUrl);

    const count = await prisma.monitoredUrl.count();

    if (count >= MAX_URLS) {
      return NextResponse.json(
        { error: `You can monitor up to ${MAX_URLS} URLs` },
        { status: 400 },
      );
    }

    const name =
      typeof rawName === "string" ? rawName.trim().slice(0, 80) || null : null;

    const monitoredUrl = await prisma.monitoredUrl.create({
      data: {
        name,
        url: safeUrl,
        isActive: true,
        // It becomes eligible at the next cron execution.
        // It does not reset any other URL's schedule.
        nextPingAt: new Date(),
        nextScheduledPingAt: null,
        retryCount: 0,
        processingUntil: null,
      },
      select: monitoredUrlListSelect,
    });

    return NextResponse.json(
      { success: true, url: monitoredUrl },
      { status: 201 },
    );
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined;

    if (code === "P2002") {
      return NextResponse.json(
        { error: "This URL is already registered" },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to add URL",
      },
      { status: 400 },
    );
  }
}
