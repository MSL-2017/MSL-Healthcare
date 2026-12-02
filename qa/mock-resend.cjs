const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const original = globalThis.fetch;
const sent = new Map();

globalThis.fetch = async (input, options) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url !== "https://api.resend.com/emails") return original(input, options);

  const headers = new Headers(options.headers);
  assert.equal(headers.get("authorization"), "Bearer qa-delivery-key");
  const key = headers.get("idempotency-key");
  assert.match(key, /^msl-enquiry\/[a-f\d]{64}$/);
  const email = JSON.parse(options.body);
  assert.deepEqual(email.to, ["info@mslhealthcare.co.uk"]);
  assert.equal(email.from, "qa@example.com");
  assert.match(email.reply_to, /^qa[\w-]*@example\.com$/);
  assert.match(email.subject, /^MSL Healthcare website \| (Candidate registration|Staffing request|Contact enquiry|Candidate referral enquiry)$/);
  assert.match(email.text, /Full name:\nQA Example/);
  assert.ok(!email.html.includes("<script>"));
  assert.ok(!Object.hasOwn(email, "attachments"));
  if (email.text.includes("provider failure")) {
    return Response.json({ message: "Private provider failure details" }, { status: 500 });
  }

  if (sent.has(key)) {
    const previous = sent.get(key);
    assert.equal(previous.body, options.body);
    return Response.json({ id: previous.id });
  }
  const id = randomUUID();
  sent.set(key, { id, body: options.body });
  return Response.json({ id });
};
