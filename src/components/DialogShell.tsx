import { useEffect, useId, useRef, type KeyboardEventHandler, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { attachDialogBehaviors, closeTopLayer, openModalDialog } from '../utils/webPlatform';

interface DialogShellProps {
  title: string;
  eyebrow?: ReactNode;
  headerActions?: (close: () => void) => ReactNode;
  className: string;
  dismiss?: 'any' | 'closerequest';
  allowDismiss?: () => boolean;
  initialFocus?: 'close' | 'content';
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}

export function DialogShell({ title, eyebrow, headerActions, className, dismiss = 'any', allowDismiss, initialFocus = 'close', onKeyDown, onClose, children }: DialogShellProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);

  const allowRef = useRef(allowDismiss);
  useEffect(() => { allowRef.current = allowDismiss; }, [allowDismiss]);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const detach = attachDialogBehaviors(dialog, { onClose: () => onCloseRef.current(), allowDismiss: () => allowRef.current?.() !== false });
    openModalDialog(dialog);
    return detach;
  }, []);

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && !dialog.hasAttribute('data-closing') && allowRef.current?.() !== false) void closeTopLayer(dialog);
  };

  return (
    <dialog className={`dialog ${className}`} ref={dialogRef} aria-labelledby={headingId} closedby={dismiss} onKeyDown={onKeyDown}>
      <header className="dialog-header">
        <div>
          {eyebrow && <div className="eyebrow dialog-eyebrow">{eyebrow}</div>}
          <h1 id={headingId}>{title}</h1>
        </div>
        <div className="dialog-header-actions">
          {headerActions?.(close)}
          <button type="button" className="icon-button dialog-close" aria-label="关闭" onClick={close} data-initial-focus={initialFocus === 'close' ? '' : undefined}><X size={19} /></button>
        </div>
      </header>
      {children(close)}
    </dialog>
  );
}
