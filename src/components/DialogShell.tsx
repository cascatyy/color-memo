import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { attachDialogBehaviors, closeTopLayer, openModalDialog } from '../utils/webPlatform';

interface DialogShellProps {
  title: string;
  eyebrow?: ReactNode;
  className: string;
  dismiss?: 'any' | 'closerequest';
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}

export function DialogShell({ title, eyebrow, className, dismiss = 'any', onClose, children }: DialogShellProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const detach = attachDialogBehaviors(dialog, { onClose: () => onCloseRef.current() });
    openModalDialog(dialog);
    return detach;
  }, []);

  const close = () => { if (dialogRef.current) void closeTopLayer(dialogRef.current); };

  return (
    <dialog className={`dialog ${className}`} ref={dialogRef} aria-labelledby={headingId} closedby={dismiss}>
      <header className="dialog-header">
        <div>
          {eyebrow && <div className="eyebrow dialog-eyebrow">{eyebrow}</div>}
          <h1 id={headingId}>{title}</h1>
        </div>
        <button type="button" className="icon-button dialog-close" aria-label="关闭" onClick={close} data-initial-focus><X size={19} /></button>
      </header>
      {children(close)}
    </dialog>
  );
}
