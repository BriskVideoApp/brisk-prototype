import { describe, expect, it, vi } from "vitest";
import { briskAdminConfig, createBriskAdminApi } from "./brisk-admin-api";
import { productionStudioDatabase, productionStudioOrigin } from "./production-studio-config";

const origin = "https://brisk-admin.example.test";
const database = "https://isolated-db.example.test";
const actor = "a0000000-0000-0000-0000-000000000001";
const studio = "b0000000-0000-0000-0000-000000000001";
const recipient = "synthetic@example.test";
const sender = "Brisk <ops@example.test>";
const mail = { studio, sender, recipient, recipient_name: "Synthetic Contact", subject: "Invitation to check in",
  contact_id: "c0000000-0000-0000-0000-000000000001", message: "Synthetic text below.",
  key: "d0000000-0000-0000-0000-000000000001" };

function config(overrides: Partial<NodeJS.ProcessEnv> = {}) {
  return briskAdminConfig({ NODE_ENV: "test", BRISK_ADMIN_ENABLED: "true", BRISK_ADMIN_ORIGIN: origin, BRISK_ADMIN_SUPABASE_URL: database,
    BRISK_ADMIN_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic", BRISK_ADMIN_SUPABASE_SECRET_KEY: "sb_secret_synthetic",
    BRISK_ADMIN_STRIPE_ENABLED: "true", BRISK_ADMIN_EMAIL_ENABLED: "true",
    BRISK_ADMIN_STRIPE_TEST_KEY: "rk_test_synthetic", BRISK_ADMIN_MAIL_FROM: sender, BRISK_ADMIN_RESEND_KEY: "synthetic",
    BRISK_ADMIN_TEST_RECIPIENTS: recipient, ...overrides });
}

function request(action: string, input: Record<string, unknown> = {}, requestOrigin = origin, token = "synthetic.jwt.token") {
  return new Request(origin + "/api/brisk-admin/" + action, { method: "POST", body: JSON.stringify(input),
    headers: { "Content-Type": "application/json", Origin: requestOrigin, Authorization: "Bearer " + token } });
}

function services(rpc: (action: string, body: Record<string, unknown>) => unknown = () => ({}),
  extras?: (url: URL, init: RequestInit | undefined) => Response | Promise<Response>) {
  return vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.origin !== database) {
      if (extras) return extras(url, init);
      throw new Error("Unexpected provider");
    }
    if (url.pathname === "/auth/v1/user") return Response.json({ id: actor, email_confirmed_at: "2026-11-30" });
    const body = JSON.parse(String(init?.body));
    expect(body.p_actor).toBe(actor);
    expect(new Headers(init?.headers).get("apikey")).toBe("sb_secret_synthetic");
    return Response.json(rpc(body.p_action ?? "email_result", body));
  });
}

describe("Brisk Admin HTTP boundary", () => {
  it("fails closed without configuration or a same-origin request", async () => {
    const network = services();
    expect((await createBriskAdminApi(null, network)(request("list"), "list")).status).toBe(503);
    expect((await createBriskAdminApi(config(), network)(request("list", {}, "https://elsewhere.test"), "list")).status).toBe(403);
    expect((await createBriskAdminApi(config(), network)(request("list", {}, origin, ""), "list")).status).toBe(401);
    expect(network).not.toHaveBeenCalled();
    expect(config({ BRISK_ADMIN_BILLING_MODE: "live" })).toBeNull();
    expect(config({ BRISK_ADMIN_TEST_RECIPIENTS: "" })?.mail).toBeNull();
  });

  it("pins production to the Studio app origin and Supabase project", () => {
    const app = { VERCEL_ENV: "production", BRISK_PRODUCTION_ENABLED: "true",
      BRISK_PRODUCTION_ORIGIN: productionStudioOrigin, NEXT_PUBLIC_SUPABASE_URL: productionStudioDatabase,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_approved_fixture",
      BRISK_ADMIN_STRIPE_ENABLED: undefined, BRISK_ADMIN_EMAIL_ENABLED: undefined };
    expect(config(app)).toMatchObject({ origin: productionStudioOrigin, url: productionStudioDatabase,
      publishableKey: "sb_publishable_approved_fixture", passwordSignIn: false, mail: null, stripeEnabled: false });
    expect(config({ ...app, BRISK_PRODUCTION_ENABLED: "false" })).toBeNull();
    expect(config({ ...app, NEXT_PUBLIC_SUPABASE_URL: database })).toBeNull();
    expect(config({ ...app, BRISK_PRODUCTION_ORIGIN: origin })).toBeNull();
    expect(config({ BRISK_ADMIN_SUPABASE_URL: productionStudioDatabase })).toBeNull();
  });

  it("keeps Stripe and mail off until each integration is enabled", async () => {
    const provider = vi.fn(() => Response.json({}));
    const network = services((action, body) => {
      expect(body.p_input).toMatchObject({ mode: null });
      if (action === "prepare_email") {
        expect(body.p_input).toMatchObject({ mail_available: false });
        return { error: "mail_unavailable" };
      }
      return action === "finance_link" ? { error: "not_connected" } : { customer_id: "cus_Synthetic", finance: true };
    }, provider);
    const api = createBriskAdminApi(config({ BRISK_ADMIN_STRIPE_ENABLED: undefined, BRISK_ADMIN_EMAIL_ENABLED: undefined }), network);
    expect(await (await api(request("billing", { studio, cursor: null }), "billing")).json())
      .toMatchObject({ state: "not_connected" });
    expect((await api(request("finance_link", { studio }), "finance_link")).status).toBe(409);
    expect((await api(request("send_email", mail), "send_email")).status).toBe(503);
    expect(provider).not.toHaveBeenCalled();
  });

  it("accepts Next's loopback alias only for the configured development host and port", async () => {
    const localOrigin = "http://127.0.0.1:3217";
    const api = createBriskAdminApi(config({ NODE_ENV: "development", BRISK_ADMIN_ORIGIN: localOrigin }),
      services(() => ({ studios: [], roles: ["support"] })));
    const post = (host: string) => new Request("http://localhost:3217/api/brisk-admin/list", {
      method: "POST", body: "{}",
      headers: { "Content-Type": "application/json", Host: host, Origin: localOrigin, Authorization: "Bearer synthetic.jwt.token" },
    });
    expect((await api(post("127.0.0.1:3217"), "list")).status).toBe(200);
    expect((await api(post("localhost:3217"), "list")).status).toBe(503);
  });

  it("uses verified identity and honours per-action database denials", async () => {
    const port = vi.fn(() => ({ error: "forbidden" }));
    const api = createBriskAdminApi(config(), services(port));
    for (const action of ["list", "account", "finance_link", "send_email"]) {
      const input = action === "list" ? {} : action === "send_email" ? mail : { studio };
      expect((await api(request(action, input), action)).status).toBe(403);
    }
    expect(port.mock.calls).toHaveLength(4);
    expect((await api(request("account", { studio, actor }), "account")).status).toBe(400);
    expect((await api(request("billing_result", { studio }), "billing_result")).status).toBe(404);
  });

  it("reads Stripe test data and only returns a Finance-authorised customer link", async () => {
    const result = vi.fn((action: string, body: Record<string, unknown>) => {
      if (action === "billing_result") {
        expect(body.p_input).toMatchObject({ mode: "test", subscription_status: "active", invoice_status: "paid", plan: "Synthetic Plus" });
        return { updated: true };
      }
      return { finance: true, customer_id: "cus_Synthetic" };
    });
    const provider = vi.fn((url: URL) => {
      expect(url.origin).toBe("https://api.stripe.com");
      if (url.pathname === "/v1/products/prod_Synthetic") return Response.json({ id: "prod_Synthetic", livemode: false, name: "Synthetic Plus" });
      expect(url.searchParams.get("customer")).toBe("cus_Synthetic");
      const record = { customer: "cus_Synthetic", livemode: false };
      return Response.json({ data: url.pathname === "/v1/subscriptions"
        ? [{ ...record, status: "active", items: { data: [{ price: { product: "prod_Synthetic" }, current_period_end: 4102444800 }] } }]
        : [{ ...record, id: "in_Synthetic", number: "TEST-01", status: "paid", created: 1796000000, amount_due: 1900, amount_paid: 1900, currency: "aud" }],
      has_more: false });
    });
    const api = createBriskAdminApi(config(), services(result, provider));
    const billing = await api(request("billing", { studio, cursor: null }), "billing");
    expect(await billing.json()).toMatchObject({ state: "connected", plan: "Synthetic Plus", subscription_status: "active",
      next_renewal: "2100-01-01T00:00:00.000Z", invoices: [{ status: "paid", amount_paid: 1900 }] });
    const link = await api(request("finance_link", { studio }), "finance_link");
    expect(await link.json()).toEqual({ url: "https://dashboard.stripe.com/test/customers/cus_Synthetic" });
    expect(provider).toHaveBeenCalledTimes(3);
  });

  it("rejects Stripe mode mismatches and represents an unlinked studio explicitly", async () => {
    const disconnected = createBriskAdminApi(config(), services(() => ({ customer_id: null })));
    expect(await (await disconnected(request("billing", { studio, cursor: null }), "billing")).json())
      .toEqual({ state: "not_connected", mode: "test", finance: false });
    const api = createBriskAdminApi(config(), services(() => ({ customer_id: "cus_Synthetic" }),
      () => Response.json({ data: [{ customer: "cus_Synthetic", livemode: true }], has_more: false })));
    expect(await (await api(request("billing", { studio, cursor: null }), "billing")).json())
      .toEqual({ state: "unavailable", mode: "test", finance: false });
  });

  it("sends the reviewed content once and never sends notes or outreach", async () => {
    let sent = false;
    const provider = vi.fn((url: URL, init?: RequestInit) => {
      expect(url.href).toBe("https://api.resend.com/emails");
      expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("brisk-admin/" + mail.key);
      expect(JSON.parse(String(init?.body))).toEqual({ from: sender, to: [recipient], subject: mail.subject, text: mail.message });
      return Response.json({ id: "synthetic-receipt" });
    });
    const api = createBriskAdminApi(config(), services((action, body) => {
      if (action === "prepare_email") {
        const input = body.p_input as { mail_available: boolean };
        return input.mail_available ? { sent } : { error: "mail_unavailable" };
      }
      if (action === "email_result") {
        expect(body).toMatchObject({ p_receipt: "synthetic-receipt", p_outcome: "accepted" });
        sent = true;
      }
      return { updated: true };
    }, provider));
    expect((await api(request("note", { studio, details: "Private" }), "note")).status).toBe(200);
    expect((await api(request("outreach", { studio, details: "Logged", contact_id: mail.contact_id }), "outreach")).status).toBe(200);
    expect((await api(request("send_email", { ...mail, recipient: "outside@example.test" }), "send_email")).status).toBe(503);
    expect(provider).not.toHaveBeenCalled();
    expect(await (await api(request("send_email", mail), "send_email")).json()).toEqual({ sent: true });
    expect(await (await api(request("send_email", mail), "send_email")).json()).toEqual({ sent: true });
    expect(provider).toHaveBeenCalledTimes(1);
  });
});
