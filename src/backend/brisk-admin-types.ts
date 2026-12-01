export const staffRoles = ["support", "finance", "platform"] as const;
export type StaffRole = typeof staffRoles[number];

export const onboardingStatuses = ["not_started", "in_progress", "complete"] as const;
export type OnboardingStatus = typeof onboardingStatuses[number];
export type BillingMode = "test" | "live";

export type StudioSummary = {
  id: string;
  name: string;
  signup_at: string;
  owner: string | null;
  owner_email: string | null;
  onboarding_status: OnboardingStatus | null;
  lead: string | null;
  plan: string | null;
  billing_status: string;
  payment_status: string | null;
  last_contact: string | null;
};

export type StudioContact = { id: string; name: string; email: string; job_title: string | null; phone: string | null };
export type StudioActivity = {
  id: string;
  kind: "account" | "contact" | "note" | "outreach" | "email" | "billing";
  summary: string;
  details: string | null;
  occurred_at: string;
};

export type AdminDirectory = {
  roles: StaffRole[];
  studios: (StudioSummary & { search_contacts: string[] })[];
};

export type StudioAccount = {
  roles: StaffRole[];
  studio: StudioSummary;
  revision: number;
  account_lead: string | null;
  primary_contact: string | null;
  billing_contact: string | null;
  next_follow_up: string | null;
  contacts: StudioContact[];
  leads: { id: string; name: string; email: string }[];
  activity: StudioActivity[];
  sender: string | null;
  sendable_contacts: string[];
};

export type StripeInvoice = {
  id: string;
  label: string;
  status: string;
  event_at: string;
  issued_at: string;
  amount_due: number;
  amount_paid: number;
  currency: string;
};

export type StripeBilling = {
  state: "not_connected" | "unavailable" | "connected";
  mode: BillingMode;
  finance: boolean;
  subscription_status?: string;
  plan?: string | null;
  next_renewal?: string | null;
  invoices?: StripeInvoice[];
  next_invoice?: string | null;
};
