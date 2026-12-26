/**
 * The bar above the message field while text is selected: bold, italic, list, link. It belongs
 * to the field (inside its box), so on a phone it rides with the field above the keyboard
 * (`useVisibleHeight`), never under it. The buttons keep the focus in the field (`mousedown` is
 * not allowed to take it), so the selection survives a tap.
 */
import { Bold, Italic, Link2, List } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { safeChatHref } from "@/lib/chat-format";
import { m } from "@/paraglide/messages";
import type { FormatKind } from "./use-format-selection";

export type FormatToolbarProps = {
  visible: boolean;
  pressed: Record<FormatKind, boolean>;
  /** Whether the selection can be the label of a link (one line, no "]"). */
  linkable: boolean;
  onFormat: (kind: FormatKind) => void;
  onLink: (url: string) => void;
  /** The link dialog is gone: the focus and the selection go back to the field. */
  onLinkClosed: () => void;
};

const KINDS = [
  { kind: "strong", icon: Bold, label: () => m.chat_format_bold() },
  { kind: "emphasis", icon: Italic, label: () => m.chat_format_italic() },
  { kind: "list", icon: List, label: () => m.chat_format_list() },
] as const;

const buttonClass = "pointer-coarse:size-11";
const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

const LinkDialog = ({
  open,
  onOpenChange,
  onLink,
  onClosed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLink: (url: string) => void;
  onClosed: () => void;
}) => {
  const [url, setUrl] = useState("https://");
  const [invalid, setInvalid] = useState(false);
  const add = () => {
    if (!safeChatHref(url.trim())) return setInvalid(true);
    onLink(url.trim());
    setUrl("https://");
    setInvalid(false);
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m.chat_format_link_title()}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        onClosed();
      }}
    >
      <Label className="text-[14px] font-medium text-fg">
        {m.chat_format_link_url()}
        <Input
          autoFocus
          type="url"
          inputMode="url"
          value={url}
          aria-invalid={invalid}
          onChange={(event) => {
            setUrl(event.target.value);
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
          className="font-normal"
        />
        {invalid ? (
          <span role="alert" className="text-[13px] font-normal text-danger">
            {m.chat_format_link_invalid()}
          </span>
        ) : null}
      </Label>
      <DialogActions>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {m.common_cancel()}
        </Button>
        <Button variant="primary" onClick={add}>
          {m.chat_format_link_add()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export const MessageFormatToolbar = ({
  visible,
  pressed,
  linkable,
  onFormat,
  onLink,
  onLinkClosed,
}: FormatToolbarProps) => {
  const [linkOpen, setLinkOpen] = useState(false);
  return (
    <>
      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        onLink={onLink}
        onClosed={onLinkClosed}
      />
      {visible ? (
        <div
          role="toolbar"
          aria-label={m.chat_format_toolbar()}
          className="absolute bottom-full left-0 z-10 mb-2 flex rounded-lg border border-border bg-bg p-1 shadow-lg md:left-auto md:right-2"
        >
          {KINDS.map(({ kind, icon: Icon, label }) => (
            <Button
              key={kind}
              variant="ghost"
              size="iconSm"
              aria-label={label()}
              aria-pressed={pressed[kind]}
              title={label()}
              className={buttonClass}
              onMouseDown={keepFocus}
              onClick={() => onFormat(kind)}
            >
              <Icon size={16} />
            </Button>
          ))}
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={m.chat_format_link()}
            aria-haspopup="dialog"
            title={m.chat_format_link()}
            disabled={!linkable}
            className={buttonClass}
            onMouseDown={keepFocus}
            onClick={() => setLinkOpen(true)}
          >
            <Link2 size={16} />
          </Button>
        </div>
      ) : null}
    </>
  );
};
