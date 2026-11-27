"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CommentAvatar } from "@/components/comments/CommentPrimitives";
import {
  usePrototypeRole,
  type PrototypeRole,
} from "@/components/navigation/PrototypeRoleContext";
import { usePeople } from "@/components/people/PeopleDataContext";
import { useClientAccountSettings } from "@/components/settings/ClientAccountSettingsContext";
import { useStudioSettings } from "@/components/settings/StudioSettingsContext";
import { prototypeAccessLevelLabels } from "@/data/prototype-permissions";
import { DsIcon } from "@/components/video-review/DsIcon";
import { chatUsers, chatWorkspace } from "@/data/chat";
import { usePrototypeViewer } from "@/components/prototype-state/usePrototypeViewer";
import { usePrototypeState } from "@/components/prototype-state/PrototypeStateContext";
import { prototypeCustomerPersonId, prototypeStudioPersonId } from "@/data/people";

type UserAvatarMenuProps = {
  placement: "sidebar" | "header";
  collapsed?: boolean;
  onNavigate?: () => void;
};

const prototypeUserIdByRole: Record<PrototypeRole, string> = {
  "Studio Staff": chatWorkspace.currentUserId,
  "Studio Freelancer": "user-nina",
  Customer: "user-jess",
};

export function UserAvatarMenu({ placement, collapsed = false, onNavigate }: UserAvatarMenuProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOutOnboardedStudio } = usePrototypeState();
  const { selectedRole, selectedAccessLevel, canManageStudio: canManageStudioSettings } = usePrototypeRole();
  const viewer = usePrototypeViewer();
  const { people } = usePeople();
  const { account, access, buildHref } = useClientAccountSettings();
  const { studio } = useStudioSettings();
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstActionRef = useRef<HTMLAnchorElement>(null);
  const user = chatUsers.find((candidate) => candidate.id === viewer?.chatUserId)
    ?? chatUsers.find((candidate) => candidate.id === prototypeUserIdByRole[selectedRole]);
  const isClient = selectedRole === "Customer";
  const isFreelancer = selectedRole === "Studio Freelancer";
  const isStudioStaff = selectedRole === "Studio Staff";
  const hasPersonalProfile = true;
  const customer = isClient ? people.find((person) => person.id === prototypeCustomerPersonId) ?? null : null;
  const freelancer = isFreelancer ? people.find((person) => person.id === viewer?.personId) ?? null : null;
  const studioMember = isStudioStaff ? people.find((person) => person.id === prototypeStudioPersonId) ?? null : null;

  useEffect(() => {
    setIsOpen(false);
  }, [pathname, selectedAccessLevel]);

  useEffect(() => {
    if (!isOpen) return;

    firstActionRef.current?.focus();

    const closeOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleMenuKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || placement !== "header") return;

      const focusableItems = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [],
      );
      const firstItem = focusableItems.at(0);
      const lastItem = focusableItems.at(-1);

      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem?.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem?.focus();
      }
    };

    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", handleMenuKeys);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", handleMenuKeys);
    };
  }, [isOpen, placement]);

  if (!user) {
    throw new Error(`Prototype user is missing for ${selectedRole}`);
  }

  const displayName = viewer?.name ?? (isClient ? customer?.name ?? account.profile.fullName : isFreelancer ? freelancer?.name ?? user.name : studioMember?.name ?? user.name);
  const displayEmail = viewer?.email ?? (isClient ? customer?.email ?? account.profile.signInEmail : isFreelancer ? freelancer?.email ?? user.email : studioMember?.email ?? user.email);
  const photoUrl = isClient ? customer?.avatarUrl ?? account.profile.photoUrl : isFreelancer ? freelancer?.avatarUrl ?? null : studioMember?.avatarUrl ?? null;
  const organisationName = isClient ? account.company.name : studio.details.name;
  const roleLine = `${prototypeAccessLevelLabels[selectedAccessLevel]} · ${organisationName}`;
  const closeAfterNavigation = () => {
    setIsOpen(false);
    onNavigate?.();
  };

  return (
    <div
      className={`app-user-menu app-user-menu-${placement}`}
      ref={rootRef}
    >
      <button
        className="app-user-menu-trigger"
        type="button"
        aria-label={`Open your menu, signed in as ${displayName}`}
        aria-controls={menuId}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title={placement === "sidebar" && !collapsed ? displayName : undefined}
        data-tooltip={placement === "sidebar" && collapsed && !isOpen ? "Your menu" : undefined}
        ref={triggerRef}
        onClick={() => setIsOpen((current) => !current)}
      >
        <span className="app-user-menu-trigger-avatar">
          <MenuAvatar photoUrl={photoUrl} user={{ ...user, name: displayName }} />
        </span>
        {placement === "sidebar" ? (
          <>
            <span className="app-user-menu-trigger-copy app-sidebar-copy">
              <strong className="label-s-semibold">{displayName}</strong>
              <span className="label-xs">{organisationName}</span>
            </span>
            <DsIcon name="caret-down" size={14} />
          </>
        ) : null}
      </button>

      {isOpen ? (
        <>
          {placement === "header" ? (
            <button
              className="app-user-menu-backdrop"
              type="button"
              aria-label="Close your menu"
              onClick={() => setIsOpen(false)}
            />
          ) : null}
          <section
            className="app-user-menu-popover"
            id={menuId}
            role="dialog"
            aria-label="Your menu"
            aria-modal={placement === "header" ? true : undefined}
            ref={menuRef}
          >
            <header className="app-user-menu-identity">
              {hasPersonalProfile && !isClient ? (
                <Link
                  className="app-user-menu-identity-link"
                  href={buildHref("/settings/personal/profile")}
                  aria-label="Open My profile"
                  ref={firstActionRef}
                  onClick={closeAfterNavigation}
                >
                  <span className="app-user-menu-identity-avatar">
                    <MenuAvatar photoUrl={photoUrl} user={{ ...user, name: displayName }} />
                  </span>
                  <span className="app-user-menu-identity-copy">
                    <strong className="label-m-semibold">{displayName}</strong>
                    <span className="label-xs">{displayEmail}</span>
                    <span className="label-xs">{roleLine}</span>
                  </span>
                </Link>
              ) : (
                <div className="app-user-menu-identity-static">
                  <span className="app-user-menu-identity-avatar">
                    <MenuAvatar photoUrl={null} user={{ ...user, name: displayName }} />
                  </span>
                  <span className="app-user-menu-identity-copy">
                    <strong className="label-m-semibold">{displayName}</strong>
                    <span className="label-xs">{displayEmail}</span>
                    <span className="label-xs">{roleLine}</span>
                  </span>
                </div>
              )}
              <button
                className="app-user-menu-close"
                type="button"
                aria-label="Close your menu"
                onClick={() => {
                  setIsOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <DsIcon name="x-close-cross" size={16} />
              </button>
            </header>

            <nav className="app-user-menu-actions" aria-label="Your settings">
              {isClient ? <span className="app-user-menu-group-label label-xs-semibold">Personal</span> : null}
              {isClient ? <Link href={buildHref("/settings/personal/profile")} ref={firstActionRef} onClick={closeAfterNavigation}>
                <DsIcon name="user-switch" size={18} />
                <span className="label-s-semibold">My profile</span>
                <DsIcon name="caret-right" size={14} />
              </Link> : null}
              <Link
                href={buildHref("/settings/personal/notifications")}
                ref={hasPersonalProfile ? undefined : firstActionRef}
                onClick={closeAfterNavigation}
              >
                <DsIcon name="bell" size={18} />
                <span className="label-s-semibold">My notifications</span>
                <DsIcon name="caret-right" size={14} />
              </Link>
              {hasPersonalProfile ? (
                <Link href={buildHref("/settings/personal/security")} onClick={closeAfterNavigation}>
                  <DsIcon name="lock" size={18} />
                  <span className="label-s-semibold">Security</span>
                  <DsIcon name="caret-right" size={14} />
                </Link>
              ) : null}
              {isClient && (access.role === "Client Admin" || access.canAccessBilling) ? <span className="app-user-menu-group-label label-xs-semibold">Company</span> : null}
              {isClient && access.role === "Client Admin" ? (
                <Link href={buildHref("/settings/client/company")} onClick={closeAfterNavigation}>
                  <DsIcon name="users-three" size={18} />
                  <span className="label-s-semibold">Company & team</span>
                  <DsIcon name="caret-right" size={14} />
                </Link>
              ) : null}
              {isClient && access.canAccessBilling ? (
                <Link href={buildHref("/client/invoices")} onClick={closeAfterNavigation}>
                  <DsIcon name="file-text" size={18} />
                  <span className="label-s-semibold">Invoices</span>
                  <DsIcon name="caret-right" size={14} />
                </Link>
              ) : null}
              {canManageStudioSettings ? (
                <Link href="/settings/studio" onClick={closeAfterNavigation}>
                  <DsIcon name="settings" size={18} />
                  <span className="label-s-semibold">Studio settings</span>
                  <DsIcon name="caret-right" size={14} />
                </Link>
              ) : null}
            </nav>

            <button
              className="app-user-menu-sign-out"
              type="button"
              onClick={() => {
                setIsOpen(false);
                void signOutOnboardedStudio().then(signedOut => {
                  if (signedOut) router.replace("/studio-onboard");
                });
              }}
            >
              <DsIcon name="sign-out" size={18} />
              <span className="label-s-semibold">Sign out</span>
            </button>
          </section>
        </>
      ) : null}
    </div>
  );
}

function MenuAvatar({
  photoUrl,
  user,
}: {
  photoUrl: string | null;
  user: Parameters<typeof CommentAvatar>[0]["user"];
}) {
  if (photoUrl) {
    return <span className="app-user-menu-photo" aria-label={user.name}><img src={photoUrl} alt="" /></span>;
  }
  const initials = user.name.split(/\s+/u).filter(Boolean).slice(0, 2)
    .map((part) => part.charAt(0).toLocaleUpperCase("en-AU")).join("");
  return <CommentAvatar user={{ ...user, initials }} />;
}
