import { createHash, createHmac } from "node:crypto";
import { formatEnquiry, validateSubmission } from "./submission";

export const runtime = "nodejs";

const maxBody = 12_000;
const windowMs = 10 * 60_000;
const buckets = new Map<string, { count: number; until: number }>();
const unavailable = "Online submissions are currently unavailable. Please contact the recruitment desk.";
const retry = "We could not confirm that your enquiry was sent. Please try again.";

function reply(status: number, body: { error: string } | { ok: true; receipt: string }, headers = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function limited(scope: string, value: string, limit: number) {
  const now = Date.now();
  if (buckets.size >= 2_000) {
    for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
    if (buckets.size >= 2_000) return true;
  }
  const key = createHash("sha256").update(scope + ":" + value).digest("hex");
  const bucket = buckets.get(key);
  if (bucket && bucket.until > now) return ++bucket.count > limit;
  buckets.set(key, { count: 1, until: now + windowMs });
  return false;
}

async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let text = "";
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      length += result.value.byteLength;
      if (length > maxBody) throw new RangeError("Oversize body");
      text += decoder.decode(result.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  let originAllowed = false;
  try {
    const url = new URL(origin ?? "");
    originAllowed = url.host === request.headers.get("host") &&
      (!process.env.VERCEL || url.protocol === "https:");
  } catch {
    // A browser submitting JSON from the site supplies a valid Origin.
  }
  if (!originAllowed || (fetchSite && fetchSite !== "same-origin")) {
    return reply(403, { error: "Submit the enquiry from the MSL Healthcare website." });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, { error: "Submit enquiry text only." });
  }
  if (Number(request.headers.get("content-length")) > maxBody) {
    return reply(413, { error: "The enquiry is too long." });
  }

  const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited("ip", ip, 30)) {
    return reply(429, { error: "Too many enquiries. Please try again in a few minutes." }, { "Retry-After": "600" });
  }

  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return error instanceof RangeError
      ? reply(413, { error: "The enquiry is too long." })
      : reply(400, { error: "The enquiry could not be read." });
  }
  const submission = validateSubmission(body);
  if ("error" in submission) return reply(400, { error: submission.error! });

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const to = process.env.RESEND_TO_EMAIL?.trim();
  if (!apiKey || !from || to?.toLowerCase() !== "info@mslhealthcare.co.uk") {
    return reply(503, { error: unavailable });
  }
  if (limited("email", submission.email, 8)) {
    return reply(429, { error: "Too many enquiries. Please try again in a few minutes." }, { "Retry-After": "600" });
  }

  const payload = JSON.stringify({
    from, to: [to], reply_to: submission.email,
    ...formatEnquiry(submission.kind, submission.details),
  });
  // The same validated email gets the same opaque key across retries and instances.
  const key = createHmac("sha256", apiKey).update(payload).digest("hex");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `msl-enquiry/${key}`,
      },
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 409) {
      return reply(409, { error: "This enquiry is already being processed. Wait a moment and try again." });
    }
    if (!response.ok) return reply(502, { error: retry });
    const result = await response.json();
    if (typeof result.id !== "string" || !/^[0-9a-f-]{36}$/i.test(result.id)) {
      return reply(502, { error: retry });
    }
    return reply(200, { ok: true, receipt: result.id });
  } catch {
    return reply(502, { error: retry });
  }
}
