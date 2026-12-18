import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

import {
  createSessionToken,
  SESSION_COOKIE,
  SESSION_DURATION,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const expectedPassword = process.env.ADMIN_PASSWORD;

  if (!expectedPassword) {
    return NextResponse.json(
      { error: "ADMIN_PASSWORD is not configured" },
      { status: 500 },
    );
  }

  const body: unknown = await request.json().catch(() => null);

  if (
    typeof body !== "object" ||
    body === null ||
    !("password" in body) ||
    typeof body.password !== "string"
  ) {
    return NextResponse.json(
      { error: "A password is required" },
      { status: 400 },
    );
  }

  const received = Buffer.from(body.password);
  const expected = Buffer.from(expectedPassword);

  const valid =
    received.length === expected.length && timingSafeEqual(received, expected);

  if (!valid) {
    return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  }

  const token = await createSessionToken();
  const response = NextResponse.json({ success: true });

  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DURATION,
  });

  return response;
}
