
import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, XCircle, AlertCircle, X } from 'lucide-react';
import { Toast } from './NotificationContext';

interface NotificationToastProps {
  toast: Toast;
  onClose: () => void;
}

const icons = {
  success: <CheckCircle2 className="h-6 w-6 text-success" />,
  error: <XCircle className="h-6 w-6 text-destructive" />,
  info: <AlertCircle className="h-6 w-6 text-primary" />,
};

const toastColors = {
  success: 'border-success/50',
  error: 'border-destructive/50',
  info: 'border-primary/50',
};

const NotificationToast: React.FC<NotificationToastProps> = ({ toast, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, toast.duration || 5000);

    return () => clearTimeout(timer);
  }, [toast, onClose]);

  return (
    <motion.div
        className={`relative w-full rounded-lg shadow-lg overflow-hidden border ${toastColors[toast.type]} bg-card backdrop-blur-md`}
    >
      <div className="p-4 flex items-start gap-4">
        <div className="flex-shrink-0">
            {icons[toast.type]}
        </div>
        <div className="flex-grow">
          <h3 className="font-bold text-foreground">{toast.title}</h3>
          <p className="text-sm text-muted-foreground mt-1">{toast.message}</p>
        </div>
        <div className="flex-shrink-0">
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-transform duration-200 hover:scale-125">
            <X className="h-6 w-6" />
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default NotificationToast;
