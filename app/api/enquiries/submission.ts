import { enquiryForms, enquiryLimits, type EnquiryKind } from "../../enquiry-fields";
import { specialties } from "../../specialties";

type Field = keyof typeof enquiryLimits;
export const emailAddress = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const labels: Record<Field, string> = {
  Name: "Full name", Email: "Email address", Phone: "Phone number",
  Organisation: "Organisation", Specialism: "Specialism",
  Location: "Location", Message: "Message",
};
const contactFields = ["Name", "Email", "Phone"] as const;
const formFields: Record<EnquiryKind, readonly Field[]> = {
  contact: [...contactFields, "Message"],
  referral: [...contactFields, "Message"],
  register: [...contactFields, "Specialism", "Location", "Message"],
  staff: [...contactFields, "Organisation", "Specialism", "Location", "Message"],
};

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateSubmission(body: unknown) {
  if (!isObject(body) || typeof body.kind !== "string" ||
    !Object.hasOwn(enquiryForms, body.kind) || !isObject(body.fields)) {
    return { error: "Select a valid enquiry form." };
  }

  const kind = body.kind as EnquiryKind;
  const accepted = formFields[kind];
  const fields = body.fields;
  if (Object.keys(fields).some(key => key !== "consent" && key !== "website" && !accepted.includes(key as Field))) {
    return { error: "This form accepts enquiry details only. Do not attach documents." };
  }
  if (fields.website != null && fields.website !== "") {
    return { error: "The enquiry could not be submitted." };
  }
  if (fields.consent !== "on") {
    return { error: "Confirm that you agree to send your details." };
  }

  const values: Partial<Record<Field, string>> = {};
  for (const field of accepted) {
    const raw = fields[field] ?? "";
    if (typeof raw !== "string" || raw.length > enquiryLimits[field] ||
      (field !== "Message" && /[\r\n]/.test(raw))) {
      return { error: `Check the ${labels[field].toLowerCase()} field.` };
    }
    const value = raw.trim();
    if (!value && (field === "Name" || field === "Email" || field === "Message" || field === "Organisation")) {
      return { error: `Enter ${field === "Message" ? "a brief message" : `your ${labels[field].toLowerCase()}`}.` };
    }
    if (value) values[field] = value;
  }

  const email = values.Email?.toLowerCase();
  if (!email || !emailAddress.test(email)) return { error: "Enter a valid email address." };
  if (values.Phone && (!/^[+\d ()\-.]+$/.test(values.Phone) || values.Phone.replace(/\D/g, "").length < 5)) {
    return { error: "Enter a valid phone number, or leave it blank." };
  }
  if (values.Specialism && !specialties.includes(values.Specialism)) {
    return { error: "Select a listed specialism, or leave it blank." };
  }

  if (values.Message && /\bdata:[^\s,]*;base64,|\b(?:passport|NHS|national insurance)\s+number\s*[:#]\s*\S|https?:\/\/[^\s]+\.(?:pdf|docx?|zip)(?:[?#\s]|$)/i.test(values.Message)) {
    return { error: "Remove document links and sensitive identifiers before sending." };
  }

  return {
    kind,
    email,
    details: accepted.filter(field => values[field]).map(field => [labels[field], values[field]!] as const),
  };
}

const htmlEntities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => htmlEntities[char]);

export function formatEnquiry(kind: EnquiryKind, details: readonly (readonly [string, string])[]) {
  const name = enquiryForms[kind];
  const heading = `MSL Healthcare website | ${name}`;
  return {
    subject: heading,
    text: [heading, ...details.map(([label, value]) => `${label}:\n${value}`)].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;color:#12344a;max-width:640px">
      <p style="color:#315c74">MSL Healthcare website</p><h1>${name}</h1>
      <table style="border-collapse:collapse;width:100%">${details.map(([label, value]) =>
        `<tr><th scope="row" style="text-align:left;vertical-align:top;padding:10px;border-top:1px solid #d4e4ec">${label}</th><td style="padding:10px;border-top:1px solid #d4e4ec">${escapeHtml(value).replace(/\r?\n/g, "<br>")}</td></tr>`
      ).join("")}</table></div>`,
  };
}
