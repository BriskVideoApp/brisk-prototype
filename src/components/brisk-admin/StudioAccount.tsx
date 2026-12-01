"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Tabs } from "../../../Brisk DS/src/app/components/Tabs";
import { ClientAvatar } from "@/components/clients/ClientPrimitives";
import { DirectoryProfileHeader } from "@/components/clients/DirectoryProfileHeader";
import { PeopleAvatar } from "@/components/people/PeoplePrimitives";
import { DsIcon } from "@/components/video-review/DsIcon";
import { onboardingStatuses, type StudioAccount, type StudioContact } from "@/backend/brisk-admin-types";
import { AdminError, AdminFrame, AdminLoadError, AdminState, adminRoot, useAdmin } from "./AdminSession";
import { AdminBadge, AdminFacts, AdminFeedback, AdminSelect, RowActions, adminDate, adminLabel, useAdminResource } from "./admin-ui";
import { AccountDialog, type Dialog } from "./StudioActivity";
import { StudioBilling } from "./StudioBilling";

const tabs = ["Overview", "Contacts", "Billing", "Activity"] as const;
type Tab = typeof tabs[number];
const contactLabel = (contact: StudioContact) => `${contact.name} · ${contact.email}`;

export function StudioAccountScreen({ studioId }: { studioId: string }) {
  const query = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(tabs.find(item => item === query) ?? "Overview");
  const { data: account, error, reload } = useAdminResource<StudioAccount>("account", studioId);
  const [dialog, setDialog] = useState<Dialog>();
  const [success, setSuccess] = useState<string>();

  if (error) return <AdminLoadError error={error} retry={reload} />;
  if (!account) return <AdminState title="Brisk Admin"><p role="status">Loading studio account…</p></AdminState>;

  const canEdit = account.roles.includes("support");
  const { studio } = account;
  function changeTab(next: Tab) {
    setTab(next);
    if (next === "Activity" && tab === "Billing") void reload();
    const url = new URL(location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }

  return <AdminFrame roles={account.roles}><main className="client-profile-page">
    <DirectoryProfileHeader name={studio.name} avatar={<ClientAvatar client={studio} size="L" />}
      directory={{ href: adminRoot, label: "All Studios" }} category="Studio account" subtitle={<AdminBadge status={studio.onboarding_status} />} />
    <Tabs className="client-profile-tabs" label="Studio account sections" layout="page" value={tab}
      options={tabs.map(value => ({ value, label: value }))} onValueChange={changeTab}>
      <div className="client-profile-content">
        {success ? <div className="client-toast label-s-semibold" role="status"><DsIcon name="check-circle" size={16} />{success}</div> : null}
        {tab === "Overview" ? <Overview key={account.revision} account={account} onRefresh={reload} onSave={async () => { await reload(); setSuccess("Account updated."); }} /> : null}
        {tab === "Contacts" ? <Contacts account={account} onDialog={setDialog} /> : null}
        {tab === "Billing" ? <StudioBilling studioId={studio.id} onDenied={reload} /> : null}
        {tab === "Activity" ? <section className="client-section-stack">
          <header className="client-section-header">
            <div><h2 className="headings-s-bold">Activity</h2>
              {canEdit && !account.sender ? <p className="paragraph-s">Email isn’t connected. Record outreach from the shared inbox here.</p> : null}
              {canEdit && account.sender && !account.sendable_contacts.length && account.contacts.length ? <p className="paragraph-s">No contacts are approved for email in this environment. You can record outreach from the shared inbox.</p> : null}
            </div>
            {canEdit ? <div className="client-section-actions">
              <Button type="button" variant="secondary" size="S" onClick={() => setDialog({ type: "note" })}>Add internal note</Button>
              <Button type="button" variant="secondary" size="S" disabled={!account.contacts.length} onClick={() => setDialog({ type: "outreach" })}>Record outreach</Button>
              {account.sendable_contacts.length ? <Button type="button" size="S" onClick={() => setDialog({ type: "email" })}>Compose email</Button> : null}
            </div> : null}
          </header>
          {account.activity.length ? <ol className="client-summary-card brisk-admin-timeline">
            {account.activity.map(entry => <li key={entry.id}>
              <div className="brisk-admin-timeline-heading"><strong className="label-m-semibold">{entry.summary}</strong>
                <time className="label-xs" dateTime={entry.occurred_at}>{adminDate(entry.occurred_at, true)}</time></div>
              {entry.details ? <p className="paragraph-s brisk-admin-message">{entry.details}</p> : null}
            </li>)}
          </ol> : <div className="client-section-empty"><h3 className="headings-xs-bold">No activity recorded yet</h3></div>}
        </section> : null}
      </div>
    </Tabs>
    {dialog && canEdit ? <AccountDialog account={account} dialog={dialog} close={() => setDialog(undefined)}
      onDenied={reload} onSaved={async message => {
        setDialog(undefined);
        await reload();
        setSuccess(message);
      }} /> : null}
  </main></AdminFrame>;
}

function Overview({ account, onSave, onRefresh }: { account: StudioAccount; onSave: () => Promise<void>; onRefresh: () => Promise<void> }) {
  const { request } = useAdmin();
  const studio = account.studio;
  const canEdit = account.roles.includes("support");
  const [status, setStatus] = useState<string>(studio.onboarding_status ?? "");
  const [lead, setLead] = useState(account.leads.some(item => item.id === account.account_lead) ? account.account_lead ?? "" : "");
  const [primary, setPrimary] = useState(account.primary_contact ?? "");
  const [billing, setBilling] = useState(account.billing_contact ?? "");
  const [followUp, setFollowUp] = useState(account.next_follow_up ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AdminError>();
  const options = account.contacts.map(contact => ({ value: contact.id, label: contact.name, description: contact.email }));
  const name = (id: string | null) => {
    const contact = account.contacts.find(item => item.id === id);
    return contact ? contactLabel(contact) : "Unassigned";
  };

  return <section className="client-overview-grid brisk-admin-overview" aria-label="Studio overview">
    <article className="client-summary-card brisk-admin-stack">
      <header><h2 className="headings-xs-bold">Account details</h2></header>
      <AdminFacts fields={[["Signup date", adminDate(studio.signup_at)], ["Studio owner", studio.owner ?? "Unknown"]]} />
      {canEdit ? <form className="brisk-admin-form" onSubmit={async event => {
        event.preventDefault();
        setBusy(true);
        setError(undefined);
        try {
          await request("save_account", { studio: studio.id, revision: account.revision, onboarding_status: status || null,
            account_lead: lead || null, primary_contact: primary || null, billing_contact: billing || null, next_follow_up: followUp || null });
          await onSave();
        } catch (error) {
          setError(error as AdminError);
          if (error instanceof AdminError && error.code === "forbidden") await onRefresh();
        } finally { setBusy(false); }
      }}>
        <div className="client-form-grid">
          <AdminSelect label="Onboarding status" value={status} placeholder="Unknown" onChange={setStatus}
            options={onboardingStatuses.map(value => ({ value, label: adminLabel(value) }))} />
          <AdminSelect label="Account lead" value={lead} placeholder="Unassigned" onChange={setLead}
            options={account.leads.map(person => ({ value: person.id, label: person.name, description: person.email }))} />
          <AdminSelect label="Primary contact" value={primary} placeholder="Unassigned" options={options} onChange={setPrimary} />
          <AdminSelect label="Billing contact" value={billing} placeholder="Unassigned" options={options} onChange={setBilling} />
          <Input label="Next follow-up" type="date" value={followUp} onChange={event => setFollowUp(event.target.value)} />
        </div>
        <p className="label-xs client-muted">Account contacts are separate from workspace ownership and access.</p>
        <AdminFeedback message={error?.message} error />
        <div className="client-section-actions"><Button type="submit" disabled={busy || error?.code === "stale_account"}>Save changes</Button>
          {error?.code === "stale_account" ? <Button type="button" variant="ghost" onClick={() => void onRefresh()}>Reload account</Button> : null}</div>
      </form> : <AdminFacts fields={[["Primary contact", name(account.primary_contact)], ["Billing contact", name(account.billing_contact)]]} />}
    </article>
    <article className="client-summary-card brisk-admin-stack">
      <header><h2 className="headings-xs-bold">Account management</h2></header>
      <AdminFacts fields={[["Account lead", studio.lead ?? "Unassigned"], ["Onboarding", <AdminBadge status={studio.onboarding_status} />],
        ["Next follow-up", account.next_follow_up ? adminDate(account.next_follow_up) : "Not scheduled"],
        ["Last contact", adminDate(studio.last_contact)]]} />
    </article>
  </section>;
}

function Contacts({ account, onDialog }: { account: StudioAccount; onDialog: (dialog: Dialog) => void }) {
  const canEdit = account.roles.includes("support");
  return <section className="client-section-stack">
    <header className="client-section-header"><div>
      <h2 className="headings-s-bold">Studio contacts</h2>
      <p className="paragraph-s">These contact details are for Brisk account management.</p>
    </div>{canEdit ? <Button type="button" onClick={() => onDialog({ type: "contact" })}>Add contact</Button> : null}</header>
    {account.contacts.length ? <div className="people-table-frame client-contacts-table-frame">
      <table className="people-table client-contacts-table brisk-admin-contacts-table" aria-label="Studio contacts">
        <thead><tr><th scope="col">Contact</th><th scope="col">Role</th><th scope="col">Phone</th><th scope="col">Account contact</th>
          {canEdit ? <th scope="col" data-column="actions"><span className="sr-only">Contact actions</span></th> : null}</tr></thead>
        <tbody>{account.contacts.map(contact => <tr key={contact.id}>
          <td data-label="Contact"><div className="people-name-cell">
            <PeopleAvatar person={{ name: contact.name, avatarUrl: null, type: "Contact" }} />
            <span><strong className="label-m-semibold">{contact.name}</strong><small className="label-xs">{contact.email}</small></span>
          </div></td>
          <td data-label="Role">{contact.job_title ?? "Unknown"}</td>
          <td data-label="Phone">{contact.phone ?? "Unknown"}</td>
          <td data-label="Account contact">{[account.primary_contact === contact.id ? "Primary" : "", account.billing_contact === contact.id ? "Billing" : ""].filter(Boolean).join(" · ") || "—"}</td>
          {canEdit ? <td data-label="Contact actions" data-column="actions"><RowActions label={`Actions for ${contact.name}`} options={[
            { value: "contact", label: "Edit contact" }, { value: "outreach", label: "Record outreach" },
            ...(account.sendable_contacts.includes(contact.id) ? [{ value: "email", label: "Compose email" }] : []),
          ]} onChange={value => {
            if (value === "contact" || value === "outreach" || value === "email") onDialog({ type: value, contact });
          }} /></td> : null}
        </tr>)}</tbody>
      </table>
    </div> : <div className="client-section-empty"><h3 className="headings-xs-bold">No contacts yet</h3></div>}
  </section>;
}
