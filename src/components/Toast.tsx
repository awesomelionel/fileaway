"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type ToastAction = {
  label: string;
  onClick: () => void;
};

type ToastItem = {
  id: number;
  message: string;
  tone: "default" | "error";
  action?: ToastAction;
};

type ToastContextValue = {
  show: (message: string, options?: { tone?: "default" | "error"; action?: ToastAction }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (message: string, options?: { tone?: "default" | "error"; action?: ToastAction }) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((current) => [
        ...current,
        { id, message, tone: options?.tone ?? "default", action: options?.action },
      ]);
      window.setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-fa-soft ${
              toast.tone === "error"
                ? "border-fa-danger/30 bg-fa-danger-soft text-fa-danger"
                : "border-fa-border bg-fa-surface text-fa-primary"
            }`}
          >
            <p className="min-w-0">{toast.message}</p>
            <div className="flex shrink-0 items-center gap-2">
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    dismiss(toast.id);
                  }}
                  className="rounded-md px-2 py-1 text-xs font-semibold text-fa-accent hover:bg-fa-accent-soft"
                >
                  {toast.action.label}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="rounded-md px-2 py-1 text-xs text-fa-muted hover:text-fa-primary"
                aria-label="Dismiss"
              >
                Close
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      show: () => undefined,
    };
  }
  return ctx;
}
