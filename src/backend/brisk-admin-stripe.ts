import type { BillingMode, StripeBilling, StripeInvoice } from "./brisk-admin-types";
import { withTestRequestDeadline } from "./test-request-deadline";

export const stripeCustomer = /^cus_[a-z\d]+$/i;
export const stripeInvoice = /^in_[a-z\d]+$/i;

export function stripeDashboardCustomer(mode: BillingMode, customer: string, account?: string) {
  if (!stripeCustomer.test(customer) || (account && !/^acct_[a-z\d]+$/i.test(account))) throw new Error("Invalid Stripe mapping");
  return `https://dashboard.stripe.com/${account ? account + "/" : ""}${mode === "test" ? "test/" : ""}customers/${customer}`;
}

type StripePrice = {
  nickname?: string | null;
  product?: string;
};
type StripeSubscription = {
  customer: string;
  livemode: boolean;
  status: string;
  current_period_end?: number;
  cancel_at_period_end?: boolean;
  items: { data: { price: StripePrice; current_period_end?: number }[] };
};
type InvoiceResult = {
  id: string; customer: string; livemode: boolean; number: string | null; status: string | null;
  status_transitions: { paid_at?: number; voided_at?: number; marked_uncollectible_at?: number; finalized_at?: number } | null;
  created: number; amount_due: number; amount_paid: number; currency: string;
};
type StripePage<T> = { data: T[]; has_more: boolean };

const currentStatuses = new Set(["active", "trialing", "past_due", "unpaid", "paused", "incomplete"]);
const date = (seconds: number) => new Date(seconds * 1000).toISOString();

export async function readStripeBilling(config: { mode: BillingMode; key: string }, customer: string,
  cursor: string | null, fetcher: typeof fetch): Promise<Pick<StripeBilling, "subscription_status" | "plan" | "next_renewal" | "invoices" | "next_invoice">> {
  if (!stripeCustomer.test(customer)) throw new Error("Invalid Stripe customer");
  const { key, mode } = config;
  const live = mode === "live";

  async function read<T>(path: string): Promise<T> {
    const url = new URL(`https://api.stripe.com/v1/${path}`);
    const response = await withTestRequestDeadline(signal => fetcher(url, {
      headers: { Authorization: `Bearer ${key}` }, redirect: "error", cache: "no-store", signal,
    }));
    if (!response.ok) throw new Error("Stripe unavailable");
    return await response.json() as T;
  }

  async function list<T extends { customer: string; livemode: boolean }>(resource: "subscriptions" | "invoices", params: URLSearchParams) {
    params.set("customer", customer);
    const result = await read<StripePage<T>>(`${resource}?${params}`);
    if (!Array.isArray(result.data) || result.data.some(row => row.customer !== customer || row.livemode !== live))
      throw new Error("Stripe customer or mode mismatch");
    return result;
  }

  const invoiceQuery = new URLSearchParams({ limit: "25" });
  if (cursor) invoiceQuery.set("starting_after", cursor);
  const [subscriptions, invoices] = await Promise.all([
    cursor ? null : list<StripeSubscription>("subscriptions", new URLSearchParams([
      ["status", "all"], ["limit", "100"],
    ])),
    list<InvoiceResult>("invoices", invoiceQuery),
  ]);
  const current = subscriptions?.data.filter(subscription => currentStatuses.has(subscription.status)) ?? [];
  const selected = current.length > 0 ? current : subscriptions?.data.slice(0, 1) ?? [];
  const items = selected.flatMap(subscription => subscription.items.data);
  const products = [...new Set(items.flatMap(({ price }) => typeof price.product === "string" && /^prod_[a-z\d]+$/i.test(price.product) ? [price.product] : []))];
  const productNames = new Map(await Promise.all(products.map(async id => {
    const product = await read<{ id: string; livemode: boolean; name?: string; deleted?: boolean }>(`products/${id}`);
    if (product.id !== id || (!product.deleted && product.livemode !== live)) throw new Error("Stripe product or mode mismatch");
    return [id, product.name] as const;
  })));
  const plans = [...new Set(items.map(({ price }) => (price.product && productNames.get(price.product)) || price.nickname).filter(Boolean))];
  const nextPeriods = current.flatMap(subscription => subscription.cancel_at_period_end ? [] :
    subscription.items.data.map(item => item.current_period_end ?? subscription.current_period_end))
    .filter((period): period is number => typeof period === "number" && period * 1000 > Date.now());
  const providerInvoices: StripeInvoice[] = invoices.data.map(invoice => {
    if (!stripeInvoice.test(invoice.id)) throw new Error("Invalid Stripe invoice");
    const dates = invoice.status_transitions;
    return { id: invoice.id, label: invoice.number || invoice.id, status: invoice.status || "unknown",
      event_at: date(dates?.paid_at ?? dates?.voided_at ?? dates?.marked_uncollectible_at ?? dates?.finalized_at ?? invoice.created),
      issued_at: date(invoice.created), amount_due: invoice.amount_due, amount_paid: invoice.amount_paid, currency: invoice.currency };
  });
  const statuses = [...new Set(selected.map(subscription => subscription.status))];
  return {
    ...(subscriptions ? { subscription_status: statuses.length > 1 ? "multiple" : statuses[0] ?? "no_subscription",
      plan: plans.length > 0 ? plans.join(", ") : null, next_renewal: nextPeriods.length ? date(Math.min(...nextPeriods)) : null } : {}),
    invoices: providerInvoices,
    next_invoice: invoices.has_more ? providerInvoices.at(-1)?.id ?? null : null,
  };
}
