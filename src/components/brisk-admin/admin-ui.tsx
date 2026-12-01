"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BriskSelect } from "@/components/form/BriskSelect";
import { DirectoryStatusBadge } from "@/components/clients/ClientPrimitives";
import { DsIcon } from "@/components/video-review/DsIcon";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { AdminError, useAdmin } from "./AdminSession";

export function useAdminResource<T>(operation: string, studio?: string) {
  const { request } = useAdmin();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<AdminError>();
  const reload = useCallback(async () => {
    setError(undefined);
    try {
      setData(await request<T>(operation, studio ? { studio } : {}));
    } catch (error) {
      setData(undefined);
      setError(error instanceof AdminError ? error : new AdminError("unavailable"));
    }
  }, [operation, request, studio]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}

const labels: Record<string, string> = {
  not_started: "Not started", in_progress: "In progress", complete: "Complete", unknown: "Unknown",
  not_connected: "Not connected", no_subscription: "No subscription", multiple: "Multiple subscriptions",
  active: "Active", trialing: "Trialling", past_due: "Past due", unpaid: "Unpaid", paused: "Paused",
  incomplete: "Incomplete", incomplete_expired: "Incomplete (expired)", canceled: "Cancelled",
  draft: "Draft", open: "Open", paid: "Paid", uncollectible: "Uncollectible", void: "Void",
  support: "Support", finance: "Finance", platform: "Platform admin",
};

export function adminLabel(value: string | null | undefined) {
  return value ? labels[value] ?? value : "Unknown";
}

export function AdminBadge({ status }: { status: string | null }) {
  const appearance = status && ["active", "complete", "paid"].includes(status) ? "active"
    : status && ["past_due", "unpaid", "paused", "uncollectible"].includes(status) ? "inactive"
    : status && ["in_progress", "trialing", "open"].includes(status) ? "invited" : "archived";
  return <DirectoryStatusBadge label={adminLabel(status)} appearance={appearance} />;
}

export function adminDate(value: string | null | undefined, time = false) {
  if (!value) return "Unknown";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium", ...(time ? { timeStyle: "short" } : {}), ...(dateOnly ? { timeZone: "UTC" } : {}),
  }).format(new Date(value));
}

export function AdminSelect({ label, value, options, onChange, placeholder = "Choose", required = false }: {
  label: string; value: string; options: readonly { value: string; label: string; description?: string }[];
  onChange: (value: string) => void; placeholder?: string; required?: boolean;
}) {
  return <div className="client-field">
    <span className="label-s-semibold">{label}</span>
    <BriskSelect ariaLabel={label} value={value} onChange={onChange} options={options} placeholder={placeholder}
      searchable={options.length > 6} required={required} clearable={!required} />
  </div>;
}

export function RowActions({ label, options, onChange = () => {} }: {
  label: string; options: readonly { value: string; label: string; href?: string }[]; onChange?: (value: string) => void;
}) {
  return <BriskSelect mode="action" ariaLabel={label} placeholder={label} value="" clearable={false} options={options}
    onChange={onChange} actionTrigger={props => <IconButton {...props} aria-label={label}>
      <DsIcon name="dots-three" size={20} />
    </IconButton>} />;
}

export function AdminFacts({ fields }: { fields: [string, ReactNode][] }) {
  return <dl className="client-overview-access-summary brisk-admin-facts">
    {fields.map(([label, content]) => <div key={label}><dt className="label-s">{label}</dt><dd className="label-s-semibold">{content}</dd></div>)}
  </dl>;
}

export function AdminFeedback({ message, error }: { message?: string; error?: boolean }) {
  return message ? <p className="paragraph-s" role={error ? "alert" : "status"}>{message}</p> : null;
}
