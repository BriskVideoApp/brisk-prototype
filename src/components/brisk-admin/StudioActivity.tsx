"use client";

import { useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { Textarea } from "../../../Brisk DS/src/app/components/Textarea";
import { ClientModal } from "@/components/clients/ClientPrimitives";
import type { StudioAccount, StudioContact } from "@/backend/brisk-admin-types";
import { AdminError, useAdmin } from "./AdminSession";
import { AdminFacts, AdminFeedback, AdminSelect } from "./admin-ui";

export type Dialog = { type: "contact" | "outreach" | "email"; contact?: StudioContact } | { type: "note" };

type EmailPreview = {
  contact_id: string; recipient_name: string; recipient: string; sender: string; subject: string; message: string;
  key: string; storage: string;
};

const titles = { contact: "Add contact", note: "Add internal note", outreach: "Record outreach", email: "Compose email" };
const feedback = { contact: "Contact saved.", note: "Note added.", outreach: "Outreach recorded.", email: "Email sent." };

async function createPreview(data: Omit<EmailPreview, "key" | "storage">, studio: string, actorId: string): Promise<EmailPreview> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ studio, actorId, ...data })));
  const storage = "brisk-admin-email-" + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  return { ...data, storage, key: sessionStorage.getItem(storage) ?? crypto.randomUUID() };
}

export function AccountDialog({ account, dialog, close, onSaved, onDenied }: {
  account: StudioAccount; dialog: Dialog; close: () => void;
  onSaved: (message: string) => Promise<void>; onDenied: () => Promise<void>;
}) {
  const { request, actorId } = useAdmin();
  const original = "contact" in dialog ? dialog.contact : undefined;
  const [contactId, setContactId] = useState(original?.id ?? "");
  const [details, setDetails] = useState("");
  const [subject, setSubject] = useState("");
  const [preview, setPreview] = useState<EmailPreview>();
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const type = dialog.type;
  const studio = account.studio.id;
  const options = account.contacts.filter(contact => type !== "email" || account.sendable_contacts.includes(contact.id));
  const recipient = options.find(contact => contact.id === contactId);
  const missingRecipient = (type === "email" || type === "outreach") && !recipient;
  const completed = () => onSaved(feedback[type]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      if (type === "email") {
        if (!recipient || !account.sender) throw new AdminError("mail_unavailable");
        setPreview(await createPreview({ contact_id: recipient.id, recipient_name: recipient.name, recipient: recipient.email,
          sender: account.sender, subject: subject.trim(), message: details.trim() }, studio, actorId));
        return;
      }
      if (type === "contact") {
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "").trim();
        await request("save_contact", { studio, id: original?.id ?? null, name: text("name"), email: text("email"),
          job_title: text("job_title") || null, phone: text("phone") || null });
      } else {
        await request(type, { studio, details, ...(type === "outreach" ? { contact_id: contactId } : {}) });
      }
      await completed();
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof AdminError && error.code === "forbidden") await onDenied();
    } finally { setBusy(false); }
  }

  async function send() {
    if (!preview || busy) return;
    setBusy(true);
    setError(undefined);
    setAttempted(true);
    try {
      const { storage, ...email } = preview;
      sessionStorage.setItem(storage, email.key);
      await request("send_email", { studio, ...email });
      sessionStorage.removeItem(storage);
      await completed();
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof AdminError && error.code === "forbidden") await onDenied();
    } finally { setBusy(false); }
  }

  const description = type === "note" ? "This note is visible only in Brisk Admin."
    : type === "outreach" ? "Record a message or call that already happened, including outreach from the shared inbox."
    : type === "contact" ? "These details are used for the Brisk account." : undefined;

  return <ClientModal title={preview ? "Review email" : type === "contact" && original ? "Edit contact" : titles[type]} description={description}
    onClose={busy ? () => {} : close} footer={<>
      <Button size="S" variant="secondary" type="button" disabled={busy} onClick={close}>{preview && attempted ? "Close" : "Cancel"}</Button>
      {preview ? <>
        {!attempted ? <Button size="S" variant="secondary" type="button" onClick={() => setPreview(undefined)}>Edit email</Button> : null}
        <Button size="S" type="button" disabled={busy} onClick={() => void send()}>{attempted ? "Retry email" : "Send email"}</Button>
      </> : <Button size="S" type="submit" form="brisk-admin-account-dialog"
        disabled={busy || missingRecipient || (type !== "contact" && !details.trim()) || (type === "email" && (!subject.trim() || !account.sender))}>
        {type === "email" ? "Preview email" : type === "contact" ? "Save contact" : type === "note" ? "Save note" : "Record outreach"}
      </Button>}
    </>}>
    {preview ? <div className="brisk-admin-stack">
      <AdminFacts fields={[["From", preview.sender], ["To", `${preview.recipient_name} <${preview.recipient}>`], ["Subject", preview.subject]]} />
      <p className="paragraph-s brisk-admin-message">{preview.message}</p>
    </div> : <form id="brisk-admin-account-dialog" className="brisk-admin-form" onSubmit={submit}>
      {type === "contact" ? <div className="client-form-grid">
        <Input autoFocus label="Name" name="name" required maxLength={150} defaultValue={original?.name} />
        <Input label="Email" name="email" type="email" required maxLength={254} defaultValue={original?.email} />
        <Input label="Job title" name="job_title" maxLength={150} defaultValue={original?.job_title ?? ""} />
        <Input label="Phone" name="phone" type="tel" maxLength={60} defaultValue={original?.phone ?? ""} />
      </div> : <>
        {type !== "note" ? <AdminSelect label={type === "email" ? "Recipient" : "Studio contact"} required value={contactId} options={options.map(contact =>
          ({ value: contact.id, label: contact.name, description: contact.email }))} onChange={setContactId} /> : null}
        {type === "email" ? <Input label="Subject" required value={subject} maxLength={200} onChange={event => setSubject(event.target.value)} /> : null}
        <Textarea label={type === "email" ? "Message" : "Details"} required rows={5} maxLength={type === "email" ? 8000 : 5000}
          value={details} onChange={event => setDetails(event.target.value)} />
      </>}
    </form>}
    <AdminFeedback message={error} error />
  </ClientModal>;
}
