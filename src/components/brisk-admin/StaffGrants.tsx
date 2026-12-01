"use client";

import { useState } from "react";
import { Button } from "../../../Brisk DS/src/app/components/Button";
import { Input } from "../../../Brisk DS/src/app/components/Input";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { staffRoles, type StaffRole } from "@/backend/brisk-admin-types";
import { AdminFrame, AdminLoadError, AdminState, useAdmin } from "./AdminSession";
import { AdminFeedback, AdminSelect, adminLabel, useAdminResource } from "./admin-ui";

export function StaffGrants() {
  const { request } = useAdmin();
  const { data, error, reload } = useAdminResource<{ staff: { email: string; roles: StaffRole[] }[] }>("grants");
  const [role, setRole] = useState<string>("support");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();

  if (error) return <AdminLoadError error={error} retry={reload} />;
  if (!data) return <AdminState title="Brisk Admin"><p role="status">Loading staff access…</p></AdminState>;

  return <AdminFrame roles={["platform"]}><main className="clients-page">
    <WorkspacePageHeader title="Staff access" />
    <div className="client-profile-content">
      <section className="client-summary-card brisk-admin-stack">
        <h2 className="headings-xs-bold">Manage staff grants</h2>
        <form className="brisk-admin-form" onSubmit={async event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
          const enabled = form.get("change") !== "revoke";
          setBusy(true);
          setFeedback(undefined);
          try {
            await request("set_grant", { email: form.get("email"), role, enabled });
            setFeedback({ text: enabled ? "Staff grant saved." : "Staff grant revoked." });
            await reload();
          } catch (error) { setFeedback({ text: (error as Error).message, error: true }); }
          finally { setBusy(false); }
        }}>
          <div className="client-form-grid">
            <Input label="Confirmed Brisk email" name="email" type="email" required maxLength={254} />
            <AdminSelect label="Permission" value={role} required onChange={setRole}
              options={staffRoles.map(value => ({ value, label: adminLabel(value) }))} />
          </div>
          <div className="client-section-actions">
            <Button size="S" type="submit" name="change" value="grant" disabled={busy}>Grant access</Button>
            <Button size="S" type="submit" name="change" value="revoke" variant="secondary" disabled={busy}>Revoke access</Button>
          </div>
          <AdminFeedback message={feedback?.text} error={feedback?.error} />
        </form>
      </section>
    </div>
    <section className="clients-table-frame" aria-label="Current staff grants"><table className="clients-table brisk-admin-data-table">
      <thead><tr><th scope="col">Staff email</th><th scope="col">Permissions</th></tr></thead>
      <tbody>{data.staff.map(person => <tr key={person.email}><td>{person.email}</td><td>{person.roles.map(adminLabel).join(", ")}</td></tr>)}</tbody>
    </table></section>
  </main></AdminFrame>;
}
