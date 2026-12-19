import { useCallback, useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface UseAccessibleModalOptions {
  isOpen: boolean;
  onClose: () => void;
  canClose?: boolean;
  initialFocusSelector?: string;
}

interface UseAccessibleModalResult<T extends HTMLElement> {
  modalRef: RefObject<T | null>;
  captureTrigger: (element?: HTMLElement | null) => void;
  clearTrigger: () => void;
}

export function useAccessibleModal<T extends HTMLElement = HTMLElement>({
  isOpen,
  onClose,
  canClose = true,
  initialFocusSelector,
}: UseAccessibleModalOptions): UseAccessibleModalResult<T> {
  const modalRef = useRef<T | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);

  useEffect(() => {
    onCloseRef.current = onClose;
    canCloseRef.current = canClose;
  }, [onClose, canClose]);

  const captureTrigger = useCallback((element?: HTMLElement | null) => {
    if (element instanceof HTMLElement) {
      triggerRef.current = element;
      return;
    }
    triggerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }, []);

  const clearTrigger = useCallback(() => {
    triggerRef.current = null;
  }, []);

  // Move focus inside on open and restore focus to the captured trigger on close.
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      const modal = modalRef.current;
      if (!modal) return;

      const preferred = initialFocusSelector
        ? modal.querySelector<HTMLElement>(initialFocusSelector)
        : null;
      const fallback = modal.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (preferred ?? fallback ?? modal).focus();
      return;
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const trigger = triggerRef.current;
      triggerRef.current = null;
      if (trigger && trigger.isConnected) {
        trigger.focus();
      }
    }
  }, [isOpen, initialFocusSelector]);

  // Handle Escape dismissal and Tab / Shift+Tab focus trapping while open.
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (canCloseRef.current) {
          onCloseRef.current();
        }
        return;
      }

      if (event.key !== 'Tab') return;
      const modal = modalRef.current;
      if (!modal) return;

      const focusables = Array.from(
        modal.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((element) => element.getClientRects().length > 0);

      if (focusables.length === 0) {
        event.preventDefault();
        modal.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (!modal.contains(active) || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!modal.contains(active) || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return { modalRef, captureTrigger, clearTrigger };
}
