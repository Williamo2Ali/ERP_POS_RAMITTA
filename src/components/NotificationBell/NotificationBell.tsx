import { Bell, CheckCheck, List } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/mock-store";
import type { NotificationData } from "./NotificationElement";
import { NotificationDialog } from "./NotificationDialog";
import { NotificationElement } from "./NotificationElement";

export function NotificationBell() {
  const {
    notifications,
    markAllAsRead,
    markAsRead,
    selectedNotification,
    setSelectedNotification,
    setCurrentView,
    setSelectedCaseId,
    setSelectedAppointmentId,
    cases,
  } = useStore();
  const [showNotifications, setShowNotifications] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (!showNotifications) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowNotifications(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showNotifications]);

  function handleNotificationClick(notification: NotificationData) {
    setShowNotifications(false);
    markAsRead(notification.id);

    if (notification.type === "system") {
      setSelectedNotification(notification);
      setDialogOpen(true);
      return;
    }

    if (notification.type === "subscription") {
      setSelectedNotification(notification);
      setDialogOpen(true);
      return;
    }

    if (notification.type === "training_ends") {
      setCurrentView("plan-change");
      return;
    }

    if (
      (notification.type === "case" || notification.type === "session") &&
      notification.referenceId
    ) {
      const found = cases.find((c) => c.id === notification.referenceId);
      if (found) {
        setSelectedCaseId(found.id);
        setCurrentView("case-detail");
        return;
      }
    }

    if (notification.type === "appointment" && notification.referenceId) {
      setSelectedAppointmentId(notification.referenceId);
      setCurrentView("appointment-detail");
      return;
    }

    setSelectedNotification(notification);
    setDialogOpen(true);
  }

  return (
    <>
      <div ref={dropdownRef} className="relative">
        <button
          type="button"
          aria-label="الإشعارات"
          onClick={() => setShowNotifications((v) => !v)}
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 left-1.5 flex h-4 w-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
              {unreadCount}
            </span>
          )}
        </button>

        {showNotifications && (
          <div className="absolute left-0 top-full z-50 mt-2 w-[calc(100vw-2rem)] sm:w-96 rounded-2xl bg-card shadow-elegant ring-1 ring-border/60">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h3 className="text-sm font-bold text-foreground">الإشعارات</h3>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary transition-colors hover:text-primary/80"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  تحديد الكل كمقروء
                </button>
              )}
              {unreadCount === 0 && (
                <span className="text-[11px] text-muted-foreground">لا شيء جديد</span>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {notifications.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">لا توجد إشعارات</p>
              ) : (
                notifications.map((n) => (
                  <NotificationElement
                    key={n.id}
                    notification={n}
                    onClick={handleNotificationClick}
                  />
                ))
              )}
            </div>
            {notifications.length > 0 && (
              <div className="border-t border-border px-2 py-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(false);
                    setCurrentView("notifications");
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium text-primary transition-colors hover:bg-muted/50"
                >
                  <List className="h-4 w-4" />
                  عرض الكل
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <NotificationDialog
        notification={selectedNotification}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </>
  );
}
