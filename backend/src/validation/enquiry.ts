export const enquiryCategories = [
  "general",
  "services",
  "partnership",
  "support",
  "media",
] as const;

export type EnquiryCategory = (typeof enquiryCategories)[number];

export interface EnquiryInput {
  fullName: string;
  email: string;
  phone?: string;
  category: EnquiryCategory;
  subject: string;
  message: string;
  consentToContact: true;
}

export type EnquiryValidation =
  | { valid: true; data: EnquiryInput }
  | { valid: false; errors: Record<string, string> };

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEnquiry(input: unknown): EnquiryValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, errors: { body: "A valid JSON object is required." } };
  }

  const value = input as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const fullName = typeof value.fullName === "string" ? value.fullName.trim() : "";
  const email = typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  const phone = typeof value.phone === "string" ? value.phone.trim() : undefined;
  const category = value.category;
  const subject = typeof value.subject === "string" ? value.subject.trim() : "";
  const message = typeof value.message === "string" ? value.message.trim() : "";

  if (fullName.length < 2 || fullName.length > 160) errors.fullName = "Enter a name between 2 and 160 characters.";
  if (email.length > 254 || !emailPattern.test(email)) errors.email = "Enter a valid email address.";
  if (phone && phone.length > 32) errors.phone = "Phone number must be 32 characters or fewer.";
  if (!enquiryCategories.includes(category as EnquiryCategory)) errors.category = "Select a valid enquiry category.";
  if (subject.length < 3 || subject.length > 180) errors.subject = "Subject must be between 3 and 180 characters.";
  if (message.length < 10 || message.length > 10000) errors.message = "Message must be between 10 and 10,000 characters.";
  if (value.consentToContact !== true) errors.consentToContact = "Consent to be contacted is required.";

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  return {
    valid: true,
    data: {
      fullName,
      email,
      ...(phone ? { phone } : {}),
      category: category as EnquiryCategory,
      subject,
      message,
      consentToContact: true,
    },
  };
}
