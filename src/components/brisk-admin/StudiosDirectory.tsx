"use client";

import Link from "next/link";
import { useState } from "react";
import { FilterButton, FilterGroup } from "../../../Brisk DS/src/app/components/FilterGroup";
import { ClientAvatar } from "@/components/clients/ClientPrimitives";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import { DsIcon } from "@/components/video-review/DsIcon";
import { studioWorkspaceHref } from "@/components/navigation/studio-workspace-shortcut";
import { matchesSearchText } from "@/components/search/search-data";
import { onboardingStatuses, type AdminDirectory } from "@/backend/brisk-admin-types";
import { AdminFrame, AdminLoadError, AdminState, adminRoot } from "./AdminSession";
import { AdminBadge, AdminSelect, RowActions, adminDate, adminLabel, useAdminResource } from "./admin-ui";

const views = ["all", ...onboardingStatuses, "unknown"] as const;
const sortOptions = [{ value: "name", label: "Studio name" }, { value: "contact", label: "Last contact" }];

export function StudiosDirectory() {
  const { data, error, reload } = useAdminResource<AdminDirectory>("list");
  const [query, setQuery] = useState("");
  const [onboarding, setOnboarding] = useState<string>("all");
  const [plan, setPlan] = useState("");
  const [billing, setBilling] = useState("");
  const [sort, setSort] = useState("name");

  if (error) return <AdminLoadError error={error} retry={reload} />;
  if (!data) return <AdminState title="Brisk Admin"><p role="status">Loading studios…</p></AdminState>;

  const options = (values: string[], label: (value: string) => string) =>
    [...new Set(values)].sort((left, right) => label(left).localeCompare(label(right), "en-AU"))
      .map(value => ({ value, label: label(value) }));
  const planValue = (studio: AdminDirectory["studios"][number]) =>
    studio.plan ? `plan:${studio.plan}` : studio.billing_status === "not_connected" ? "not_connected" : "unknown";
  const planLabel = (value: string) => value.startsWith("plan:") ? value.slice(5) : adminLabel(value);
  const matching = data.studios.filter(studio =>
    matchesSearchText([studio.name, studio.owner, studio.owner_email, ...studio.search_contacts].filter(Boolean).join(" "), query)
    && (!plan || planValue(studio) === plan)
    && (!billing || studio.billing_status === billing || studio.payment_status === billing));
  const visible = matching.filter(studio => onboarding === "all" || (studio.onboarding_status ?? "unknown") === onboarding)
    .sort((left, right) => sort === "contact"
      ? (right.last_contact ?? "").localeCompare(left.last_contact ?? "") || left.name.localeCompare(right.name, "en-AU")
      : left.name.localeCompare(right.name, "en-AU"));

  return <AdminFrame roles={data.roles}><main className="clients-page">
    <WorkspacePageHeader title="All Studios" actions={<label className="clients-search">
      <DsIcon name="search" size={18} />
      <input className="label-s" type="search" aria-label="Search studios" placeholder="Search by studio or contact"
        value={query} onChange={event => setQuery(event.target.value)} />
    </label>} />
    <div className="clients-view-tabs"><div className="clients-view-tabs-row">
      <FilterGroup className="clients-view-tabs-inner" aria-label="Onboarding status">
        {views.map(view => <FilterButton key={view} type="button" selected={onboarding === view}
          count={matching.filter(studio => view === "all" || (studio.onboarding_status ?? "unknown") === view).length}
          onClick={() => setOnboarding(view)}>{view === "all" ? "All" : adminLabel(view)}</FilterButton>)}
      </FilterGroup>
    </div></div>
    <section className="clients-controls" aria-label="Studio list controls"><div className="clients-controls-inner">
      <div className="clients-control-select"><AdminSelect label="Sort by" required value={sort} options={sortOptions} onChange={setSort} /></div>
      <div className="clients-control-select"><AdminSelect label="Plan" value={plan} placeholder="All plans"
        options={options(data.studios.map(planValue), planLabel)} onChange={setPlan} /></div>
      <div className="clients-control-select"><AdminSelect label="Billing status" value={billing} placeholder="All billing statuses"
        options={options(data.studios.flatMap(studio => studio.payment_status ? [studio.billing_status, studio.payment_status] : [studio.billing_status]), adminLabel)}
        onChange={setBilling} /></div>
      <span className="clients-result-count label-s" aria-live="polite">{visible.length} {visible.length === 1 ? "studio" : "studios"}</span>
    </div></section>
    {visible.length ? <section className="clients-table-frame" aria-label="Studios list">
      <table className="clients-table brisk-admin-studios-table">
        <thead><tr><th scope="col">Studio</th><th scope="col">Studio owner</th><th scope="col">Account lead</th>
          <th scope="col">Plan</th><th scope="col">Onboarding</th><th scope="col">Billing</th><th scope="col">Last contact</th>
          <th scope="col"><span className="sr-only">Studio actions</span></th></tr></thead>
        <tbody>{visible.map(studio => {
          const href = `${adminRoot}/studios/${studio.id}`;
          return <tr key={studio.id}>
            <td data-label="Studio">
              <div className="brisk-admin-studio-name">
                <Link className="client-name-cell" href={href}><ClientAvatar client={studio} />
                  <strong className="label-m-semibold">{studio.name}</strong></Link>
                <a className="project-quick-action" href={studioWorkspaceHref(studio.id)} target="_blank" rel="noopener"
                  aria-label={`Go to ${studio.name} Studio dashboard (opens in a new tab)`}
                  data-tooltip="Go to Studio dashboard">
                  <DsIcon name="queue" size={20} />
                </a>
              </div>
            </td>
            <td data-label="Studio owner"><div className="client-contact-cell"><strong className="label-s-semibold">{studio.owner ?? "Unknown"}</strong>
              {studio.owner_email ? <small className="label-xs">{studio.owner_email}</small> : null}</div></td>
            <td data-label="Account lead"><span className="label-s">{studio.lead ?? "Unassigned"}</span></td>
            <td data-label="Plan"><span className="label-s">{planLabel(planValue(studio))}</span></td>
            <td data-label="Onboarding"><AdminBadge status={studio.onboarding_status} /></td>
            <td data-label="Billing"><div className="client-activity-cell"><AdminBadge status={studio.billing_status} />
              {studio.payment_status ? <small className="label-xs">Invoice {adminLabel(studio.payment_status).toLowerCase()}</small> : null}</div></td>
            <td data-label="Last contact"><span className="label-s">{adminDate(studio.last_contact)}</span></td>
            <td data-label="Studio actions"><RowActions label={`Actions for ${studio.name}`} options={[
              { value: "account", label: "Open account", href },
              { value: "contacts", label: "View contacts", href: href + "?tab=Contacts" },
              { value: "billing", label: "View billing", href: href + "?tab=Billing" },
            ]} /></td>
          </tr>;
        })}</tbody>
      </table>
    </section> : <section className="clients-empty-state">
      <span><DsIcon name="buildings" size={28} /></span>
      <h2 className="headings-xs-bold">{data.studios.length ? "No studios match these filters" : "No studio accounts yet"}</h2>
    </section>}
  </main></AdminFrame>;
}
