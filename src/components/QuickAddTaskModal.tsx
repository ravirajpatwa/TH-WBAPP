import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Calendar,
  Clock,
  CornerDownLeft,
  Link2,
  Plus,
  Repeat,
  User,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  CreateTaskInput,
  getLocalIsoDate,
  MyDayReminderDraft,
  PackingSlip,
  Party,
  SalesOrder,
  TASK_PRIORITIES,
  TASK_RECURRENCE_LABELS,
  TASK_RECURRENCES,
  TaskBucket,
  TaskLinkedEntityType,
  TaskList,
  TaskPriority,
  TaskRecurrence,
} from '../types';

export interface TaskStaffAssigneeOption {
  uid?: string;
  email: string;
  name: string;
  roleLabel?: string;
}

interface QuickAddTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskLists: TaskList[];
  defaultListId?: string;
  initialDraft?: MyDayReminderDraft | null;
  isStaff: boolean;
  staffOptions: TaskStaffAssigneeOption[];
  parties: Party[];
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
}

export const QuickAddTaskModal: React.FC<QuickAddTaskModalProps> = ({
  isOpen,
  onClose,
  taskLists,
  defaultListId,
  initialDraft,
  isStaff,
  staffOptions,
  parties,
  orders,
  packingSlips,
  onCreateTask,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const todayIso = useMemo(() => getLocalIsoDate(), [isOpen]);
  const tomorrowIso = useMemo(() => addDaysIso(todayIso, 1), [todayIso]);
  const nextWeekIso = useMemo(() => addDaysIso(todayIso, 7), [todayIso]);

  const personalLists = useMemo(
    () => taskLists.filter((l) => l.scope === 'personal'),
    [taskLists]
  );
  const sharedLists = useMemo(
    () => (isStaff ? taskLists.filter((l) => l.scope === 'shared') : []),
    [taskLists, isStaff]
  );

  const resolvedDefaultListId = useMemo(() => {
    if (defaultListId && taskLists.some((l) => l.id === defaultListId)) {
      return defaultListId;
    }
    return personalLists[0]?.id || sharedLists[0]?.id || '';
  }, [defaultListId, taskLists, personalLists, sharedLists]);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [listId, setListId] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'today' | 'tomorrow' | 'next_week' | 'someday' | 'custom'>('today');
  const [customDate, setCustomDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [assigneeEmail, setAssigneeEmail] = useState('');
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [linkedType, setLinkedType] = useState<TaskLinkedEntityType>('');
  const [linkedId, setLinkedId] = useState('');
  const [presetLinkedLabel, setPresetLinkedLabel] = useState('');
  const [linkSearch, setLinkSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTitle(initialDraft?.title || '');
    setNotes(initialDraft?.notes || '');
    setListId(resolvedDefaultListId);
    if (initialDraft?.dueDate) {
      if (initialDraft.dueDate === todayIso) {
        setScheduleMode('today');
        setCustomDate(todayIso);
      } else if (initialDraft.dueDate === tomorrowIso) {
        setScheduleMode('tomorrow');
        setCustomDate(tomorrowIso);
      } else {
        setScheduleMode('custom');
        setCustomDate(initialDraft.dueDate);
      }
    } else {
      setScheduleMode('today');
      setCustomDate(todayIso);
    }
    setDueTime(initialDraft?.dueTime || '');
    setPriority(initialDraft?.priority || 'normal');
    setRecurrence('none');
    setAssigneeEmail('');
    const hasInitialLink = Boolean(
      initialDraft?.linkedEntityType && initialDraft?.linkedEntityId
    );
    setShowLinkPicker(false);
    setLinkedType(hasInitialLink ? initialDraft!.linkedEntityType! : '');
    setLinkedId(hasInitialLink ? initialDraft!.linkedEntityId! : '');
    setPresetLinkedLabel(hasInitialLink ? initialDraft!.linkedEntityLabel || '' : '');
    setLinkSearch('');
    setErrorMsg('');
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      if (initialDraft?.title) {
        inputRef.current?.select();
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialDraft, resolvedDefaultListId, todayIso, tomorrowIso]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const selectedList = useMemo(
    () => taskLists.find((l) => l.id === listId) || null,
    [taskLists, listId]
  );

  const linkCandidates = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    if (linkedType === 'party') {
      return parties
        .filter(
          (p) =>
            !q ||
            p.name.toLowerCase().includes(q) ||
            (p.code || '').toLowerCase().includes(q) ||
            (p.city || '').toLowerCase().includes(q)
        )
        .slice(0, 40)
        .map((p) => ({
          id: p.id,
          label: p.code ? `${p.name} (${p.code})` : p.name,
        }));
    }
    if (linkedType === 'order') {
      return orders
        .filter(
          (o) =>
            !q ||
            o.globalOrderNumber.toLowerCase().includes(q) ||
            o.partyName.toLowerCase().includes(q) ||
            (o.poRef || '').toLowerCase().includes(q)
        )
        .slice(0, 40)
        .map((o) => ({
          id: o.id,
          label: `${o.globalOrderNumber} · ${o.partyName}`,
        }));
    }
    if (linkedType === 'packing_slip') {
      return packingSlips
        .filter(
          (s) =>
            !q ||
            s.serialNumber.toLowerCase().includes(q) ||
            s.partyName.toLowerCase().includes(q) ||
            (s.orderNumber || '').toLowerCase().includes(q)
        )
        .slice(0, 40)
        .map((s) => ({
          id: s.id,
          label: `${s.serialNumber} · ${s.partyName}`,
        }));
    }
    return [];
  }, [linkedType, linkSearch, parties, orders, packingSlips]);

  if (!isOpen) return null;

  const resolveSchedule = (): { dueDate: string; bucket: TaskBucket } => {
    if (scheduleMode === 'today') return { dueDate: todayIso, bucket: 'today' };
    if (scheduleMode === 'tomorrow') return { dueDate: tomorrowIso, bucket: 'tomorrow' };
    if (scheduleMode === 'next_week') return { dueDate: nextWeekIso, bucket: 'upcoming' };
    if (scheduleMode === 'custom' && customDate) {
      return {
        dueDate: customDate,
        bucket:
          customDate <= todayIso
            ? 'today'
            : customDate === tomorrowIso
            ? 'tomorrow'
            : 'upcoming',
      };
    }
    return { dueDate: '', bucket: 'someday' };
  };

  const handleSubmit = async (keepOpen: boolean) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Enter a task title first.');
      inputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const sched = resolveSchedule();
      const chosenAssignee =
        selectedList?.scope === 'shared' && assigneeEmail
          ? staffOptions.find((s) => s.email === assigneeEmail)
          : undefined;
      const chosenLink =
        linkedType && linkedId
          ? linkCandidates.find((c) => c.id === linkedId) ||
            (presetLinkedLabel
              ? { id: linkedId, label: presetLinkedLabel }
              : undefined)
          : undefined;

      await onCreateTask({
        listId: listId || resolvedDefaultListId,
        title: cleanTitle,
        notes: notes.trim(),
        dueDate: sched.dueDate,
        dueTime: dueTime.trim(),
        bucket: sched.bucket,
        priority,
        recurrence,
        assigneeUid: chosenAssignee?.uid || '',
        assigneeName: chosenAssignee?.name || '',
        assigneeEmail: chosenAssignee?.email || '',
        linkedEntityType: chosenLink ? linkedType : '',
        linkedEntityId: chosenLink ? chosenLink.id : '',
        linkedEntityLabel: chosenLink ? chosenLink.label : '',
      });

      if (keepOpen) {
        setTitle('');
        setNotes('');
        setDueTime('');
        setLinkedId('');
        setLinkedType('');
        setPresetLinkedLabel('');
        setLinkSearch('');
        inputRef.current?.focus();
      } else {
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setSubmitting(false);
    }
  };

  const isReminderMode = Boolean(initialDraft);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[10vh] bg-stone-950/45 backdrop-blur-[1px] px-4"
      role="dialog"
      aria-modal="true"
      aria-label={isReminderMode ? 'Remind Me in My Day' : 'Quick Add Task'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-[#D8E0EE] rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-5 py-3 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {isReminderMode ? (
              <BellRing className="w-4 h-4 text-[#C8102E] shrink-0" />
            ) : (
              <Plus className="w-4 h-4 text-[#C8102E] shrink-0" />
            )}
            <span className="text-xs font-semibold uppercase tracking-wider text-[#14204A] truncate">
              {isReminderMode ? 'Remind Me in My Day' : 'Quick Add Task'}
            </span>
            <span className="text-xs text-[#5C6B8A]">·</span>
            <span className="font-mono text-[11px] text-[#5C6B8A] truncate">
              {isReminderMode
                ? initialDraft?.sourceLabel || 'Voucher Reminder'
                : 'Alt+T'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#5C6B8A] hover:text-[#14204A] hover:bg-stone-100 transition-colors cursor-pointer"
            aria-label="Close Quick Add"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit(false);
          }}
          className="p-5 space-y-4"
        >
          {/* Main task title input */}
          <div>
            <input
              ref={inputRef}
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="e.g. Call Vardhman Textiles for LR copy on SO-1042..."
              maxLength={200}
              className="w-full text-base font-medium text-[#14204A] placeholder:text-[#8A96B3] bg-transparent border-0 focus:outline-none focus:ring-0 p-0"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note or follow-up detail..."
              maxLength={600}
              className="mt-2 w-full text-xs text-[#44537A] placeholder:text-[#8A96B3] bg-transparent border-0 focus:outline-none focus:ring-0 p-0"
            />
          </div>

          {/* Schedule quick buttons */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E8EEF7]">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'tomorrow', label: 'Tomorrow' },
                { id: 'next_week', label: 'Next Week' },
                { id: 'someday', label: 'Someday' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScheduleMode(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                  scheduleMode === opt.id
                    ? 'border-[#C8102E] bg-[#C8102E]/10 text-[#C8102E]'
                    : 'border-[#D8E0EE] bg-white text-[#44537A] hover:bg-[#F8FAFD]'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#44537A] cursor-pointer hover:bg-[#F8FAFD]">
              <Calendar className="w-3.5 h-3.5 text-[#5C6B8A]" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  setScheduleMode(e.target.value ? 'custom' : 'someday');
                }}
                aria-label="Reminder date"
                className="font-mono text-xs bg-transparent border-0 focus:outline-none p-0 text-[#14204A]"
              />
            </label>

            <label
              title="Optional reminder time"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#44537A] cursor-pointer hover:bg-[#F8FAFD]"
            >
              <Clock className="w-3.5 h-3.5 text-[#5C6B8A]" />
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                aria-label="Reminder time (optional)"
                className="font-mono text-xs bg-transparent border-0 focus:outline-none p-0 text-[#14204A]"
              />
            </label>
          </div>

          {/* List, Priority, Recurrence, Assignee */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#5C6B8A] mb-1">List</label>
              <select
                value={listId}
                onChange={(e) => {
                  setListId(e.target.value);
                  const nextList = taskLists.find((l) => l.id === e.target.value);
                  if (nextList?.scope !== 'shared') setAssigneeEmail('');
                }}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
              >
                {personalLists.length > 0 && (
                  <optgroup label="Personal Lists (Private)">
                    {personalLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {sharedLists.length > 0 && (
                  <optgroup label="Shared Team Lists">
                    {sharedLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#5C6B8A] mb-1">Priority</label>
              <div className="grid grid-cols-3 rounded-md border border-[#D8E0EE] overflow-hidden">
                {TASK_PRIORITIES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`py-1.5 text-[11px] font-medium capitalize transition-colors ${
                      priority === p
                        ? p === 'urgent'
                          ? 'bg-red-600 text-white'
                          : p === 'high'
                          ? 'bg-[#C8102E] text-white'
                          : 'bg-[#1B2A5E] text-white'
                        : 'bg-white text-[#44537A] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#5C6B8A] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Repeat className="w-3 h-3" /> Repeat
                </span>
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
              >
                {TASK_RECURRENCES.map((r) => (
                  <option key={r} value={r}>
                    {TASK_RECURRENCE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Assignee (only for Shared Team lists) */}
          {selectedList?.scope === 'shared' && staffOptions.length > 0 && (
            <div className="flex items-center gap-2.5">
              <User className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
              <select
                value={assigneeEmail}
                onChange={(e) => setAssigneeEmail(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
              >
                <option value="">Unassigned (any team member)</option>
                {staffOptions.map((s) => (
                  <option key={s.email} value={s.email}>
                    {s.name} ({s.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Linked Voucher / Manual Link Picker */}
          <div className="pt-1">
            {linkedType && linkedId && !showLinkPicker ? (
              <div className="px-3 py-2 rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <Link2 className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                  <span className="text-[11px] font-medium text-[#5C6B8A] shrink-0">
                    Linked Voucher:
                  </span>
                  <span className="font-medium text-[#14204A] truncate">
                    {presetLinkedLabel ||
                      linkCandidates.find((c) => c.id === linkedId)?.label ||
                      linkedId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLinkedType('');
                    setLinkedId('');
                    setPresetLinkedLabel('');
                  }}
                  className="text-[11px] text-[#5C6B8A] hover:text-[#14204A] shrink-0 cursor-pointer"
                >
                  Unlink
                </button>
              </div>
            ) : !showLinkPicker ? (
              <button
                type="button"
                onClick={() => {
                  setShowLinkPicker(true);
                  setLinkedType('order');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6B8A] hover:text-[#C8102E] transition-colors cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                Link a Party, Sales Order, or Packing Slip (optional)
              </button>
            ) : (
              <div className="p-3 rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center gap-1">
                    {(
                      [
                        { id: 'order', label: 'Sales Order' },
                        { id: 'party', label: 'Party' },
                        { id: 'packing_slip', label: 'Packing Slip' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setLinkedType(t.id);
                          setLinkedId('');
                          setLinkSearch('');
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                          linkedType === t.id
                            ? 'border-[#C8102E] bg-white text-[#C8102E]'
                            : 'border-transparent text-[#5C6B8A] hover:text-[#14204A]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLinkPicker(false);
                      setLinkedType('');
                      setLinkedId('');
                      setLinkSearch('');
                    }}
                    className="text-[11px] text-[#5C6B8A] hover:text-[#14204A]"
                  >
                    Remove link
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder="Filter records..."
                    className="px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                  <select
                    value={linkedId}
                    onChange={(e) => setLinkedId(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  >
                    <option value="">Select record...</option>
                    {linkCandidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {errorMsg && <p className="text-xs font-medium text-red-600">{errorMsg}</p>}

          {/* Footer actions */}
          <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit(true)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#D8E0EE] text-[#44537A] hover:text-[#14204A] hover:bg-[#F8FAFD] transition-colors disabled:opacity-50"
            >
              Add &amp; Keep Open
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-xs font-medium text-[#5C6B8A] hover:text-[#14204A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#C8102E] text-white hover:bg-[#A51931] transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {submitting
                    ? 'Saving...'
                    : isReminderMode
                      ? 'Set My Day Reminder'
                      : 'Add Task'}
                </span>
                <CornerDownLeft className="w-3.5 h-3.5 opacity-80" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
