import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

function isPublicIp(address: string): boolean {
  try {
    const parsed = ipaddr.process(address);

    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

export async function validatePublicUrl(input: unknown): Promise<string> {
  if (typeof input !== "string" || !input.trim()) {
    throw new Error("A URL is required");
  }

  if (input.length > 2048) {
    throw new Error("URL cannot exceed 2048 characters");
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(input.trim());
  } catch {
    throw new Error("Invalid URL format");
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are supported");
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("URLs containing credentials are not allowed");
  }

  const allowedPort = parsedUrl.protocol === "https:" ? "443" : "80";

  if (parsedUrl.port && parsedUrl.port !== allowedPort) {
    throw new Error(
      "Only the standard port for the selected protocol is allowed",
    );
  }

  const hostname = parsedUrl.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");

  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa")
  ) {
    throw new Error("Local and private hostnames are not allowed");
  }

  if (ipaddr.isValid(hostname)) {
    if (!isPublicIp(hostname)) {
      throw new Error("Private or non-public IP addresses are not allowed");
    }
  } else {
    let records: Array<{ address: string; family: number }>;

    try {
      records = await lookup(hostname, {
        all: true,
        verbatim: true,
      });
    } catch {
      throw new Error("Unable to resolve the URL hostname");
    }

    if (
      records.length === 0 ||
      records.some((record) => !isPublicIp(record.address))
    ) {
      throw new Error("The hostname resolves to a private or non-public IP");
    }
  }

  // Do not allow a redirect to bypass this validation.
  // The ping implementation uses redirect: "manual".
  parsedUrl.hash = "";

  return parsedUrl.toString();
}
