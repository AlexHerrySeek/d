"use client";

import * as React from "react";
import { CircleCheck, CircleX, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastVariant = "default" | "success" | "destructive" | "warning" | "info";

type Toast = {
  id: string;
  title?: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
};

type ToastContextValue = {
  toasts: Toast[];
  toast: (input: Omit<Toast, "id">) => string;
  dismiss: (id: string) => void;
};

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([]);

  const dismiss = React.useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const toast = React.useCallback((input: Omit<Toast, "id">) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setToasts((current) => [...current.slice(-4), { ...input, id }]);
    if (input.duration !== 0) {
      window.setTimeout(() => dismiss(id), input.duration ?? 4500);
    }
    return id;
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ toasts, toast, dismiss }}>
      {children}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}

const icons: Record<ToastVariant, React.ReactNode> = {
  default: <Info className="h-4 w-4" />,
  success: <CircleCheck className="h-4 w-4 text-emerald-400" />,
  destructive: <CircleX className="h-4 w-4 text-red-400" />,
  warning: <TriangleAlert className="h-4 w-4 text-amber-400" />,
  info: <Info className="h-4 w-4 text-sky-400" />,
};

export function Toaster() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.variant === "destructive" ? "alert" : "status"}
          className="pointer-events-auto flex items-start gap-3 rounded-xl border bg-popover/95 p-4 shadow-lg backdrop-blur transition-colors"
        >
          <span className="mt-0.5 shrink-0">{icons[toast.variant ?? "default"]}</span>
          <div className="min-w-0 flex-1">
            {toast.title ? <p className="text-sm font-semibold">{toast.title}</p> : null}
            {toast.description ? <p className="mt-1 text-sm text-muted-foreground">{toast.description}</p> : null}
          </div>
          <button onClick={() => dismiss(toast.id)} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Dismiss notification">
            <XIcon />
          </button>
        </div>
      ))}
    </div>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}
