import type { FormEventHandler, ReactNode, Ref } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";

export function StudioPasswordForm({ busy, onSubmit, passwordRef, children }: {
  busy: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  passwordRef?: Ref<HTMLInputElement>;
  children?: ReactNode;
}) {
  return <form className="studio-email-sign-in" onSubmit={onSubmit}>
    <Input label="Email" name="email" type="email" autoComplete="username" required disabled={busy} />
    <Input label="Password" name="password" ref={passwordRef} type="password" autoComplete="current-password" required disabled={busy} />
    {children}
    <Button size="M" type="submit" disabled={busy}>Sign in</Button>
  </form>;
}
