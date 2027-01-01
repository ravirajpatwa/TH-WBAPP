import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  ListChecks,
  Repeat,
  SkipForward,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  formatShortTaskDate,
  getLocalIsoDate,
  resolveTaskSmartBucket,
  TASK_RECURRENCE_LABELS,
  TaskItem,
  TaskLinkedEntityType,
  TaskList,
  TaskTriageAction,
} from '../types';

interface PlanMyDayModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: TaskItem[];
  taskLists: TaskList[];
  onTriageTask: (task: TaskItem, action: TaskTriageAction) => Promise<void>;
  onOpenLinkedEntity: (type: TaskLinkedEntityType, id: string) => void;
}

interface TriageTally {
  today: number;
  tomorrow: number;
  next_week: number;
  someday: number;
  done: number;
  skipped: number;
}

export const PlanMyDayModal: React.FC<PlanMyDayModalProps> = ({
  isOpen,
  onClose,
  tasks,
  taskLists,
  onTriageTask,
  onOpenLinkedEntity,
}) => {
  const todayIso = useMemo(() => getLocalIsoDate(), [isOpen]);
  const [queue, setQueue] = useState<TaskItem[]>([]);
  const [index, setIndex] = useState(0);
  const [busyAction, setBusyAction] = useState<TaskTriageAction | null>(null);
  const [tally, setTally] = useState<TriageTally>({
    today: 0,
    tomorrow: 0,
    next_week: 0,
    someday: 0,
    done: 0,
    skipped: 0,
  });

  const listMap = useMemo(() => new Map(taskLists.map((l) => [l.id, l])), [taskLists]);

  // Snapshot queue when modal opens so live state refreshes don't shift the current index
  useEffect(() => {
    if (!isOpen) return;
    const candidates = tasks
      .filter((t) => t.status === 'open')
      .filter((t) => {
        const smart = resolveTaskSmartBucket(t, todayIso);
        return smart === 'overdue' || smart === 'today' || smart === 'someday';
      })
      .sort((a, b) => {
        const rank = (t: TaskItem) => {
          const bkt = resolveTaskSmartBucket(t, todayIso);
          if (bkt === 'overdue') return 0;
          if (bkt === 'today') return 1;
          return 2;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        const pRank = (p: string) => (p === 'urgent' ? 0 : p === 'high' ? 1 : 2);
        return pRank(a.priority) - pRank(b.priority);
      });

    setQueue(candidates);
    setIndex(0);
    setBusyAction(null);
    setTally({ today: 0, tomorrow: 0, next_week: 0, someday: 0, done: 0, skipped: 0 });
  }, [isOpen]);

  const currentTask = queue[index] || null;
  const isFinished = queue.length > 0 && index >= queue.length;

  const handleAction = async (action: TaskTriageAction) => {
    if (!currentTask || busyAction) return;
    setBusyAction(action);
    try {
      await onTriageTask(currentTask, action);
      setTally((prev) => ({ ...prev, [action]: prev[action] + 1 }));
      setIndex((prev) => prev + 1);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSkip = () => {
    if (!currentTask || busyAction) return;
    setTally((prev) => ({ ...prev, skipped: prev.skipped + 1 }));
    setIndex((prev) => prev + 1);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (!currentTask || busyAction) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === '1') {
        e.preventDefault();
        void handleAction('today');
      } else if (e.key === '2') {
        e.preventDefault();
        void handleAction('tomorrow');
      } else if (e.key === '3') {
        e.preventDefault();
        void handleAction('next_week');
      } else if (e.key === '4') {
        e.preventDefault();
        void handleAction('someday');
      } else if (e.key === '5') {
        e.preventDefault();
        void handleAction('done');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, currentTask, busyAction]);

  if (!isOpen) return null;

  const progressPct = queue.length > 0 ? Math.min(100, Math.round((index / queue.length) * 100)) : 100;
  const currentList = currentTask ? listMap.get(currentTask.listId) : null;
  const currentBucket = currentTask ? resolveTaskSmartBucket(currentTask, todayIso) : 'today';
  const subtasks = Array.isArray(currentTask?.subtasks) ? currentTask.subtasks : [];
  const doneSubtasks = subtasks.filter((s) => s.done).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Plan My Day Triage"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-[#D8E0EE] rounded-xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#C8102E]/10 text-[#C8102E] flex items-center justify-center">
              <Sun className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#14204A] tracking-tight">Plan My Day</h2>
              <p className="text-xs text-[#5C6B8A]">
                {queue.length === 0
                  ? 'All caught up for today'
                  : isFinished
                  ? 'Daily triage complete'
                  : `Reviewing task ${index + 1} of ${queue.length}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {queue.length > 0 && !isFinished && (
              <span className="font-mono tabular-nums text-xs text-[#5C6B8A]">
                {index + 1}/{queue.length}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#5C6B8A] hover:text-[#14204A] hover:bg-stone-100 transition-colors"
              aria-label="Close Plan My Day"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Thin progress track */}
        <div className="h-1 bg-stone-100 w-full">
          <div
            className="h-full bg-[#C8102E] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Body */}
        <div className="p-6">
          {queue.length === 0 ? (
            <div className="py-8 text-center">
              <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 mx-auto mb-3 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-[#14204A]">Nothing waiting for triage</h3>
              <p className="text-sm text-[#5C6B8A] mt-1 max-w-sm mx-auto">
                You have no overdue, today, or unscheduled tasks to review right now.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B2A5E] text-white hover:bg-[#14204A] transition-colors"
              >
                Back to My Day
              </button>
            </div>
          ) : isFinished ? (
            <div className="py-6 text-center">
              <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 mx-auto mb-3 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-[#14204A]">Your day is planned</h3>
              <p className="text-sm text-[#5C6B8A] mt-1">
                Every pending item has a clear home on your schedule.
              </p>

              <div className="mt-5 grid grid-cols-5 gap-2 border border-[#D8E0EE] rounded-lg p-3 bg-[#F8FAFD]">
                <div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-[#C8102E]">
                    {tally.today}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A]">Today</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-[#14204A]">
                    {tally.tomorrow}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A]">Tomorrow</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-[#14204A]">
                    {tally.next_week}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A]">Next Week</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-[#5C6B8A]">
                    {tally.someday}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A]">Someday</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-emerald-700">
                    {tally.done}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A]">Done</div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#C8102E] text-white hover:bg-[#A51931] transition-colors"
              >
                Start Working on Today
              </button>
            </div>
          ) : currentTask ? (
            <div>
              {/* Task focus card */}
              <div className="border border-[#D8E0EE] rounded-xl p-5 bg-[#F8FAFD]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C6B8A]">
                  <span className="font-medium text-[#14204A]">
                    {currentList ? currentList.name : 'Personal'}
                  </span>
                  <span>·</span>
                  <span>{currentTask.scope === 'shared' ? 'Shared Team' : 'Personal'}</span>
                  {currentBucket === 'overdue' && (
                    <>
                      <span>·</span>
                      <span className="font-semibold text-red-600">
                        Overdue ({formatShortTaskDate(currentTask.dueDate, todayIso)})
                      </span>
                    </>
                  )}
                  {currentBucket === 'today' && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-[#C8102E]">Scheduled Today</span>
                    </>
                  )}
                  {currentBucket === 'someday' && (
                    <>
                      <span>·</span>
                      <span>Unscheduled</span>
                    </>
                  )}
                  {currentTask.priority === 'urgent' && (
                    <>
                      <span>·</span>
                      <span className="font-semibold text-red-600">Urgent</span>
                    </>
                  )}
                  {currentTask.priority === 'high' && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-[#C8102E]">High Priority</span>
                    </>
                  )}
                </div>

                <h3 className="mt-2.5 text-lg font-semibold text-[#14204A] leading-snug">
                  {currentTask.title}
                </h3>

                {currentTask.notes && (
                  <p className="mt-2 text-sm text-[#44537A] leading-relaxed line-clamp-3">
                    {currentTask.notes}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#5C6B8A]">
                  {currentTask.dueTime && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {currentTask.dueTime}
                    </span>
                  )}
                  {subtasks.length > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <ListChecks className="w-3.5 h-3.5" />
                      {doneSubtasks}/{subtasks.length} subtasks
                    </span>
                  )}
                  {currentTask.recurrence !== 'none' && (
                    <span className="inline-flex items-center gap-1">
                      <Repeat className="w-3.5 h-3.5" />
                      {TASK_RECURRENCE_LABELS[currentTask.recurrence]}
                    </span>
                  )}
                  {currentTask.assigneeName && (
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3.5 h-3.5" />
                      {currentTask.assigneeName}
                    </span>
                  )}
                  {currentTask.linkedEntityType && currentTask.linkedEntityId && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenLinkedEntity(currentTask.linkedEntityType, currentTask.linkedEntityId);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 font-mono text-[#C8102E] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {currentTask.linkedEntityLabel || currentTask.linkedEntityId}
                    </button>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-5 grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('today')}
                  className="flex flex-col items-center justify-center gap-1 px-3 py-3 rounded-lg border border-[#C8102E] bg-[#C8102E] text-white hover:bg-[#A51931] transition-colors disabled:opacity-60"
                >
                  <Sun className="w-4 h-4" />
                  <span className="text-xs font-semibold">Do Today</span>
                  <span className="font-mono text-[10px] opacity-80">1</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('tomorrow')}
                  className="flex flex-col items-center justify-center gap-1 px-3 py-3 rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] hover:border-[#8EA2CC] hover:bg-[#F8FAFD] transition-colors disabled:opacity-60"
                >
                  <Calendar className="w-4 h-4 text-[#5C6B8A]" />
                  <span className="text-xs font-medium">Tomorrow</span>
                  <span className="font-mono text-[10px] text-[#5C6B8A]">2</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('next_week')}
                  className="flex flex-col items-center justify-center gap-1 px-3 py-3 rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] hover:border-[#8EA2CC] hover:bg-[#F8FAFD] transition-colors disabled:opacity-60"
                >
                  <CalendarClock className="w-4 h-4 text-[#5C6B8A]" />
                  <span className="text-xs font-medium">Next Week</span>
                  <span className="font-mono text-[10px] text-[#5C6B8A]">3</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('someday')}
                  className="flex flex-col items-center justify-center gap-1 px-3 py-3 rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] hover:border-[#8EA2CC] hover:bg-[#F8FAFD] transition-colors disabled:opacity-60"
                >
                  <Clock className="w-4 h-4 text-[#5C6B8A]" />
                  <span className="text-xs font-medium">Someday</span>
                  <span className="font-mono text-[10px] text-[#5C6B8A]">4</span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAction('done')}
                  className="col-span-2 sm:col-span-1 flex flex-col items-center justify-center gap-1 px-3 py-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span className="text-xs font-semibold">Mark Done</span>
                  <span className="font-mono text-[10px] text-emerald-700">5</span>
                </button>
              </div>

              <div className="mt-4 flex items-center justify-between text-xs text-[#5C6B8A]">
                <span>Press keys 1–5 for instant triage</span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleSkip}
                  className="inline-flex items-center gap-1 text-[#5C6B8A] hover:text-[#14204A] transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Skip for now
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
