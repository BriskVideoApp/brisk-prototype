"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import type { StripeBilling } from "@/backend/brisk-admin-types";
import { AdminError, useAdmin } from "./AdminSession";
import { AdminBadge, AdminFacts, AdminFeedback, adminDate } from "./admin-ui";

function money(amount: number, currency: string) {
  const code = currency.toUpperCase();
  const format = new Intl.NumberFormat("en-AU", { style: "currency", currency: code, currencyDisplay: "code" });
  const exponent = ["ISK", "UGX"].includes(code) ? 2 : format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amount / 10 ** exponent);
}

export function StudioBilling({ studioId, onDenied }: { studioId: string; onDenied: () => Promise<void> }) {
  const { request } = useAdmin();
  const [billing, setBilling] = useState<StripeBilling>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const load = useCallback(async (cursor: string | null = null) => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await request<StripeBilling>("billing", { studio: studioId, cursor });
      if (cursor && result.state !== "connected") {
        setError("Stripe is unavailable. Try again to load more invoices.");
      } else {
        setBilling(previous => cursor && previous
          ? { ...previous, invoices: [...(previous.invoices ?? []), ...(result.invoices ?? [])], next_invoice: result.next_invoice } : result);
      }
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof AdminError && error.code === "forbidden") await onDenied();
    } finally { setBusy(false); }
  }, [onDenied, request, studioId]);
  useEffect(() => { void load(); }, [load]);

  async function openStripe() {
    setBusy(true);
    setError(undefined);
    try {
      const result = await request<{ url: string }>("finance_link", { studio: studioId });
      window.location.assign(result.url);
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof AdminError && error.code === "forbidden") await onDenied();
      setBusy(false);
    }
  }

  return <section className="client-section-stack">
    <header className="client-section-header">
      <div><h2 className="headings-s-bold">Billing</h2>
        {billing ? <p className="paragraph-s">{billing.mode === "test" ? "Stripe test mode" : "Stripe live mode"}</p> : null}
      </div>
      <div className="client-section-actions">
        {billing?.finance && billing.state !== "not_connected" ? <Button type="button" disabled={busy} onClick={() => void openStripe()}>Open customer in Stripe</Button> : null}
        {billing && billing.state !== "not_connected" ? <Button type="button" variant="secondary" disabled={busy} onClick={() => void load()}>Refresh billing</Button> : null}
      </div>
    </header>
    <AdminFeedback message={error} error />
    {!billing && busy ? <p role="status" className="paragraph-s">Loading Stripe billing…</p> : null}
    {!billing && error ? <Button type="button" variant="secondary" onClick={() => void load()}>Try again</Button> : null}
    {billing?.state === "not_connected" ? <div className="client-section-empty"><h3 className="headings-xs-bold">Billing not connected</h3>
      <p className="paragraph-s">There’s no Stripe customer linked to this studio in this mode.</p></div> : null}
    {billing?.state === "unavailable" ? <div className="client-section-empty"><h3 className="headings-xs-bold">Stripe billing is unavailable</h3>
      <p className="paragraph-s">Subscription and invoice details could not be loaded.</p></div> : null}
    {billing?.state === "connected" ? <>
      <article className="client-summary-card brisk-admin-stack">
        <header><h3 className="headings-xs-bold">Subscription</h3></header>
        <AdminFacts fields={[["Plan", billing.plan ?? "Unknown"], ["Subscription status", <AdminBadge status={billing.subscription_status ?? null} />],
          ["Next renewal", billing.next_renewal ? adminDate(billing.next_renewal) : "No renewal scheduled"]]} />
      </article>
      <div className="brisk-admin-stack">
        <h3 className="headings-xs-bold">Invoice history</h3>
        {billing.invoices?.length ? <div className="people-table-frame client-contacts-table-frame">
          <table className="people-table client-contacts-table" aria-label="Stripe invoice history">
            <thead><tr><th scope="col">Invoice</th><th scope="col">Issued</th><th scope="col">Amount due</th>
              <th scope="col">Amount paid</th><th scope="col">Payment status</th></tr></thead>
            <tbody>{billing.invoices.map(invoice => <tr key={invoice.id}>
              <td data-label="Invoice">{invoice.label}</td><td data-label="Issued">{adminDate(invoice.issued_at)}</td>
              <td data-label="Amount due">{money(invoice.amount_due, invoice.currency)}</td>
              <td data-label="Amount paid">{money(invoice.amount_paid, invoice.currency)}</td>
              <td data-label="Payment status"><AdminBadge status={invoice.status} /></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="paragraph-s">There are no invoices for this customer.</p>}
        {billing.next_invoice ? <div><Button type="button" variant="secondary" disabled={busy}
          onClick={() => void load(billing.next_invoice)}>Load more invoices</Button></div> : null}
      </div>
    </> : null}
  </section>;
}
