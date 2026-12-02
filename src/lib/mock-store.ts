import { create } from 'zustand';
import {
  defaultNotifications,
  type NotificationData,
} from '@/components/NotificationBell/NotificationElement';

/** الوجهة التي تُفتح عند النقر على الإشعار — تُستبدل بالراوتر الفعلي لاحقاً */
export type ViewType = string;

interface CaseItem {
  id: string;
}

interface MockStore {
  notifications: NotificationData[];
  cases: CaseItem[];
  selectedNotification: NotificationData | null;
  currentView: ViewType;
  selectedCaseId: string | null;
  selectedAppointmentId: string | null;
  setSelectedNotification: (n: NotificationData | null) => void;
  setCurrentView: (v: ViewType) => void;
  setSelectedCaseId: (id: string) => void;
  setSelectedAppointmentId: (id: string) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
}

export const useStore = create<MockStore>((set) => ({
  notifications: defaultNotifications,
  cases: [{ id: 'case-203' }],
  selectedNotification: null,
  currentView: 'notifications',
  selectedCaseId: null,
  selectedAppointmentId: null,
  setSelectedNotification: (n) => set({ selectedNotification: n }),
  setCurrentView: (v) => set({ currentView: v }),
  setSelectedCaseId: (id) => set({ selectedCaseId: id }),
  setSelectedAppointmentId: (id) => set({ selectedAppointmentId: id }),
  markAsRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    })),
  markAllAsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
    })),
  deleteNotification: (id) =>
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
}));