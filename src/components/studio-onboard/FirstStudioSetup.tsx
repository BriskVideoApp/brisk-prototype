import { useState, type FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { maxStudioNameLength, validStudioName, type FirstStudio } from "@/backend/first-studio";
import { StudioEntryCard } from "./StudioEntryCard";
import { StudioOnboardHeader, type StudioOnboardAccount } from "./StudioOnboardScreen";

export function FirstStudioSetup({ initialStudio, signingOut, createStudio, signOut, account }: {
  initialStudio: FirstStudio | null;
  signingOut: boolean;
  createStudio: (name: string) => Promise<FirstStudio | null>;
  signOut: () => void;
  account?: StudioOnboardAccount;
}) {
  const [studio, setStudio] = useState(initialStudio);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const studioName = validStudioName(name);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!studioName || saving || signingOut) return;
    setSaving(true);
    setMessage("");
    try {
      const result = await createStudio(studioName);
      if (!result) throw new Error("The Studio could not be confirmed. Try again.");
      setStudio(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The Studio could not be confirmed. Try again.");
    } finally { setSaving(false); }
  }

  return <div className="studio-onboard-shell is-sign-in">
    <StudioOnboardHeader account={account && { ...account, disabled: account.disabled || saving }} />
    <StudioEntryCard labelledBy="first-studio-heading">
      <div className="studio-sign-in-intro"><div>
        <h1 className="headings-m-bold" id="first-studio-heading">{studio ? "Your Studio is ready" : "Name your Studio"}</h1>
        {studio ? <p className="paragraph-s" role="status">{studio.name}</p> : null}
      </div></div>
      {!studio ? <form className="studio-email-sign-in" onSubmit={event => void submit(event)}>
        <Input label="Studio name" autoComplete="organization" value={name} maxLength={maxStudioNameLength}
          disabled={saving || signingOut} onChange={event => setName(event.target.value)} />
        <Button type="submit" size="M" className="studio-full-width-button" disabled={!studioName || saving || signingOut}>
          {saving ? "Creating Studio…" : "Create Studio"}
        </Button>
        {message ? <p className="paragraph-s" role="alert">{message}</p> : null}
      </form> : null}
      <Button size="M" variant="secondary" className="studio-full-width-button" disabled={saving || signingOut} onClick={signOut}>Sign out</Button>
    </StudioEntryCard>
  </div>;
}
