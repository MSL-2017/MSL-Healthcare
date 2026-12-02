export const enquiryForms = {
  register: "Candidate registration",
  staff: "Staffing request",
  contact: "Contact enquiry",
  referral: "Candidate referral enquiry",
};

export type EnquiryKind = keyof typeof enquiryForms;

export const enquiryLimits = {
  Name: 100, Email: 254, Phone: 30, Organisation: 150,
  Specialism: 80, Location: 140, Message: 1800,
} as const;
