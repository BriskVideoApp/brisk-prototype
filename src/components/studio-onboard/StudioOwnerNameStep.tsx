import type { FormEvent } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";

export function StudioOwnerNameStep({ name, onNameChange, onSubmit, onBack, canContinue, busy = false, maxLength, message }: {
  name: string;
  onNameChange: (name: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onBack: () => void;
  canContinue: boolean;
  busy?: boolean;
  maxLength?: number;
  message?: string;
}) {
  return <main className="studio-onboard-flow">
    <section className="studio-onboard-stage" aria-labelledby="studio-owner-name-heading">
      <div className="studio-ai-question-centre">
        <h1 className="headings-m-bold" id="studio-owner-name-heading">What&apos;s your name?</h1>
        <form className="studio-ai-question" onSubmit={onSubmit}>
          <Input label="Your name" autoComplete="name" value={name} maxLength={maxLength}
            disabled={busy} onChange={event => onNameChange(event.target.value)} />
          {message ? <p className="paragraph-s" role="alert">{message}</p> : null}
          <footer className="studio-follow-up-footer">
            <div className="studio-follow-up-actions">
              <Button size="S" variant="secondary" className="studio-follow-up-back" type="button" disabled={busy} onClick={onBack}>Back</Button>
              <Button size="M" variant="primary" className="studio-follow-up-continue" type="submit" disabled={!canContinue || busy}>
                {busy ? "Saving…" : "Continue"}
              </Button>
            </div>
          </footer>
        </form>
      </div>
    </section>
  </main>;
}
