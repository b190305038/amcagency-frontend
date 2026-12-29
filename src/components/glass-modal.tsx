import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function GlassModal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  const sizes = {
    sm: "max-w-sm",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      {/* Backdrop with frosted gradient */}
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-[oklch(0.17_0.05_260/0.55)] backdrop-blur-md"
      />

      {/* Glass card — centered dialog on desktop, bottom sheet on phones */}
      <div
        className={`relative w-full ${sizes[size]} max-h-[92vh] overflow-hidden rounded-t-3xl border border-white/30 bg-white/60 shadow-2xl backdrop-blur-2xl animate-in slide-in-from-bottom-4 duration-300 sm:max-h-none sm:rounded-2xl sm:zoom-in-95 sm:slide-in-from-bottom-2`}
        style={{
          background:
            "linear-gradient(135deg, oklch(1 0 0 / 0.75), oklch(0.95 0.03 235 / 0.55))",
          boxShadow:
            "0 25px 50px -12px oklch(0.22 0.1 258 / 0.45), inset 0 1px 0 oklch(1 0 0 / 0.6)",
        }}
      >
        {/* Decorative gradient orbs */}
        <div className="pointer-events-none absolute -top-20 -right-20 h-48 w-48 rounded-full bg-[oklch(0.7_0.15_210/0.35)] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 h-48 w-48 rounded-full bg-[oklch(0.55_0.18_260/0.25)] blur-3xl" />

        {/* Drag handle (mobile only) */}
        <div className="relative flex justify-center pt-2.5 sm:hidden">
          <span className="h-1.5 w-10 rounded-full bg-foreground/20" />
        </div>

        <div className="relative">
          <div className="flex items-start justify-between gap-4 border-b border-white/40 px-6 py-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground">{title}</h2>
              {description && (
                <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-white/50 hover:text-foreground"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[62vh] overflow-y-auto px-6 py-5 sm:max-h-[70vh]">{children}</div>

          {footer && (
            <div className="flex items-center justify-end gap-2 border-t border-white/40 bg-white/30 px-6 py-3 pb-safe sm:pb-3">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title = "Are you sure?",
  description = "This action cannot be undone.",
  confirmLabel = "Delete",
  destructive = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
}) {
  return (
    <GlassModal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <button
            onClick={onClose}
            className="rounded-md border border-input bg-white/70 px-3 py-1.5 text-sm hover:bg-white"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={
              "rounded-md px-3 py-1.5 text-sm font-medium text-white " +
              (destructive
                ? "bg-destructive hover:opacity-90"
                : "bg-primary hover:opacity-90")
            }
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{description}</p>
    </GlassModal>
  );
}
