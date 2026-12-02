"use client";

import { useRouter } from "next/navigation";
import { usePrototypeRole } from "@/components/navigation/PrototypeRoleContext";
import { stockConnectionsHref } from "@/data/stock-connections";
import { useMemo } from "react";
import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { BriskSelect, type BriskActionContext, type BriskSelectOption } from "../../../Brisk DS/src/app/components/Select";
import { DsIcon, type DsIconName } from "@/components/video-review/DsIcon";
import type { ScriptMediaType } from "@/data/script";

export type ScriptMediaPickerOption<T extends string = string> = Pick<BriskSelectOption<T>, "value" | "label" | "href" | "target" | "rel"> & {
  icon: DsIconName;
};

export const scriptMediaPickerOptions: Array<ScriptMediaPickerOption<ScriptMediaType>> = [
  { value: "upload", label: "Upload file", icon: "upload-simple" },
  { value: "library", label: "Add from your Media", icon: "play" },
  { value: "stock", label: "Stock footage search", icon: "image-square" },
  { value: "link", label: "Add link", icon: "link" },
];

export function ScriptMediaPicker<T extends string>({
  stockRowId,
  stockFrameId,
  isOpen,
  options,
  triggerLabel,
  triggerClassName = "",
  quietIconTrigger = false,
  triggerIcon = "plus",
  triggerIconSize = 14,
  triggerText,
  triggerTooltip,
  anchorElement,
  hideTrigger = false,
  onOpenChange,
  onSelect,
}: {
  stockRowId?: string;
  stockFrameId?: string;
  isOpen: boolean;
  options: Array<ScriptMediaPickerOption<T>>;
  triggerLabel: string;
  triggerClassName?: string;
  quietIconTrigger?: boolean;
  triggerIcon?: DsIconName | null;
  triggerIconSize?: number;
  triggerText?: string;
  triggerTooltip?: string;
  menuClassName?: string;
  /** A command menu can launch the unchanged picker from a stable opener. */
  anchorElement?: HTMLElement | null;
  hideTrigger?: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSelect: (value: T) => void;
}) {
  const router = useRouter();
  const { canManageStudio, hasLoadedRole } = usePrototypeRole();
  const showConnections = Boolean(stockRowId || stockFrameId) && canManageStudio && hasLoadedRole;
  const actionContext = useMemo<BriskActionContext | undefined>(() => {
    if (!hideTrigger || !anchorElement) return undefined;
    return {
      anchor: anchorElement,
      fallbackFocus: anchorElement,
      // Read the opener's current bounds when the shared menu repositions.
      get x() { return anchorElement.getBoundingClientRect().left; },
      get y() { return anchorElement.getBoundingClientRect().bottom; },
    };
  }, [anchorElement, hideTrigger]);

  if (hideTrigger && !actionContext) return null;

  return <div className="script-media-menu-wrap">
    <BriskSelect<T | "manage-stock-connections">
      mode="action"
      ariaLabel={triggerLabel}
      value=""
      placeholder={triggerLabel}
      clearable={false}
      open={isOpen}
      onOpenChange={onOpenChange}
      actionContext={actionContext}
      options={[
        ...options.map(({ value, label, href, target, rel }) => ({ value, label, href, target, rel })),
        ...(showConnections ? [{ value: "manage-stock-connections" as const, label: "Manage stock connections" }] : []),
      ]}
      onChange={(value) => {
        if (value === "manage-stock-connections" && showConnections) {
          router.push(stockConnectionsHref(window.location, stockRowId, stockFrameId));
          return;
        }
        const option = options.find((candidate) => candidate.value === value);
        if (option && !option.href) onSelect(option.value);
      }}
      actionTrigger={(props) => quietIconTrigger ? (
        <IconButton {...props} aria-label={triggerLabel} tooltip={triggerTooltip} tooltipAlign="start">
          <DsIcon name={triggerIcon ?? "plus"} size={16} />
        </IconButton>
      ) : <button {...props} className={`script-media-add ${triggerClassName}`.trim()} type="button" aria-label={triggerLabel} data-tooltip={triggerTooltip}>
        {triggerIcon ? <DsIcon name={triggerIcon} size={triggerIconSize} /> : null}
        {triggerText ? <span>{triggerText}</span> : null}
      </button>}
    />
  </div>;
}
