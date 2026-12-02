import { Check, Clock, Loader2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/mock-store";
import { approveJoinRequest, rejectJoinRequest } from "@/Office/api/api";
import type { NotificationData } from "./NotificationElement";
import { typeConfig } from "./NotificationElement";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface NotificationDialogProps {
  notification: NotificationData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NotificationDialog({ notification, open, onOpenChange }: NotificationDialogProps) {
  const { setCurrentView, markAsRead, deleteNotification } = useStore();
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);

  function handleAction(viewTarget: string) {
    if (!notification) return;
    markAsRead(notification.id);
    onOpenChange(false);
    setCurrentView(viewTarget as never);
  }

  async function handleJoinDecision(action: "approve" | "reject") {
    if (!notification?.referenceId) return;
    setBusy(action);
    try {
      if (action === "approve") {
        await approveJoinRequest(notification.referenceId);
      } else {
        await rejectJoinRequest(notification.referenceId);
      }
      deleteNotification(notification.id);
      toast.success(action === "approve" ? "تمت الموافقة على الطلب" : "تم رفض الطلب");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر تنفيذ العملية");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {notification && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${typeConfig[notification.type].color}`}
                >
                  {(() => {
                    const Icon = typeConfig[notification.type].icon;
                    return <Icon className="h-5 w-5" />;
                  })()}
                </div>
                <div>
                  <DialogTitle className="text-start">{notification.title}</DialogTitle>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <span>{notification.time}</span>
                  </div>
                </div>
              </div>
            </DialogHeader>

            <DialogDescription className="text-start leading-relaxed">
              {notification.description}
            </DialogDescription>

            {notification.type === "trainee_request" && notification.referenceId && (
              <DialogFooter className="flex-col gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleJoinDecision("reject")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-accent/20 bg-accent/5 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === "reject" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <X className="h-3.5 w-3.5" />
                  )}
                  رفض الطلب
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleJoinDecision("approve")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-accent/20 bg-accent/5 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy === "approve" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  الموافقة على الطلب
                </button>
              </DialogFooter>
            )}

            {notification.actions && notification.actions.length > 0 && (
              <DialogFooter>
                {notification.actions.map((action) => (
                  <Button key={action.label} onClick={() => handleAction(action.viewTarget)}>
                    {action.label}
                  </Button>
                ))}
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
