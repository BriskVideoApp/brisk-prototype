import { Fragment, type ComponentPropsWithRef, type ReactNode } from "react";
import { DsIcon, type DsIconName } from "@/components/video-review/DsIcon";

export type SelectionToolbarTrigger = (props?: ComponentPropsWithRef<"button">) => ReactNode;

export type FloatingSelectionToolbarState = {
  visible: boolean;
  x: number;
  y: number;
};

export type FloatingSelectionToolbarAction = {
  id: string;
  label: string;
  icon?: DsIconName;
  symbol?: string;
  showLabel?: boolean;
  disabled?: boolean;
} & ({ onSelect: () => void; render?: never } | { render: (trigger: SelectionToolbarTrigger) => ReactNode; onSelect?: never });

export function FloatingSelectionToolbar({
  actions,
  ariaLabel = "Selection actions",
  state,
}: {
  actions: FloatingSelectionToolbarAction[];
  ariaLabel?: string;
  state: FloatingSelectionToolbarState;
}) {
  if (!state.visible) {
    return null;
  }

  return (
    <div
      className="script-floating-toolbar"
      style={{ left: state.x, top: state.y }}
      aria-label={ariaLabel}
    >
      {actions.map((action) => {
        const trigger: SelectionToolbarTrigger = (props = {}) => <button
          {...props}
          className={`script-selection-toolbar-button label-xs-semibold ${action.showLabel ? "with-label" : "icon-only"}`}
          data-tooltip={action.showLabel ? undefined : action.label}
          disabled={action.disabled}
          type="button"
          aria-label={action.label}
          onMouseDown={(event) => event.preventDefault()}
          onClick={props.onClick ?? action.onSelect}
        >
          {action.symbol ? <span aria-hidden="true">{action.symbol}</span> : null}
          {action.icon ? <DsIcon name={action.icon} size={14} /> : null}
          {action.showLabel ? action.label : null}
        </button>;
        return <Fragment key={action.id}>{action.render ? action.render(trigger) : trigger()}</Fragment>;
      })}
    </div>
  );
}
