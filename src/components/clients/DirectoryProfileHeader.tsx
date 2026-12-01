import Link from "next/link";
import type { ReactNode } from "react";
import { DsIcon } from "@/components/video-review/DsIcon";

export function DirectoryProfileHeader({ name, avatar, category, subtitle, directory, actions }: {
  name: string;
  avatar: ReactNode;
  category: string;
  subtitle?: ReactNode;
  directory: { href: string; label: string };
  actions?: ReactNode;
}) {
  return <header className="client-profile-header">
    <div className="client-profile-header-inner">
      <div className="client-profile-breadcrumb">
        <Link className="label-s-semibold" href={directory.href}><DsIcon name="arrow-left" size={16} /> {directory.label}</Link>
      </div>
      <div className="client-profile-heading">
        <div className="client-profile-identity">
          {avatar}
          <div>
            <span className="label-xs-semibold">{category}</span>
            <h1 className="headings-m-bold">{name}</h1>
            {subtitle ? <span className="label-s">{subtitle}</span> : null}
          </div>
        </div>
        {actions ? <div className="client-profile-actions">{actions}</div> : null}
      </div>
    </div>
  </header>;
}
