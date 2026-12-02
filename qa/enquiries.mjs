import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

const probe = createServer();
await new Promise(resolve => probe.listen(0, "127.0.0.1", resolve));
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["--require", "./qa/mock-resend.cjs", "./node_modules/next/dist/bin/next",
  "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  stdio: "inherit",
  env: { ...process.env, RESEND_API_KEY: "qa-delivery-key", RESEND_FROM_EMAIL: "qa@example.com",
    RESEND_TO_EMAIL: "info@mslhealthcare.co.uk" },
});

function post(body, headers = {}) {
  return fetch(base + "/api/enquiries", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const fields = { Name: "QA Example", Email: "qa@example.com", Phone: "020 0000 0000",
  Message: "Synthetic test <script> & sample", consent: "on", website: "" };

try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error("QA server stopped");
    try {
      const response = await fetch(base + "/", { signal: AbortSignal.timeout(1000) });
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, "QA server did not start");

  const receipts = new Set();
  for (const kind of ["contact", "register", "staff", "referral"]) {
    const extra = kind === "staff" ? { Organisation: "Example organisation", Location: "London", Specialism: "ITU" }
      : kind === "register" ? { Specialism: "A&E", Location: "London" } : {};
    const body = { kind, fields: { ...fields, ...extra, Email: `qa-${kind}@example.com` } };
    const response = await post(body);
    assert.equal(response.status, 200, await response.clone().text());
    const submission = await response.json();
    assert.equal(submission.ok, true);
    assert.match(submission.receipt, /^[\da-f-]{36}$/);
    receipts.add(submission.receipt);
    const repeated = await post(body);
    assert.equal(repeated.status, 200);
    assert.equal((await repeated.json()).receipt, submission.receipt);
    console.log(`${kind}: server validation, Resend request and duplicate receipt verified`);
  }
  assert.equal(receipts.size, 4);

  const contact = { kind: "contact", fields };
  assert.equal((await post(contact, { Origin: "https://example.org" })).status, 403);
  assert.equal((await post(contact, { "Content-Type": "text/plain" })).status, 415);
  for (const rejected of [
    { kind: "toString", fields },
    { kind: "staff", fields },
    { kind: "register", fields: { ...fields, Specialism: "invalid" } },
    { kind: "contact", fields: { ...fields, consent: "" } },
    { kind: "contact", fields: { ...fields, Email: "wrong" } },
    { kind: "contact", fields: { ...fields, website: "bot" } },
    { kind: "contact", fields: { ...fields, Attachment: "file" } },
    { kind: "contact", fields: { ...fields, Message: "https://example.com/medical-record.pdf" } },
  ]) assert.equal((await post(rejected)).status, 400);
  assert.equal((await post({ kind: "contact", fields: { ...fields, Message: "x".repeat(13_000) } })).status, 413);
  const failed = await post({ kind: "contact", fields: { ...fields, Message: "provider failure" } });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /private provider|qa-delivery-key/i);
  for (let sample = 0; sample < 7; sample++) assert.equal((await post(contact)).status, 200);
  const throttled = await post(contact);
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get("Retry-After"), "600");
  console.log("PASS: all forms, provider request and retry deduplication, validation, spam controls and safe errors. Resend transport was mocked.");
} finally {
  server.kill();
}
