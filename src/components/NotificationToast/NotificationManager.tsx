
import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import NotificationToast from './NotificationToast';
import { Toast } from './NotificationContext';

interface NotificationManagerProps {
  toasts: Toast[];
  removeToast: (id: string) => void;
}

const NotificationManager: React.FC<NotificationManagerProps> = ({ toasts, removeToast }) => {
  return (
    <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[1000] w-full max-w-sm px-4">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: -50, scale: 0.3 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.2 } }}
            className="mb-4"
          >
            <NotificationToast toast={toast} onClose={() => removeToast(toast.id)} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

export default NotificationManager;
