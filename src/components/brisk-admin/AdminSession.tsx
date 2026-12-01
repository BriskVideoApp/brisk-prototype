"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { DsIcon, type DsIconName } from "@/components/video-review/DsIcon";
import type { StaffRole } from "@/backend/brisk-admin-types";

type AuthConfig = { origin: string; url: string; publishableKey: string; passwordSignIn: boolean };
type AdminRequest = <T>(operation: string, input?: Record<string, unknown>) => Promise<T>;
const sessionContext = createContext<{ request: AdminRequest; signOut: () => void; actorId: string } | null>(null);
export const adminRoot = "/brisk-admin";

const messages: Record<string, string> = {
  forbidden: "Your account does not have permission for this Brisk Admin action.",
  auth_required: "Your session has expired. Sign in again.",
  not_found: "This studio account could not be found.",
  invalid_request: "Check the information you entered and try again.",
  invalid_fields: "Check that the account details and contacts are valid.",
  stale_account: "Someone else updated this account. Reload the account before saving again.",
  invalid_lead: "Choose a Brisk staff member with an active grant.",
  contact_not_found: "This contact could not be found on the studio account.",
  staff_not_found: "No confirmed Brisk sign-in matches that email address.",
  self_revoke: "Another platform admin must remove your platform access.",
  not_connected: "This studio has no connected Stripe customer in this mode.",
  billing_changed: "The Stripe connection changed. Reload billing and try again.",
  recipient_changed: "The studio contact changed. Reload the account and review the recipient again.",
  mail_unavailable: "Email is unavailable for this contact. You can record outreach from the shared inbox.",
  delivery_unconfirmed: "Email delivery is unconfirmed. Retry this exact email to check its result without sending a duplicate.",
  email_key_conflict: "This email request changed. Its original version must be used for a retry.",
  email_retry_expired: "The safe retry window has expired. Check the shared inbox or provider for the result.",
};

export class AdminError extends Error {
  constructor(readonly code: string) {
    super(messages[code] ?? "Brisk Admin could not complete this request. Try again.");
  }
}

export function useAdmin() {
  const context = useContext(sessionContext);
  if (!context) throw new Error("Brisk Admin requires a session");
  return context;
}

export function AdminSession({ config, children }: { config: AuthConfig | null; children: ReactNode }) {
  const client = useRef<SupabaseClient>(null);
  const [session, setSession] = useState<Session | null>();
  const [matchesOrigin, setMatchesOrigin] = useState(true);
  const [failed, setFailed] = useState(false);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    if (!config) return;
    if (location.origin !== config.origin) {
      setMatchesOrigin(false);
      return;
    }
    const current = client.current ??= createClient(config.url, config.publishableKey, {
      auth: { flowType: "pkce", storage: sessionStorage, storageKey: "brisk-admin-auth" },
    });
    const { data } = current.auth.onAuthStateChange((_event, value) => {
      sessionRef.current = value;
      setSession(value);
    });
    return () => data.subscription.unsubscribe();
  }, [config]);

  const signOut = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    void client.current?.auth.signOut({ scope: "local" });
  }, []);

  const request: AdminRequest = useCallback(async <T,>(operation: string, input: Record<string, unknown> = {}) => {
    const token = sessionRef.current?.access_token;
    if (!token) throw new AdminError("auth_required");
    let reply: Response;
    try {
      reply = await fetch(`/api/brisk-admin/${operation}`, {
        method: "POST", cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
    } catch {
      throw new AdminError(operation === "send_email" ? "delivery_unconfirmed" : "unavailable");
    }
    if (sessionRef.current?.user.id !== session?.user.id) throw new AdminError("auth_required");
    if (reply.status === 401) signOut();
    const result = await reply.json().catch(() => null);
    if (!reply.ok || !result) throw new AdminError(result?.error ?? "unavailable");
    return result as T;
  }, [session?.user.id, signOut]);

  if (!config || !matchesOrigin) return <AdminState title="Brisk Admin is unavailable">This environment isn’t configured for the staff console.</AdminState>;
  if (session === undefined) return <AdminState title="Brisk Admin"><span role="status">Checking your session…</span></AdminState>;
  if (!session) return <AdminState title="Brisk Admin">
    <p>Sign in with your Brisk staff account.</p>
    <div className="brisk-admin-form">
      <Button variant="secondary" type="button" onClick={async () => {
        setFailed(false);
        try {
          const result = await client.current?.auth.signInWithOAuth({ provider: "google", options: { redirectTo: config.origin + adminRoot } });
          setFailed(!result || Boolean(result.error));
        } catch { setFailed(true); }
      }}>Continue with Google</Button>
      {config.passwordSignIn ? <form className="brisk-admin-form" onSubmit={async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setFailed(false);
        try {
          const result = await client.current?.auth.signInWithPassword({ email: String(form.get("email")), password: String(form.get("password")) });
          setFailed(!result || Boolean(result.error));
        } catch { setFailed(true); }
      }}>
        <Input label="Test staff email" type="email" autoComplete="username" name="email" required />
        <Input label="Password" type="password" autoComplete="current-password" name="password" required />
        <Button type="submit">Sign in with password</Button>
      </form> : null}
      {failed ? <p role="alert">Sign-in failed. Check your details and try again.</p> : null}
    </div>
  </AdminState>;
  return <sessionContext.Provider value={{ request, signOut, actorId: session.user.id }} key={session.user.id}>{children}</sessionContext.Provider>;
}

export function AdminState({ title, children, signedIn = false }: { title: string; children: ReactNode; signedIn?: boolean }) {
  const session = useContext(sessionContext);
  return <main className="clients-permission-state brisk-admin-entry">
    <span><DsIcon name="lock" size={28} /></span>
    <h1 className="headings-s-bold">{title}</h1>
    <div className="paragraph-s">{children}</div>
    {signedIn && session ? <Button type="button" variant="secondary" onClick={session.signOut}>Sign out</Button> : null}
  </main>;
}

export function AdminFrame({ roles, children }: { roles: StaffRole[]; children: ReactNode }) {
  const { signOut } = useAdmin();
  const pathname = usePathname();
  const navigation: { href: string; label: string; icon: DsIconName }[] = [{ href: adminRoot, label: "All Studios", icon: "buildings" }];
  if (roles.includes("platform")) navigation.push({ href: adminRoot + "/staff", label: "Staff access", icon: "lock" });
  return <div className="brisk-admin-shell app-shell app-shell-hybrid">
    <aside className="hybrid-sidebar" aria-label="Brisk Admin">
      <div className="hybrid-sidebar-heading"><strong className="label-m-semibold">Brisk Admin</strong></div>
      <nav className="hybrid-navigation-links" aria-label="Brisk Admin navigation">
        {navigation.map(link => {
          const active = link.href === pathname || (link.href === adminRoot && pathname.startsWith(adminRoot + "/studios/"));
          return <Link key={link.href} href={link.href} className={`hybrid-navigation-link label-s-semibold${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>
            <DsIcon name={link.icon} size={20} />{link.label}
          </Link>;
        })}
      </nav>
    </aside>
    <div className="app-shell-workspace">
      <div className="app-workspace-header brisk-admin-bar">
        <strong className="label-m-semibold brisk-admin-compact-brand">Brisk Admin</strong>
        <nav className="brisk-admin-compact-nav" aria-label="Brisk Admin navigation">
          {navigation.map(link => <Link key={link.href} href={link.href} className="label-s-semibold">{link.label}</Link>)}
        </nav>
        <Button type="button" variant="ghost" size="S" onClick={signOut}>Sign out</Button>
      </div>
      <div className="app-shell-content">{children}</div>
    </div>
  </div>;
}

export function AdminLoadError({ error, retry }: { error: AdminError; retry: () => void }) {
  return <AdminState title={error.code === "forbidden" ? "Brisk Admin access required" : "Account unavailable"} signedIn>
    <p role="alert">{error.message}</p>
    {error.code !== "forbidden" ? <Button type="button" variant="ghost" onClick={retry}>Try again</Button> : null}
  </AdminState>;
}
