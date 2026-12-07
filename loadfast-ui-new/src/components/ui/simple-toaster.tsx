import * as React from "react";
import { X } from "lucide-react";
import { useToast } from "./use-toast";

// Minimal renderer for toasts created with useToast(). The app used toast()
// in many places but never rendered them, so messages were invisible.
export function SimpleToaster() {
  const { toasts, dismiss } = useToast();
  const visible = toasts.filter((t) => t.open !== false);

  React.useEffect(() => {
    const timers = visible.map((t) => setTimeout(() => dismiss(t.id), 8000));
    return () => timers.forEach(clearTimeout);
  }, [visible.map((t) => t.id).join(",")]);

  if (visible.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm">
      {visible.map((t) => (
        <div
          key={t.id}
          role="status"
          className={
            "rounded-lg shadow-lg px-4 py-3 text-sm border flex gap-3 items-start " +
            (t.variant === "destructive"
              ? "bg-red-50 border-red-200 text-red-800 dark:bg-red-900/60 dark:border-red-800 dark:text-red-100"
              : "bg-white border-gray-200 text-gray-800 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100")
          }
        >
          <div className="flex-1 min-w-0 break-words">
            {t.title && <div className="font-medium">{t.title}</div>}
            {t.description && <div className="mt-0.5 opacity-90">{t.description}</div>}
          </div>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
