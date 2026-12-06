import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { fileIcon, ideIcon } from "./ideIcons";

/** A 16px IDE icon by name (see icons/). */
export function Ico({ name, className }: { name: string; className?: string }) {
  return <img src={ideIcon(name)} alt="" draggable={false} className={cn("ide-ico", className)} />;
}

export function FileIco({ path, className }: { path: string; className?: string }) {
  return <img src={fileIcon(path)} alt="" draggable={false} className={cn("ide-ico", className)} />;
}

/** Square toolbar action, 26px — the IDE's ActionButton. */
export function ToolButton({
  icon,
  title,
  onClick,
  active,
  disabled,
  children,
}: {
  icon?: string;
  title: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-[26px] min-w-[26px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md px-[5px]",
        "transition-colors duration-100 disabled:cursor-default disabled:opacity-35",
        active ? "bg-(--ide-pressed)" : "hover:bg-(--ide-hover-strong) active:bg-(--ide-pressed)",
      )}
    >
      {icon && <Ico name={icon} />}
      {children}
    </button>
  );
}

/** Tool-window stripe button on the frame, 32px. */
export function StripeButton({
  icon,
  title,
  active,
  onClick,
}: {
  icon: string;
  title: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "grid size-8 cursor-pointer place-items-center rounded-lg transition-colors duration-100",
        active ? "bg-(--ide-pressed)" : "hover:bg-(--ide-hover-strong)",
      )}
    >
      <Ico name={icon} className="size-[18px]!" />
    </button>
  );
}

/** IntelliJ button: outlined by default, solid blue for the default action. */
export function IdeButton({
  primary,
  disabled,
  onClick,
  title,
  children,
  className,
}: {
  primary?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 whitespace-nowrap",
        "transition-colors duration-100 disabled:cursor-default",
        primary
          ? "border-(--ide-accent) bg-(--ide-accent) text-white hover:bg-(--ide-accent-hover) disabled:border-(--ide-control-border) disabled:bg-transparent disabled:text-(--ide-fg-faint)"
          : "border-(--ide-control-border) text-(--ide-fg) hover:bg-(--ide-hover) disabled:text-(--ide-fg-faint)",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Tool-window title row: name on the left, actions on the right. */
export function ToolHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 pr-2 pl-4">
      <div className="min-w-0 flex-1 truncate font-semibold">{title}</div>
      {children}
    </div>
  );
}

export interface EditorTab {
  key: string;
  path: string;
  label: string;
  /** Name colour, by VCS status — same as the IDE. */
  tone?: string;
  /** Small prefix for diff tabs, e.g. "Diff:". */
  kind?: string;
  italic?: boolean;
}

export function EditorTabs({
  tabs,
  active,
  onSelect,
  onClose,
  right,
}: {
  tabs: EditorTab[];
  active: string | null;
  onSelect: (key: string) => void;
  onClose: (key: string) => void;
  right?: ReactNode;
}) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-(--ide-frame) px-1.5">
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((t) => {
          const on = t.key === active;
          return (
            <div
              key={t.key}
              role="tab"
              aria-selected={on}
              title={t.path}
              onClick={() => onSelect(t.key)}
              onAuxClick={(e) => e.button === 1 && onClose(t.key)}
              className={cn(
                "group flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border pr-1 pl-2.5",
                on
                  ? "border-[#2e4d89] bg-(--ide-select-soft)"
                  : "border-transparent hover:bg-(--ide-hover-strong)",
              )}
            >
              <FileIco path={t.path} />
              {t.kind && <span className="text-(--ide-fg-muted)">{t.kind}</span>}
              <span
                className={cn("max-w-56 truncate", t.italic && "italic")}
                style={{ color: t.tone ?? "var(--ide-fg)" }}
              >
                {t.label}
              </span>
              <button
                type="button"
                aria-label={`Close ${t.label}`}
                title="Close (middle-click)"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(t.key);
                }}
                className={cn(
                  "grid size-[18px] cursor-pointer place-items-center rounded hover:bg-(--ide-pressed)",
                  on ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                )}
              >
                <Ico name="closeSmall" />
              </button>
            </div>
          );
        })}
      </div>
      {right && <div className="flex shrink-0 items-center gap-0.5">{right}</div>}
    </div>
  );
}

/** Bottom-right notification balloon. */
export function Balloon({
  tone,
  text,
  onClose,
}: {
  tone: "ok" | "err";
  text: string;
  onClose: () => void;
}) {
  return (
    <div
      role="status"
      className="pointer-events-auto flex max-w-[26rem] items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-[0_8px_24px_rgb(0_0_0/45%)]"
      style={{
        background: tone === "ok" ? "#33353b" : "#56272b",
        borderColor: tone === "ok" ? "#33353b" : "#80383e",
      }}
    >
      <span
        className="mt-[3px] size-2.5 shrink-0 rounded-full"
        style={{ background: tone === "ok" ? "var(--ide-ok)" : "var(--ide-err)" }}
      />
      <p className="line-clamp-6 min-w-0 flex-1 break-words whitespace-pre-wrap text-[#d1d3d9]">
        {text}
      </p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onClose}
        className="-mt-0.5 -mr-1 grid size-5 shrink-0 cursor-pointer place-items-center rounded hover:bg-(--ide-hover-strong)"
      >
        <Ico name="closeSmall" />
      </button>
    </div>
  );
}

/**
 * Porcelain status → the colour the IDE paints the file name. Two columns
 * ("MM", " M", "??"); the first non-blank one tells the story.
 */
export function statusTone(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const c = raw.replace(/ /g, "")[0];
  if (!c) return undefined;
  if (c === "?") return "var(--ide-unversioned)";
  if (c === "A" || c === "C") return "var(--ide-added)";
  if (c === "D") return "var(--ide-deleted)";
  if (c === "U") return "var(--ide-conflict)";
  return "var(--ide-modified)";
}
