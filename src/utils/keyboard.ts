import { useCallback, useEffect, useRef, useState } from 'react';

const ENTER_AS_TAB_STORAGE_KEY = 'erp_kbd_enter_as_tab';
const PREF_EVENT = 'erp:kbd-pref-change';
const VIEW_ACTION_EVENT = 'erp:kbd-view-action';

export type KbdViewAction = 'create' | 'focus-search' | 'print';

export function getEnterAsTabEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(ENTER_AS_TAB_STORAGE_KEY);
    if (raw === null) return true; // Tally mode ON by default
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setEnterAsTabEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ENTER_AS_TAB_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent<boolean>(PREF_EVENT, { detail: enabled }));
}

export function useEnterAsTabPreference(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => getEnterAsTabEnabled());

  useEffect(() => {
    const onPrefChange = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setEnabled(detail);
      } else {
        setEnabled(getEnterAsTabEnabled());
      }
    };
    window.addEventListener(PREF_EVENT, onPrefChange);
    return () => window.removeEventListener(PREF_EVENT, onPrefChange);
  }, []);

  const update = useCallback((next: boolean) => {
    setEnabled(next);
    setEnterAsTabEnabled(next);
  }, []);

  return [enabled, update];
}

/**
 * Dispatches a contextual keyboard action to the active view.
 * Returns true if a view claimed and handled the action (via preventDefault).
 */
export function dispatchKbdViewAction(action: KbdViewAction): boolean {
  const evt = new CustomEvent<KbdViewAction>(VIEW_ACTION_EVENT, {
    detail: action,
    cancelable: true,
  });
  window.dispatchEvent(evt);
  return evt.defaultPrevented;
}

/**
 * Subscribes the currently mounted view to a global contextual keyboard action
 * (e.g., Alt+C -> 'create', '/' -> 'focus-search', Alt+P -> 'print').
 */
export function useKbdViewAction(
  action: KbdViewAction,
  handler: () => void,
  enabled = true
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;
    const listener = (e: Event) => {
      const custom = e as CustomEvent<KbdViewAction>;
      if (custom.detail !== action) return;
      if (custom.defaultPrevented) return;
      custom.preventDefault();
      handlerRef.current();
    };
    window.addEventListener(VIEW_ACTION_EVENT, listener);
    return () => window.removeEventListener(VIEW_ACTION_EVENT, listener);
  }, [action, enabled]);
}

export function isEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

export function isElementVisible(el: HTMLElement): boolean {
  if (el.hidden) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}

export function safeFocusAndSelect(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.focus();
  try {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } catch {
    // Ignore scroll errors
  }
  if (el instanceof HTMLInputElement) {
    const selectable =
      el.type === 'text' ||
      el.type === 'number' ||
      el.type === 'search' ||
      el.type === 'tel' ||
      el.type === 'email' ||
      el.type === 'url' ||
      el.type === '';
    if (selectable && el.value.length > 0) {
      try {
        el.select();
      } catch {
        // Some browsers disallow select() on certain input types
      }
    }
  }
}

const FOCUSABLE_FORM_SELECTOR = [
  'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([disabled]):not([readonly])',
  'select:not([disabled])',
  'textarea:not([disabled]):not([readonly])',
  'button[type="submit"]:not([disabled])',
].join(', ');

export function getFormFocusables(form: HTMLElement): HTMLElement[] {
  const nodes = Array.from(
    form.querySelectorAll<HTMLElement>(FOCUSABLE_FORM_SELECTOR)
  );
  return nodes.filter((el) => {
    if (el.tabIndex < 0) return false;
    if (el.dataset.kbdSkip === 'true') return false;
    return isElementVisible(el);
  });
}

function findActiveDataForm(target: HTMLElement | null): HTMLFormElement | null {
  if (target) {
    const closest = target.closest('form');
    if (
      closest instanceof HTMLFormElement &&
      closest.dataset.kbdNoSubmit !== 'true' &&
      isElementVisible(closest)
    ) {
      return closest;
    }
  }

  // Fallback: pick topmost visible form inside a dialog or marked with data-kbd-form
  const candidates = Array.from(
    document.querySelectorAll<HTMLFormElement>(
      '[role="dialog"] form:not([data-kbd-no-submit="true"]), form[data-kbd-form="true"]:not([data-kbd-no-submit="true"])'
    )
  ).filter((f) => isElementVisible(f));

  if (candidates.length > 0) {
    return candidates[candidates.length - 1];
  }
  return null;
}

export function submitFormWithFocusValidation(form: HTMLFormElement): void {
  const invalid = form.querySelector<HTMLElement>(':invalid');
  if (invalid && isElementVisible(invalid)) {
    safeFocusAndSelect(invalid);
    form.reportValidity();
    return;
  }
  if (typeof form.requestSubmit === 'function') {
    form.requestSubmit();
  } else {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }
}

/**
 * Mounts once at the application root to deliver uniform Tally-style data-entry
 * ergonomics across every <form> in the ERP:
 *  - Enter -> move to next visible input/select (auto-select value)
 *  - Shift+Enter -> move to previous visible input/select
 *  - Enter on [data-kbd-row-last="true"] in last [data-kbd-grid-row] -> triggers erp:kbd-add-row
 *  - Alt+ArrowUp / Alt+ArrowDown inside [data-kbd-col] -> jump vertically across grid rows
 *  - Alt+L inside [data-kbd-grid] / form -> triggers erp:kbd-add-row
 *  - Alt+Backspace / Alt+Delete inside [data-kbd-grid-row] -> triggers erp:kbd-remove-row
 *  - Alt+C inside [data-kbd-quick-add] -> triggers erp:kbd-quick-add
 *  - Ctrl+A / Ctrl+S inside or over any active data-entry form -> Accept / Save form
 */
export function useGlobalTallyFormController(enabled = true): void {
  const [enterAsTab] = useEnterAsTabPreference();

  useEffect(() => {
    if (!enabled) return;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const key = e.key;
      const lower = key.toLowerCase();

      // 1. Ctrl+A (Tally Accept/Save) or Ctrl+S / Cmd+S -> submit active data-entry form
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (lower === 'a' || lower === 's')) {
        const activeForm = findActiveDataForm(target);
        if (activeForm) {
          // Only hijack Ctrl+A if a data-entry form is actually open/focused
          e.preventDefault();
          e.stopPropagation();
          submitFormWithFocusValidation(activeForm);
          return;
        }
        return;
      }

      // 2. Alt+C inside a contextual quick-add zone (e.g., Party/Item/Transport inside New Order)
      if (e.altKey && !e.ctrlKey && !e.metaKey && lower === 'c' && target) {
        const zone = target.closest<HTMLElement>('[data-kbd-quick-add]');
        if (zone && zone.dataset.kbdQuickAdd) {
          const evt = new CustomEvent<string>('erp:kbd-quick-add', {
            detail: zone.dataset.kbdQuickAdd,
            bubbles: true,
            cancelable: true,
          });
          zone.dispatchEvent(evt);
          if (evt.defaultPrevented) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
      }

      // 3. Alt+L -> Append a new line-item row in active form
      if (e.altKey && !e.ctrlKey && !e.metaKey && lower === 'l') {
        const activeForm = findActiveDataForm(target);
        if (activeForm) {
          const evt = new CustomEvent('erp:kbd-add-row', {
            bubbles: true,
            cancelable: true,
          });
          activeForm.dispatchEvent(evt);
          if (evt.defaultPrevented) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
      }

      // 4. Alt+Backspace / Alt+Delete -> Remove active line-item row
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (key === 'Backspace' || key === 'Delete') &&
        target
      ) {
        const row = target.closest<HTMLElement>('[data-kbd-grid-row]');
        if (row && row.dataset.kbdRowIndex !== undefined) {
          const rowIndex = Number(row.dataset.kbdRowIndex);
          if (!Number.isNaN(rowIndex)) {
            const evt = new CustomEvent<{ rowIndex: number }>('erp:kbd-remove-row', {
              detail: { rowIndex },
              bubbles: true,
              cancelable: true,
            });
            row.dispatchEvent(evt);
            if (evt.defaultPrevented) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
          }
        }
      }

      // 5. Alt+ArrowUp / Alt+ArrowDown -> Vertical column jump inside line-item grids
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (key === 'ArrowUp' || key === 'ArrowDown') &&
        target
      ) {
        const col = target.dataset.kbdCol;
        const row = target.closest<HTMLElement>('[data-kbd-grid-row]');
        const grid = target.closest<HTMLElement>('[data-kbd-grid]');
        if (col && row && grid) {
          const visibleRows = Array.from(
            grid.querySelectorAll<HTMLElement>('[data-kbd-grid-row]')
          ).filter((r) => isElementVisible(r));
          const currentIdx = visibleRows.indexOf(row);
          if (currentIdx !== -1) {
            const nextIdx = key === 'ArrowDown' ? currentIdx + 1 : currentIdx - 1;
            const nextRow = visibleRows[nextIdx];
            if (nextRow) {
              const targetCell = nextRow.querySelector<HTMLElement>(
                `[data-kbd-col="${col}"]`
              );
              if (targetCell && isElementVisible(targetCell)) {
                e.preventDefault();
                e.stopPropagation();
                safeFocusAndSelect(targetCell);
                return;
              }
            }
          }
        }
      }

      // 6. Tally Enter-as-Tab progression inside forms
      if (
        enterAsTab &&
        key === 'Enter' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        target
      ) {
        if (target.dataset.kbdIgnoreEnter === 'true') return;
        if (target.closest('[data-kbd-ignore-enter="true"]')) return;

        const tag = target.tagName;
        const isInput = tag === 'INPUT';
        const isSelect = tag === 'SELECT';
        const isTextarea = tag === 'TEXTAREA';

        if (!isInput && !isSelect && !isTextarea) return;

        if (isInput) {
          const inputType = (target as HTMLInputElement).type;
          if (
            inputType === 'submit' ||
            inputType === 'button' ||
            inputType === 'reset' ||
            inputType === 'file' ||
            inputType === 'search'
          ) {
            return;
          }
        }

        // For textareas: Shift+Enter inserts a newline unless marked single-line;
        // if marked multiline, leave plain Enter for newlines.
        if (isTextarea) {
          if (target.dataset.kbdMultiline === 'true' || e.shiftKey) {
            return;
          }
        }

        const form = target.closest('form');
        if (!form || form.dataset.kbdNoEnterNav === 'true') return;

        // Special case: Enter on last cell of the last row of a line-item grid -> auto-add new row
        if (!e.shiftKey && target.dataset.kbdRowLast === 'true') {
          const row = target.closest<HTMLElement>('[data-kbd-grid-row]');
          const grid = target.closest<HTMLElement>('[data-kbd-grid]');
          if (row && grid) {
            const visibleRows = Array.from(
              grid.querySelectorAll<HTMLElement>('[data-kbd-grid-row]')
            ).filter((r) => isElementVisible(r));
            const isLastRow = visibleRows[visibleRows.length - 1] === row;
            if (isLastRow) {
              const evt = new CustomEvent('erp:kbd-add-row', {
                bubbles: true,
                cancelable: true,
              });
              grid.dispatchEvent(evt);
              if (evt.defaultPrevented) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
            }
          }
        }

        const focusables = getFormFocusables(form);
        const currentIndex = focusables.indexOf(target);
        if (currentIndex === -1) return;

        const nextIndex = e.shiftKey ? currentIndex - 1 : currentIndex + 1;
        const nextEl = focusables[nextIndex];
        if (nextEl) {
          e.preventDefault();
          e.stopPropagation();
          safeFocusAndSelect(nextEl);
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [enabled, enterAsTab]);
}

/**
 * Helper to focus the first editable input/select of a newly appended line-item row
 * inside a grid container after React commits the DOM update.
 */
export function focusGridRowFirstField(
  container: HTMLElement | null,
  rowIndex: number
): void {
  if (!container) return;
  window.requestAnimationFrame(() => {
    const visibleRows = Array.from(
      container.querySelectorAll<HTMLElement>(
        `[data-kbd-grid-row][data-kbd-row-index="${rowIndex}"]`
      )
    ).filter((r) => isElementVisible(r));
    const targetRow = visibleRows[0];
    if (!targetRow) return;
    const firstField = targetRow.querySelector<HTMLElement>(
      'select:not([disabled]), input:not([type="hidden"]):not([disabled])'
    );
    safeFocusAndSelect(firstField);
  });
}

export interface UseKeyboardTableNavOptions {
  rowCount: number;
  enabled?: boolean;
  onOpen?: (index: number) => void;
  onEdit?: (index: number) => void;
  onPrint?: (index: number) => void;
}

/**
 * Universal Arrow-Key + Enter/E/P keyboard navigation hook for ERP data tables.
 * Automatically pauses when typing in any input/select or when any modal/dialog is open.
 */
export function useKeyboardTableNav({
  rowCount,
  enabled = true,
  onOpen,
  onEdit,
  onPrint,
}: UseKeyboardTableNavOptions) {
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const rowRefs = useRef<Map<number, HTMLElement | null>>(new Map());
  const callbacksRef = useRef({ onOpen, onEdit, onPrint });
  callbacksRef.current = { onOpen, onEdit, onPrint };

  // Keep activeIndex in bounds when filtered list shrinks
  useEffect(() => {
    setActiveIndex((prev) => {
      if (rowCount === 0) return -1;
      if (prev >= rowCount) return rowCount - 1;
      return prev;
    });
  }, [rowCount]);

  useEffect(() => {
    if (!enabled || rowCount <= 0) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;

      // Pause whenever a modal/drawer/palette dialog is open
      const openDialog = document.querySelector('[role="dialog"]');
      if (openDialog && isElementVisible(openDialog as HTMLElement)) return;

      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'ArrowDown' || lower === 'j') {
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = prev < 0 ? 0 : Math.min(rowCount - 1, prev + 1);
          const el = rowRefs.current.get(next);
          if (el) el.scrollIntoView({ block: 'nearest' });
          return next;
        });
        return;
      }

      if (key === 'ArrowUp' || lower === 'k') {
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = prev < 0 ? 0 : Math.max(0, prev - 1);
          const el = rowRefs.current.get(next);
          if (el) el.scrollIntoView({ block: 'nearest' });
          return next;
        });
        return;
      }

      if (key === 'Home') {
        e.preventDefault();
        setActiveIndex(0);
        const el = rowRefs.current.get(0);
        if (el) el.scrollIntoView({ block: 'nearest' });
        return;
      }

      if (key === 'End') {
        e.preventDefault();
        const last = rowCount - 1;
        setActiveIndex(last);
        const el = rowRefs.current.get(last);
        if (el) el.scrollIntoView({ block: 'nearest' });
        return;
      }

      if (key === 'Escape' && activeIndex >= 0) {
        setActiveIndex(-1);
        return;
      }

      if (activeIndex < 0 || activeIndex >= rowCount) return;

      if (key === 'Enter' && callbacksRef.current.onOpen) {
        e.preventDefault();
        callbacksRef.current.onOpen(activeIndex);
        return;
      }

      if (lower === 'e' && callbacksRef.current.onEdit) {
        e.preventDefault();
        callbacksRef.current.onEdit(activeIndex);
        return;
      }

      if (lower === 'p' && callbacksRef.current.onPrint) {
        e.preventDefault();
        callbacksRef.current.onPrint(activeIndex);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, rowCount, activeIndex]);

  const registerRowRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      if (el) {
        rowRefs.current.set(index, el);
      } else {
        rowRefs.current.delete(index);
      }
    },
    []
  );

  return {
    activeIndex,
    setActiveIndex,
    registerRowRef,
  };
}
