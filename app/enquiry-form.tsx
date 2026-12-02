"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { enquiryLimits as limits, type EnquiryKind } from "./enquiry-fields";
import { specialties } from "./specialties";

const subscribe = () => () => {};
const headings = {
  register: "Your registration", staff: "Your staffing enquiry",
  referral: "Your referral enquiry", contact: "Your message",
};
const submitLabels: Record<EnquiryKind, string> = {
  contact: "Send Enquiry",
  register: "Submit Registration",
  staff: "Submit Request",
  referral: "Submit Referral",
};
const retry = "We could not confirm that your enquiry was sent. Please try again.";
type Feedback = { kind: "success" } | { kind: "error"; message: string };

export default function EnquiryForm({ kind, initialSpecialty = "" }: { kind: EnquiryKind; initialSpecialty?: string }) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [specialty, setSpecialty] = useState(initialSpecialty);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || feedback?.kind === "success") return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const message = form.elements.namedItem("Message") as HTMLTextAreaElement;
    if (!message.value.trim()) {
      message.setCustomValidity("Enter a brief message.");
      message.reportValidity();
      return;
    }

    busy.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, fields: Object.fromEntries(fields) }),
      });
      const data = await response.json();
      if (!response.ok || data.ok !== true || typeof data.receipt !== "string" || !data.receipt) {
        setFeedback({ kind: "error", message: typeof data.error === "string" ? data.error : retry });
        return;
      }
      form.reset();
      setSpecialty(initialSpecialty);
      setFeedback({ kind: "success" });
    } catch {
      setFeedback({ kind: "error", message: retry });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form className="enquiry" method="post" action="/api/enquiries" aria-busy={pending} onSubmit={submit} onChange={() => setFeedback(null)}>
      <fieldset disabled={!ready || pending}>
        <h2>{headings[kind]}</h2>
        <p>Send your enquiry to the recruitment team. Fields marked * are required.</p>
        <label>Full name *<input autoComplete="name" name="Name" required maxLength={limits.Name} pattern=".*\S.*"/></label>
        <div className="formRow">
          <label>Email address *<input name="Email" type="email" autoComplete="email" required maxLength={limits.Email}/></label>
          <label>Phone number<input name="Phone" type="tel" autoComplete="tel" maxLength={limits.Phone}/></label>
        </div>
        {kind === "staff" && <label>Organisation *<input name="Organisation" autoComplete="organization" required maxLength={limits.Organisation} pattern=".*\S.*"/></label>}
        {(kind === "register" || kind === "staff") && <div className="formRow">
          <label>Specialism<select name="Specialism" value={specialty} onChange={event => setSpecialty(event.target.value)}>
            <option value="">Select if known</option>{specialties.map(item => <option key={item}>{item}</option>)}
          </select></label>
          <label>{kind === "staff" ? "Facility location" : "Preferred location"}<input name="Location" maxLength={limits.Location}/></label>
        </div>}
        <label>{kind === "staff" ? "Which shifts or roles do you need?" : kind === "register" ? "Your experience and availability" : "How can we help?"} *
          <textarea name="Message" onInput={event => event.currentTarget.setCustomValidity("")} required rows={4} maxLength={limits.Message} aria-describedby="enquiry-document-note"/>
        </label>
        {kind === "referral" && <p className="note">Use your own contact details. Ask the team how to make an introduction before sharing details about someone else.</p>}
        <p className="note" id="enquiry-document-note">Do not include medical, identity or compliance records, document links or sensitive identifiers.</p>
        <div hidden><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
        <label className="check"><input type="checkbox" required name="consent"/> <span>I agree to submit these details to MSL Healthcare so the recruitment team can respond. <Link href="/privacy-policy" className="under">Privacy information</Link></span></label>
        <noscript><p>Enable JavaScript to submit this form, or call 0333 733 2020 to speak with the recruitment team.</p></noscript>
        <button type="submit" className="btn" disabled={pending || feedback?.kind === "success"}>{pending ? "Sending…" : submitLabels[kind]}</button>
      </fieldset>
      {feedback?.kind === "success" && <div className="enquiryFeedback" role="status"><h3>Enquiry submitted</h3><p>Thank you. The recruitment team can respond using the details you provided.</p></div>}
      {feedback?.kind === "error" && <div className="enquiryFeedback" role="alert"><p>{feedback.message}</p><p>You can also call the recruitment team on <a className="under" href="tel:03337332020">0333 733 2020</a>.</p></div>}
    </form>
  );
}
