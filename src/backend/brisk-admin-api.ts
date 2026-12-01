import { createClient } from "@supabase/supabase-js";
import { HttpError, readTestJsonBody } from "./http-test-api";
import { onboardingStatuses, staffRoles, type BillingMode } from "./brisk-admin-types";
import { readStripeBilling, stripeCustomer, stripeDashboardCustomer, stripeInvoice } from "./brisk-admin-stripe";
import { withTestRequestDeadline } from "./test-request-deadline";
import { productionStudioConnection, productionStudioDatabase, productionStudioReady } from "./production-studio-config";

const operations = ["list", "account", "save_account", "save_contact", "note", "outreach",
  "billing", "finance_link", "send_email", "grants", "set_grant"] as const;
type Operation = typeof operations[number];
type Input = Record<string, unknown>;

const uuidPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const emailPattern = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const forbiddenOutcomes = new Set(["forbidden", "staff_not_found", "not_found", "contact_not_found"]);
const conflictOutcomes = new Set(["stale_account", "recipient_changed", "billing_changed", "not_connected", "email_key_conflict", "email_retry_expired"]);

function safeOrigin(value: string | undefined, local: boolean) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (value !== url.origin) return undefined;
    if (url.protocol === "https:" || (local && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return value;
  } catch { /* Invalid configuration remains disabled. */ }
}

export function briskAdminConfig(env: NodeJS.ProcessEnv = process.env) {
  if (env.BRISK_ADMIN_ENABLED !== "true") return null;
  const production = env.VERCEL_ENV === "production";
  const local = env.NODE_ENV === "development" && !env.VERCEL_ENV;
  const app = productionStudioConnection(env);
  const origin = safeOrigin(production ? app?.publicTestOrigin : env.BRISK_ADMIN_ORIGIN, local);
  const url = safeOrigin(production ? app?.url : env.BRISK_ADMIN_SUPABASE_URL, local);
  const publishableKey = production ? app?.publishableKey : env.BRISK_ADMIN_SUPABASE_PUBLISHABLE_KEY;
  const key = env.BRISK_ADMIN_SUPABASE_SECRET_KEY;
  if (!origin || !url || !publishableKey || !key
    || !/^sb_publishable_[\w-]+$/.test(publishableKey) || !/^sb_secret_[\w-]+$/.test(key)) return null;
  if (production ? !app || !productionStudioReady(app, origin) : url === productionStudioDatabase) return null;

  const mode: BillingMode = env.BRISK_ADMIN_BILLING_MODE === "live" ? "live" : "test";
  if (mode === "live" && !production) return null;
  const stripeEnabled = env.BRISK_ADMIN_STRIPE_ENABLED === "true";
  const stripe = mode === "live" ? env.BRISK_ADMIN_STRIPE_LIVE_KEY : env.BRISK_ADMIN_STRIPE_TEST_KEY;
  const stripeKey = stripeEnabled && stripe?.startsWith(`rk_${mode}_`) ? stripe : undefined;
  const sender = env.BRISK_ADMIN_MAIL_FROM;
  const mailKey = env.BRISK_ADMIN_RESEND_KEY;
  const recipients = new Set(env.BRISK_ADMIN_TEST_RECIPIENTS?.split(",").map(email => email.trim().toLowerCase()).filter(Boolean));
  const mail = env.BRISK_ADMIN_EMAIL_ENABLED === "true"
    && sender && !/[\r\n]/.test(sender) && mailKey && (production || recipients.size)
    ? { sender, key: mailKey, recipients, production } : null;
  return { origin, url, publishableKey, key, mode, stripeEnabled, stripeKey, mail,
    stripeAccount: env.BRISK_ADMIN_STRIPE_ACCOUNT, local,
    passwordSignIn: local || (!production && env.BRISK_ADMIN_TEST_PASSWORD_SIGN_IN === "true") };
}
type Config = NonNullable<ReturnType<typeof briskAdminConfig>>;

function inputError() { return new HttpError(400, "invalid_request"); }
function exact(value: Input, fields: string[]) {
  if (Object.keys(value).length !== fields.length || fields.some(field => !Object.hasOwn(value, field))) throw inputError();
}
function valueText(value: unknown, max: number) {
  if (typeof value !== "string" || !value.trim() || value.length > max || value.includes("\u0000")) throw inputError();
  return value.trim();
}
function uuid(value: unknown) {
  const id = valueText(value, 36);
  if (!uuidPattern.test(id)) throw inputError();
  return id.toLowerCase();
}
function optional<T>(value: unknown, parse: (value: unknown) => T) { return value === null ? null : parse(value); }
function email(value: unknown) {
  const parsed = valueText(value, 254).toLowerCase();
  if (!emailPattern.test(parsed)) throw inputError();
  return parsed;
}

function validate(operation: Operation, body: Input) {
  const global = operation === "list" || operation === "grants" || operation === "set_grant";
  let fields: Input;
  switch (operation) {
    case "list": case "grants":
      exact(body, []);
      return { studio: null, fields: {} };
    case "set_grant":
      exact(body, ["email", "role", "enabled"]);
      if (!staffRoles.some(role => role === body.role) || typeof body.enabled !== "boolean") throw inputError();
      fields = { email: email(body.email), role: body.role, enabled: body.enabled };
      break;
    case "account": case "finance_link":
      exact(body, ["studio"]);
      fields = {};
      break;
    case "billing":
      exact(body, ["studio", "cursor"]);
      if (body.cursor !== null && (typeof body.cursor !== "string" || body.cursor.length > 100 || !stripeInvoice.test(body.cursor))) throw inputError();
      fields = { cursor: body.cursor };
      break;
    case "save_account":
      exact(body, ["studio", "revision", "onboarding_status", "account_lead", "primary_contact", "billing_contact", "next_follow_up"]);
      if (typeof body.revision !== "number" || !Number.isInteger(body.revision) || body.revision < 0 || body.revision >= 2147483647
        || (body.onboarding_status !== null && !onboardingStatuses.some(status => status === body.onboarding_status))
        || (body.next_follow_up !== null && (typeof body.next_follow_up !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.next_follow_up)))) throw inputError();
      fields = { revision: body.revision, onboarding_status: body.onboarding_status, account_lead: optional(body.account_lead, uuid),
        primary_contact: optional(body.primary_contact, uuid), billing_contact: optional(body.billing_contact, uuid), next_follow_up: body.next_follow_up };
      break;
    case "save_contact":
      exact(body, ["studio", "id", "name", "email", "job_title", "phone"]);
      fields = { id: optional(body.id, uuid), name: valueText(body.name, 150), email: email(body.email),
        job_title: optional(body.job_title, value => valueText(value, 150)), phone: optional(body.phone, value => valueText(value, 60)) };
      break;
    case "note": case "outreach":
      exact(body, operation === "note" ? ["studio", "details"] : ["studio", "details", "contact_id"]);
      fields = { details: valueText(body.details, 5000), ...(operation === "outreach" ? { contact_id: uuid(body.contact_id) } : {}) };
      break;
    case "send_email":
      exact(body, ["studio", "contact_id", "recipient", "recipient_name", "sender", "subject", "message", "key"]);
      fields = { contact_id: uuid(body.contact_id), recipient: email(body.recipient), recipient_name: valueText(body.recipient_name, 150),
        sender: valueText(body.sender, 320), subject: valueText(body.subject, 200), message: valueText(body.message, 8000), key: uuid(body.key) };
      if (/[\r\n]/.test(fields.subject as string)) throw inputError();
      break;
  }
  return { studio: global ? null : uuid(body.studio), fields };
}

function response(value: unknown, status = 200) {
  return Response.json(value, { status, headers: {
    "Cache-Control": "private, no-store", Vary: "Authorization, Origin", "X-Content-Type-Options": "nosniff",
  } });
}

function staffClients(config: Config, fetcher: typeof fetch) {
  const approvedFetch: typeof fetch = (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.origin !== config.url || !["/auth/v1/user", "/rest/v1/rpc/brisk_admin_studios",
      "/rest/v1/rpc/brisk_admin_email_result"].includes(url.pathname)) throw new Error("Unsupported Brisk Admin destination");
    return fetcher(input, { ...init, redirect: "error", cache: "no-store" });
  };
  // The verified Auth identity is used explicitly. The separate private key can
  // reach only the staff RPCs through this transport and is never sent to the UI.
  const auth = createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: approvedFetch },
  });
  const database = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    db: { schema: "brisk_test_api", retry: false }, global: { fetch: approvedFetch },
  });
  return { auth, database };
}

export function createBriskAdminApi(config: Config | null, fetcher: typeof fetch = fetch) {
  return async (request: Request, name: string) => {
    try {
      if (!config) throw new HttpError(503, "unavailable");
      const supplied = new URL(request.url);
      const expected = new URL(config.origin);
      // Next normalises 127.0.0.1 to localhost in development request URLs.
      const localAlias = config.local && supplied.protocol === "http:" && expected.protocol === "http:"
        && ["localhost", "127.0.0.1"].includes(supplied.hostname) && supplied.port === expected.port
        && request.headers.get("host") === expected.host;
      if (supplied.origin !== expected.origin && !localAlias) throw new HttpError(503, "unavailable");
      if (request.headers.get("origin") !== config.origin || request.headers.get("sec-fetch-site") === "cross-site")
        throw new HttpError(403, "origin_denied");
      const operation = operations.find(value => value === name);
      if (!operation) throw new HttpError(404, "not_found");
      const token = /^Bearer ([\w.~-]{1,8192})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new HttpError(401, "auth_required");
      const { auth, database } = staffClients(config, fetcher);
      const user = await withTestRequestDeadline(() => auth.auth.getUser(token));
      const actor = user.data.user;
      if (user.error && ![400, 401, 403, 404].includes(user.error.status ?? 0)) throw new HttpError(503, "unavailable");
      if (!actor?.id || actor.is_anonymous || !actor.email_confirmed_at) throw new HttpError(401, "auth_required");
      const { studio, fields } = validate(operation, await readTestJsonBody(request, 48 * 1024));
      const rpc = async (action: string, input: Input = fields) => {
        const result = await withTestRequestDeadline(signal => database.rpc("brisk_admin_studios", {
          p_actor: actor.id, p_action: action, p_studio: studio, p_input: { ...input, mode: config.stripeEnabled ? config.mode : null },
        }).retry(false).abortSignal(signal));
        if (result.error || !result.data || typeof result.data !== "object") throw new HttpError(503, "unavailable");
        const output = result.data as Input;
        if (typeof output.error === "string") {
          const code = output.error;
          throw new HttpError(code === "mail_unavailable" ? 503 : code === "forbidden" ? 403 : forbiddenOutcomes.has(code) ? 404 : conflictOutcomes.has(code) ? 409 : 422, code);
        }
        return output;
      };

      if (operation === "account") {
        const account = await rpc(operation);
        const permitted = Array.isArray(account.roles) && account.roles.includes("support");
        const mail = permitted ? config.mail : null;
        const contacts = account.contacts as { id: string; email: string }[];
        const sendable = mail ? contacts.filter(contact => mail.production || mail.recipients.has(contact.email)).map(contact => contact.id) : [];
        return response({ ...account, sender: mail?.sender ?? null, sendable_contacts: sendable });
      }
      if (operation === "finance_link") {
        const result = await rpc(operation);
        const customer = result.customer_id;
        if (!config.stripeEnabled || typeof customer !== "string" || !stripeCustomer.test(customer)) throw new HttpError(409, "not_connected");
        return response({ url: stripeDashboardCustomer(config.mode, customer, config.stripeAccount) });
      }
      if (operation === "billing") {
        const result = await rpc(operation);
        const lookup = { mode: config.mode, finance: result.finance === true };
        if (!config.stripeEnabled || typeof result.customer_id !== "string") return response({ ...lookup, state: "not_connected" });
        if (!config.stripeKey) return response({ ...lookup, state: "unavailable" });
        const cursor = fields.cursor as string | null;
        const observedAt = new Date().toISOString();
        let billing: Awaited<ReturnType<typeof readStripeBilling>>;
        try {
          billing = await readStripeBilling({ mode: config.mode, key: config.stripeKey }, result.customer_id, cursor, fetcher);
        } catch {
          await rpc("billing_failed", { customer_id: result.customer_id });
          return response({ ...lookup, state: "unavailable" });
        }
        await rpc("billing_result", { ...billing, customer_id: result.customer_id, invoice_status: billing.invoices?.[0]?.status ?? null,
          additional_page: cursor !== null, observed_at: observedAt });
        return response({ ...lookup, state: "connected", ...billing });
      }
      if (operation === "send_email") {
        const mail = config.mail;
        // The grant and stored named recipient are checked even when transport is disabled.
        const attempt = await rpc("prepare_email", { ...fields, mail_available: Boolean(mail && fields.sender === mail.sender
          && (mail.production || mail.recipients.has(fields.recipient as string))) });
        if (attempt.sent === true) return response({ sent: true });
        if (!mail) throw new HttpError(503, "mail_unavailable");

        let receipt: string | null = null;
        try {
          const delivery = await withTestRequestDeadline(signal => fetcher("https://api.resend.com/emails", {
            method: "POST", redirect: "error", cache: "no-store", signal,
            headers: { Authorization: `Bearer ${mail.key}`, "Content-Type": "application/json", "Idempotency-Key": `brisk-admin/${fields.key}` },
            body: JSON.stringify({ from: mail.sender, to: [fields.recipient], subject: fields.subject, text: fields.message }),
          }));
          if (delivery.ok) {
            const result = await delivery.json() as { id?: unknown };
            if (typeof result.id === "string" && result.id.length <= 200) receipt = result.id;
          }
        } catch { /* An unknown provider outcome is retried only with the same key. */ }
        const saved = await withTestRequestDeadline(signal => database.rpc("brisk_admin_email_result", {
          p_actor: actor.id, p_studio: studio, p_key: fields.key, p_receipt: receipt, p_outcome: receipt ? "accepted" : "unconfirmed",
        }).retry(false).abortSignal(signal));
        if (saved.error || !receipt) throw new HttpError(502, "delivery_unconfirmed");
        return response({ sent: true });
      }
      return response(await rpc(operation));
    } catch (error) {
      return response({ error: error instanceof HttpError ? error.code.toLowerCase() : "unavailable" },
        error instanceof HttpError ? error.status : 503);
    }
  };
}
