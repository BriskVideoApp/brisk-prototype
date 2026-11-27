import { IconButton } from "../../../Brisk DS/src/app/components/IconButton";
import { DsIcon } from "@/components/video-review/DsIcon";

export function AskBriskSendButton({ disabled, busy, onClick }: { disabled: boolean; busy: boolean; onClick: () => void }) {
  return <IconButton variant="primary" shape="circle" aria-label="Send message" tooltipAlign="end"
    aria-busy={busy || undefined} className="ask-brisk-send" disabled={disabled || busy} onClick={onClick}>
    <DsIcon name="arrow-right" size={16} />
  </IconButton>;
}
