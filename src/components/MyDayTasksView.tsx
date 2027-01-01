import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  FolderPlus,
  Inbox,
  Link2,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  Repeat,
  Search,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  CreateTaskInput,
  CreateTaskListInput,
  formatShortTaskDate,
  getLocalIsoDate,
  PackingSlip,
  Party,
  resolveTaskSmartBucket,
  SalesOrder,
  TASK_LIST_COLORS,
  TASK_PRIORITIES,
  TASK_RECURRENCE_LABELS,
  TASK_RECURRENCES,
  TaskBucket,
  TaskItem,
  TaskLinkedEntityType,
  TaskList,
  TaskListColor,
  TaskListScope,
  TaskPriority,
  TaskRecurrence,
  TaskSmartBucket,
  TaskSubtask,
  TaskTriageAction,
  UpdateTaskInput,
  UpdateTaskListInput,
} from '../types';
import { PlanMyDayModal } from './PlanMyDayModal';
import { TaskStaffAssigneeOption } from './QuickAddTaskModal';
import { MentionInput } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';

type SmartNavKey = 'my-day' | 'all-open' | 'assigned-to-me' | 'completed';
type ActiveSelection =
  | { kind: 'smart'; key: SmartNavKey }
  | { kind: 'list'; listId: string };

interface MyDayTasksViewProps {
  taskLists: TaskList[];
  tasks: TaskItem[];
  currentUserEmail: string;
  currentUserUid: string;
  isStaff: boolean;
  staffOptions: TaskStaffAssigneeOption[];
  parties: Party[];
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  onCreateTaskList: (input: CreateTaskListInput) => Promise<TaskList>;
  onUpdateTaskList: (listId: string, input: UpdateTaskListInput) => Promise<void>;
  onDeleteTaskList: (listId: string) => Promise<void>;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onUpdateTask: (taskId: string, input: UpdateTaskInput) => Promise<void>;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onTriageTask: (task: TaskItem, action: TaskTriageAction) => Promise<void>;
  onDeleteTask: (task: TaskItem) => Promise<void>;
  onOpenLinkedEntity: (type: TaskLinkedEntityType, id: string) => void;
  focusTaskId?: string | null;
  onClearFocusTask?: () => void;
  mentionParticipants?: MentionParticipant[];
}

const LIST_COLOR_DOT: Record<TaskListColor, string> = {
  amber: 'bg-[#C8102E]',
  slate: 'bg-[#88a4b8]',
  emerald: 'bg-[#6f9954]',
  indigo: 'bg-[#987da5]',
  rose: 'bg-[#b86b77]',
};

const LIST_COLOR_LABEL: Record<TaskListColor, string> = {
  amber: 'Tawny',
  slate: 'Slate',
  emerald: 'Moss',
  indigo: 'Amethyst',
  rose: 'Rose',
};

const BUCKET_META: Record<
  TaskSmartBucket,
  { label: string; accentClass: string; defaultOpen: boolean }
> = {
  overdue: { label: 'Overdue', accentClass: 'text-red-600', defaultOpen: true },
  today: { label: 'Today', accentClass: 'text-[#A51931]', defaultOpen: true },
  tomorrow: { label: 'Tomorrow', accentClass: 'text-[#6f547d]', defaultOpen: true },
  upcoming: { label: 'Upcoming', accentClass: 'text-[#506c80]', defaultOpen: true },
  someday: { label: 'Someday', accentClass: 'text-[#5C6B8A]', defaultOpen: false },
};

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
};

export const MyDayTasksView: React.FC<MyDayTasksViewProps> = ({
  taskLists,
  tasks,
  currentUserEmail,
  isStaff,
  staffOptions,
  parties,
  orders,
  packingSlips,
  onCreateTaskList,
  onUpdateTaskList,
  onDeleteTaskList,
  onCreateTask,
  onUpdateTask,
  onToggleTask,
  onTriageTask,
  onDeleteTask,
  onOpenLinkedEntity,
  focusTaskId,
  onClearFocusTask,
  mentionParticipants = [],
}) => {
  const todayIso = useMemo(() => getLocalIsoDate(), []);
  const tomorrowIso = useMemo(() => addDaysIso(todayIso, 1), [todayIso]);
  const nextWeekIso = useMemo(() => addDaysIso(todayIso, 7), [todayIso]);
  const todayDisplay = useMemo(
    () =>
      new Date(`${todayIso}T12:00:00`).toLocaleDateString('en-IN', {
        weekday: 'long',
        day: '2-digit',
        month: 'short',
      }),
    [todayIso]
  );

  const [selection, setSelection] = useState<ActiveSelection>({ kind: 'smart', key: 'my-day' });
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [showCompletedInList, setShowCompletedInList] = useState(false);

  // Collapsible bucket state for My Day view
  const [collapsedBuckets, setCollapsedBuckets] = useState<Record<TaskSmartBucket, boolean>>({
    overdue: false,
    today: false,
    tomorrow: false,
    upcoming: false,
    someday: false,
  });

  // Inline quick-add bar state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickSchedule, setQuickSchedule] = useState<'today' | 'tomorrow' | 'someday'>('today');
  const [quickListId, setQuickListId] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);

  // Plan My Day modal state
  const [planModalOpen, setPlanModalOpen] = useState(false);

  // Create / Edit List modal state
  const [listModalOpen, setListModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<TaskList | null>(null);
  const [listFormName, setListFormName] = useState('');
  const [listFormScope, setListFormScope] = useState<TaskListScope>('personal');
  const [listFormColor, setListFormColor] = useState<TaskListColor>('amber');
  const [listFormBusy, setListFormBusy] = useState(false);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);

  // Single-row top task navigation dropdown state
  const [openListMenu, setOpenListMenu] = useState<'personal' | 'shared' | null>(null);
  const listNavRef = useRef<HTMLDivElement | null>(null);
  const listCloseTimerRef = useRef<number | null>(null);

  const clearListCloseTimer = () => {
    if (listCloseTimerRef.current !== null) {
      window.clearTimeout(listCloseTimerRef.current);
      listCloseTimerRef.current = null;
    }
  };

  const scheduleListClose = () => {
    clearListCloseTimer();
    listCloseTimerRef.current = window.setTimeout(() => {
      setOpenListMenu(null);
    }, 140);
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (listNavRef.current && !listNavRef.current.contains(e.target as Node)) {
        setOpenListMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenListMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      clearListCloseTimer();
    };
  }, []);

  // Right-hand Task Detail Inspector state
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [draftLinkType, setDraftLinkType] = useState<TaskLinkedEntityType>('');
  const [linkSearch, setLinkSearch] = useState('');
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [inspectorSaving, setInspectorSaving] = useState(false);

  const personalLists = useMemo(
    () => taskLists.filter((l) => l.scope === 'personal'),
    [taskLists]
  );
  const sharedLists = useMemo(
    () => (isStaff ? taskLists.filter((l) => l.scope === 'shared') : []),
    [taskLists, isStaff]
  );
  const listMap = useMemo(() => new Map(taskLists.map((l) => [l.id, l])), [taskLists]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) || null,
    [tasks, selectedTaskId]
  );

  // Keep quick-add default list synced with active list or first personal list
  useEffect(() => {
    if (selection.kind === 'list' && listMap.has(selection.listId)) {
      setQuickListId(selection.listId);
    } else if (!quickListId || !listMap.has(quickListId)) {
      setQuickListId(personalLists[0]?.id || sharedLists[0]?.id || '');
    }
  }, [selection, listMap, personalLists, sharedLists, quickListId]);

  // Keep inspector draft fields synced when selecting a different task
  useEffect(() => {
    if (!selectedTask) {
      setDraftTitle('');
      setDraftNotes('');
      setNewSubtaskTitle('');
      setDraftLinkType('');
      setLinkSearch('');
      setConfirmDeleteTaskId(null);
      return;
    }
    setDraftTitle(selectedTask.title);
    setDraftNotes(selectedTask.notes || '');
    setDraftLinkType(selectedTask.linkedEntityType || '');
    setLinkSearch('');
    setConfirmDeleteTaskId(null);
  }, [selectedTask?.id]);

  // Deep-link jump from BlackBerry Red Asterisk notification straight to a task
  useEffect(() => {
    if (!focusTaskId) return;
    const target = tasks.find((t) => t.id === focusTaskId);
    if (target) {
      setSearchQuery('');
      setPriorityFilter('all');
      setAssigneeFilter('all');
      if (target.status === 'completed') {
        setSelection({ kind: 'smart', key: 'completed' });
      } else {
        setSelection({ kind: 'smart', key: 'all-open' });
      }
      setSelectedTaskId(target.id);
      onClearFocusTask?.();
    }
  }, [focusTaskId, tasks, onClearFocusTask]);

  // If a currently open list is deleted, fall back to My Day
  useEffect(() => {
    if (selection.kind === 'list' && taskLists.length > 0 && !listMap.has(selection.listId)) {
      setSelection({ kind: 'smart', key: 'my-day' });
    }
  }, [selection, taskLists.length, listMap]);

  const cleanMyEmail = (currentUserEmail || '').trim().toLowerCase();

  // Counts for rail & header
  const counts = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let openTotal = 0;
    let assignedToMe = 0;
    let completed = 0;
    let triageQueue = 0;
    const byList = new Map<string, number>();

    for (const t of tasks) {
      if (t.status === 'completed') {
        completed++;
        continue;
      }
      openTotal++;
      byList.set(t.listId, (byList.get(t.listId) || 0) + 1);
      const bkt = resolveTaskSmartBucket(t, todayIso);
      if (bkt === 'overdue') {
        overdue++;
        triageQueue++;
      } else if (bkt === 'today') {
        today++;
        triageQueue++;
      } else if (bkt === 'someday') {
        triageQueue++;
      }
      if (t.assigneeEmail && t.assigneeEmail.toLowerCase() === cleanMyEmail) {
        assignedToMe++;
      }
    }

    return {
      overdue,
      today,
      myDayCount: overdue + today,
      openTotal,
      assignedToMe,
      completed,
      triageQueue,
      byList,
    };
  }, [tasks, todayIso, cleanMyEmail]);

  const activeList = selection.kind === 'list' ? listMap.get(selection.listId) || null : null;

  // Filtered tasks for current view
  const visibleTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (selection.kind === 'smart') {
          if (selection.key === 'completed') {
            if (t.status !== 'completed') return false;
          } else {
            if (t.status !== 'open') return false;
            if (selection.key === 'assigned-to-me') {
              if ((t.assigneeEmail || '').toLowerCase() !== cleanMyEmail) return false;
            }
          }
        } else if (selection.kind === 'list') {
          if (t.listId !== selection.listId) return false;
          if (!showCompletedInList && t.status === 'completed') return false;
        } else {
          return false;
        }

        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (assigneeFilter !== 'all') {
          if (assigneeFilter === '__unassigned__') {
            if (t.assigneeEmail) return false;
          } else if ((t.assigneeEmail || '').toLowerCase() !== assigneeFilter) {
            return false;
          }
        }
        if (q) {
          const hay = [
            t.title,
            t.notes,
            t.linkedEntityLabel,
            t.assigneeName,
            listMap.get(t.listId)?.name || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (pDiff !== 0) return pDiff;
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return a.title.localeCompare(b.title);
      });
  }, [
    tasks,
    selection,
    showCompletedInList,
    priorityFilter,
    assigneeFilter,
    searchQuery,
    cleanMyEmail,
    listMap,
  ]);

  // Bucketed tasks when in My Day smart view
  const bucketedTasks = useMemo(() => {
    const map: Record<TaskSmartBucket, TaskItem[]> = {
      overdue: [],
      today: [],
      tomorrow: [],
      upcoming: [],
      someday: [],
    };
    for (const t of visibleTasks) {
      const bkt = resolveTaskSmartBucket(t, todayIso);
      map[bkt].push(t);
    }
    return map;
  }, [visibleTasks, todayIso]);

  const handleInlineQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickTitle.trim();
    if (!clean || quickBusy) return;

    const targetListId =
      selection.kind === 'list' ? selection.listId : quickListId || personalLists[0]?.id || '';
    if (!targetListId) return;

    setQuickBusy(true);
    try {
      const dueDate =
        quickSchedule === 'today'
          ? todayIso
          : quickSchedule === 'tomorrow'
          ? tomorrowIso
          : '';
      const bucket: TaskBucket =
        quickSchedule === 'today'
          ? 'today'
          : quickSchedule === 'tomorrow'
          ? 'tomorrow'
          : 'someday';

      await onCreateTask({
        listId: targetListId,
        title: clean,
        dueDate,
        bucket,
        priority: 'normal',
        recurrence: 'none',
      });
      setQuickTitle('');
    } finally {
      setQuickBusy(false);
    }
  };

  const openCreateListModal = (defaultScope: TaskListScope) => {
    setEditingList(null);
    setListFormName('');
    setListFormScope(isStaff ? defaultScope : 'personal');
    setListFormColor('amber');
    setListModalOpen(true);
  };

  const openEditListModal = (list: TaskList) => {
    setEditingList(list);
    setListFormName(list.name);
    setListFormScope(list.scope);
    setListFormColor(list.color);
    setListModalOpen(true);
  };

  const handleSaveListModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = listFormName.trim();
    if (!cleanName || listFormBusy) return;
    setListFormBusy(true);
    try {
      if (editingList) {
        await onUpdateTaskList(editingList.id, {
          name: cleanName,
          color: listFormColor,
        });
      } else {
        const created = await onCreateTaskList({
          name: cleanName,
          scope: isStaff ? listFormScope : 'personal',
          color: listFormColor,
        });
        setSelection({ kind: 'list', listId: created.id });
      }
      setListModalOpen(false);
    } finally {
      setListFormBusy(false);
    }
  };

  const saveInspectorPatch = async (patch: UpdateTaskInput) => {
    if (!selectedTask) return;
    setInspectorSaving(true);
    try {
      await onUpdateTask(selectedTask.id, patch);
    } finally {
      setInspectorSaving(false);
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask) return;
    const clean = newSubtaskTitle.trim();
    if (!clean) return;
    const currentSubs = Array.isArray(selectedTask.subtasks) ? selectedTask.subtasks : [];
    const nextSubs: TaskSubtask[] = [
      ...currentSubs,
      { id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: clean, done: false },
    ];
    setNewSubtaskTitle('');
    await saveInspectorPatch({ subtasks: nextSubs });
  };

  const handleToggleSubtask = async (subId: string) => {
    if (!selectedTask) return;
    const currentSubs = Array.isArray(selectedTask.subtasks) ? selectedTask.subtasks : [];
    const nextSubs = currentSubs.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    await saveInspectorPatch({ subtasks: nextSubs });
  };

  const handleDeleteSubtask = async (subId: string) => {
    if (!selectedTask) return;
    const currentSubs = Array.isArray(selectedTask.subtasks) ? selectedTask.subtasks : [];
    const nextSubs = currentSubs.filter((s) => s.id !== subId);
    await saveInspectorPatch({ subtasks: nextSubs });
  };

  // Linked record candidates for inspector
  const inspectorLinkCandidates = useMemo(() => {
    if (!selectedTask || !draftLinkType) return [];
    const q = linkSearch.trim().toLowerCase();
    if (draftLinkType === 'party') {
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
    if (draftLinkType === 'order') {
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
    if (draftLinkType === 'packing_slip') {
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
  }, [selectedTask?.id, draftLinkType, linkSearch, parties, orders, packingSlips]);

  const headerTitle =
    selection.kind === 'list'
      ? activeList?.name || 'List'
      : selection.key === 'my-day'
      ? 'My Day'
      : selection.key === 'all-open'
      ? 'All Open Tasks'
      : selection.key === 'assigned-to-me'
      ? 'Assigned to Me'
      : 'Completed Tasks';

  const headerSubtitle =
    selection.kind === 'list'
      ? activeList?.scope === 'shared'
        ? 'Shared Team List · Visible to all staff'
        : 'Personal List · Visible only to you'
      : selection.key === 'my-day'
      ? todayDisplay
      : selection.key === 'all-open'
      ? 'Personal and team tasks across all lists'
      : selection.key === 'assigned-to-me'
      ? 'Shared team tasks assigned directly to you'
      : 'Recently finished items and recurring history';

  const showAssigneeFilter =
    isStaff &&
    (selection.kind === 'smart' || (selection.kind === 'list' && activeList?.scope === 'shared'));

  const renderTaskRow = (task: TaskItem) => {
    const taskList = listMap.get(task.listId);
    const smartBucket = resolveTaskSmartBucket(task, todayIso);
    const isCompleted = task.status === 'completed';
    const isOverdue = !isCompleted && smartBucket === 'overdue';
    const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
    const doneSubCount = subtasks.filter((s) => s.done).length;
    const isSelected = selectedTaskId === task.id;

    return (
      <div
        key={task.id}
        onClick={() => setSelectedTaskId(task.id)}
        className={`group flex items-start gap-3 px-4 py-2.5 border-b border-[#E8EEF7] last:border-b-0 cursor-pointer transition-colors ${
          isSelected ? 'bg-[#FDF2F4]' : 'bg-white hover:bg-[#F8FAFD]'
        }`}
      >
        {/* Circular completion checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void onToggleTask(task);
          }}
          aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
          className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
            isCompleted
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : task.priority === 'urgent'
              ? 'border-red-500 hover:bg-red-50 text-transparent hover:text-red-500'
              : task.priority === 'high'
              ? 'border-[#C8102E] hover:bg-[#C8102E]/10 text-transparent hover:text-[#C8102E]'
              : 'border-stone-300 hover:border-[#C8102E] text-transparent hover:text-[#C8102E]'
          }`}
        >
          <Check className="w-2.5 h-2.5 stroke-[3]" />
        </button>

        {/* Main task content + unboxed inline metadata */}
        <div className="min-w-0 flex-1">
          <div
            className={`text-sm leading-snug break-words ${
              isCompleted ? 'line-through text-[#8A96B3]' : 'text-[#14204A] font-medium'
            }`}
          >
            {task.title}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C6B8A]">
            {selection.kind === 'smart' && taskList && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    LIST_COLOR_DOT[taskList.color] || 'bg-stone-400'
                  }`}
                />
                <span>{taskList.name}</span>
              </span>
            )}

            {task.dueDate && (
              <>
                {selection.kind === 'smart' && taskList && <span aria-hidden="true">·</span>}
                <span
                  className={`font-mono tabular-nums ${
                    isOverdue
                      ? 'text-red-600 font-semibold'
                      : smartBucket === 'today' && !isCompleted
                      ? 'text-[#C8102E] font-medium'
                      : ''
                  }`}
                >
                  {isOverdue ? `Overdue ${formatShortTaskDate(task.dueDate, todayIso)}` : formatShortTaskDate(task.dueDate, todayIso)}
                  {task.dueTime ? ` ${task.dueTime}` : ''}
                </span>
              </>
            )}

            {subtasks.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <ListChecks className="w-3 h-3" />
                  {doneSubCount}/{subtasks.length}
                </span>
              </>
            )}

            {task.recurrence !== 'none' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Repeat className="w-3 h-3" />
                  {TASK_RECURRENCE_LABELS[task.recurrence]}
                </span>
              </>
            )}

            {task.priority === 'urgent' && !isCompleted && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-red-600">Urgent</span>
              </>
            )}
            {task.priority === 'high' && !isCompleted && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#C8102E]">High</span>
              </>
            )}

            {task.scope === 'shared' && task.assigneeName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {task.assigneeName}
                </span>
              </>
            )}

            {task.linkedEntityType && task.linkedEntityId && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLinkedEntity(task.linkedEntityType, task.linkedEntityId);
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[#C8102E] hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span className="truncate max-w-[200px]">
                    {task.linkedEntityLabel || task.linkedEntityId}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Hover quick-reschedule shortcuts */}
        {!isCompleted && (
          <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            {smartBucket !== 'today' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onTriageTask(task, 'today');
                }}
                className="px-2 py-1 text-[11px] font-medium rounded border border-[#D8E0EE] bg-white text-[#44537A] hover:border-[#C8102E] hover:text-[#C8102E]"
                title="Move to Today"
              >
                Today
              </button>
            )}
            {smartBucket !== 'tomorrow' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onTriageTask(task, 'tomorrow');
                }}
                className="px-2 py-1 text-[11px] font-medium rounded border border-[#D8E0EE] bg-white text-[#44537A] hover:border-[#8EA2CC] hover:text-[#14204A]"
                title="Move to Tomorrow"
              >
                Tomorrow
              </button>
            )}
            {smartBucket !== 'someday' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onTriageTask(task, 'someday');
                }}
                className="px-2 py-1 text-[11px] font-medium rounded border border-[#D8E0EE] bg-white text-[#44537A] hover:border-[#8EA2CC] hover:text-[#14204A]"
                title="Move to Someday"
              >
                Later
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const activePersonalList =
    selection.kind === 'list'
      ? personalLists.find((l) => l.id === selection.listId) || null
      : null;
  const activeSharedList =
    selection.kind === 'list'
      ? sharedLists.find((l) => l.id === selection.listId) || null
      : null;

  return (
    <div className="flex flex-col gap-4 min-h-[calc(100vh-140px)]">
      {/* Single-Row Light Neutral Top Task Menu Bar */}
      <div
        ref={listNavRef}
        className="bg-[#F7F8FA] border-y border-[#141923]/10 flex flex-wrap items-center justify-between gap-2 px-1"
      >
        <nav aria-label="Task views and lists" className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setSelection({ kind: 'smart', key: 'my-day' });
              setOpenListMenu(null);
            }}
            aria-current={
              selection.kind === 'smart' && selection.key === 'my-day'
                ? 'page'
                : undefined
            }
            className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
              selection.kind === 'smart' && selection.key === 'my-day'
                ? 'font-semibold text-[#141923]'
                : 'font-medium text-[#596273] hover:text-[#141923]'
            }`}
          >
            <Sun
              className={`w-3.5 h-3.5 ${
                selection.kind === 'smart' && selection.key === 'my-day'
                  ? 'text-[#B81D38]'
                  : 'text-[#596273]'
              }`}
              aria-hidden="true"
            />
            <span>My Day</span>
            <span className="font-mono tabular-nums text-[11px] text-[#596273]">
              {counts.myDayCount}
            </span>
            {selection.kind === 'smart' && selection.key === 'my-day' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSelection({ kind: 'smart', key: 'all-open' });
              setOpenListMenu(null);
            }}
            aria-current={
              selection.kind === 'smart' && selection.key === 'all-open'
                ? 'page'
                : undefined
            }
            className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
              selection.kind === 'smart' && selection.key === 'all-open'
                ? 'font-semibold text-[#141923]'
                : 'font-medium text-[#596273] hover:text-[#141923]'
            }`}
          >
            <Inbox
              className={`w-3.5 h-3.5 ${
                selection.kind === 'smart' && selection.key === 'all-open'
                  ? 'text-[#B81D38]'
                  : 'text-[#596273]'
              }`}
              aria-hidden="true"
            />
            <span>All Open</span>
            <span className="font-mono tabular-nums text-[11px] text-[#596273]">
              {counts.openTotal}
            </span>
            {selection.kind === 'smart' && selection.key === 'all-open' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
              />
            )}
          </button>

          {isStaff && (
            <button
              type="button"
              onClick={() => {
                setSelection({ kind: 'smart', key: 'assigned-to-me' });
                setOpenListMenu(null);
              }}
              aria-current={
                selection.kind === 'smart' && selection.key === 'assigned-to-me'
                  ? 'page'
                  : undefined
              }
              className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                selection.kind === 'smart' && selection.key === 'assigned-to-me'
                  ? 'font-semibold text-[#141923]'
                  : 'font-medium text-[#596273] hover:text-[#141923]'
              }`}
            >
              <User
                className={`w-3.5 h-3.5 ${
                  selection.kind === 'smart' && selection.key === 'assigned-to-me'
                    ? 'text-[#B81D38]'
                    : 'text-[#596273]'
                }`}
                aria-hidden="true"
              />
              <span>Assigned to Me</span>
              <span className="font-mono tabular-nums text-[11px] text-[#596273]">
                {counts.assignedToMe}
              </span>
              {selection.kind === 'smart' && selection.key === 'assigned-to-me' && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSelection({ kind: 'smart', key: 'completed' });
              setOpenListMenu(null);
            }}
            aria-current={
              selection.kind === 'smart' && selection.key === 'completed'
                ? 'page'
                : undefined
            }
            className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
              selection.kind === 'smart' && selection.key === 'completed'
                ? 'font-semibold text-[#141923]'
                : 'font-medium text-[#596273] hover:text-[#141923]'
            }`}
          >
            <CheckCircle2
              className={`w-3.5 h-3.5 ${
                selection.kind === 'smart' && selection.key === 'completed'
                  ? 'text-[#B81D38]'
                  : 'text-[#596273]'
              }`}
              aria-hidden="true"
            />
            <span>Completed</span>
            <span className="font-mono tabular-nums text-[11px] text-[#596273]">
              {counts.completed}
            </span>
            {selection.kind === 'smart' && selection.key === 'completed' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
              />
            )}
          </button>

          {/* Personal Lists Dropdown */}
          <div
            className="relative shrink-0"
            onMouseEnter={() => {
              clearListCloseTimer();
              setOpenListMenu('personal');
            }}
            onMouseLeave={scheduleListClose}
          >
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={openListMenu === 'personal'}
              onClick={() => {
                clearListCloseTimer();
                setOpenListMenu((prev) => (prev === 'personal' ? null : 'personal'));
              }}
              className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                activePersonalList || openListMenu === 'personal'
                  ? 'font-semibold text-[#141923]'
                  : 'font-medium text-[#596273] hover:text-[#141923]'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-[#596273]" aria-hidden="true" />
              <span>{activePersonalList ? activePersonalList.name : 'Personal Lists'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#596273] transition-transform duration-150 ${
                  openListMenu === 'personal' ? 'rotate-180 text-[#141923]' : ''
                }`}
                aria-hidden="true"
              />
              {activePersonalList && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                />
              )}
            </button>

            {openListMenu === 'personal' && (
              <div
                role="menu"
                onMouseEnter={clearListCloseTimer}
                onMouseLeave={scheduleListClose}
                className="absolute left-0 top-[calc(100%-2px)] z-40 min-w-[244px] bg-white border border-[#141923]/12 rounded-[8px] shadow-[0_14px_34px_-12px_rgba(20,25,35,0.16)] py-1.5"
              >
                {personalLists.map((list) => {
                  const active = selection.kind === 'list' && selection.listId === list.id;
                  const canDelete = personalLists.length > 1;
                  return (
                    <div
                      key={list.id}
                      className={`group px-3.5 py-2 flex items-center justify-between gap-2 text-[13px] ${
                        active
                          ? 'bg-[#F7F8FA] text-[#141923] font-semibold'
                          : 'text-[#141923] font-medium hover:bg-[#F7F8FA]'
                      }`}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setSelection({ kind: 'list', listId: list.id });
                          setOpenListMenu(null);
                        }}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            LIST_COLOR_DOT[list.color] || 'bg-[#B81D38]'
                          }`}
                        />
                        <span className="truncate">{list.name}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenListMenu(null);
                            openEditListModal(list);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 text-[#596273] hover:text-[#141923] cursor-pointer"
                          title="Rename list"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenListMenu(null);
                              setConfirmDeleteListId(list.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 text-[#596273] hover:text-[#B81D38] cursor-pointer"
                            title="Delete list"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                        <span className="font-mono tabular-nums text-[12px] text-[#596273] min-w-[16px] text-right">
                          {counts.byList.get(list.id) || 0}
                        </span>
                        {active && (
                          <Check
                            className="w-3.5 h-3.5 text-[#B81D38]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
                <div className="mt-1 pt-1 border-t border-[#141923]/10 px-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenListMenu(null);
                      openCreateListModal('personal');
                    }}
                    className="w-full px-2 py-1.5 rounded-[6px] text-[12px] font-medium text-[#B81D38] hover:bg-[#F7F8FA] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Personal List</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Shared Team Lists Dropdown (Staff only) */}
          {isStaff && (
            <div
              className="relative shrink-0"
              onMouseEnter={() => {
                clearListCloseTimer();
                setOpenListMenu('shared');
              }}
              onMouseLeave={scheduleListClose}
            >
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={openListMenu === 'shared'}
                onClick={() => {
                  clearListCloseTimer();
                  setOpenListMenu((prev) => (prev === 'shared' ? null : 'shared'));
                }}
                className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                  activeSharedList || openListMenu === 'shared'
                    ? 'font-semibold text-[#141923]'
                    : 'font-medium text-[#596273] hover:text-[#141923]'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#596273]" aria-hidden="true" />
                <span>{activeSharedList ? activeSharedList.name : 'Shared Team'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#596273] transition-transform duration-150 ${
                    openListMenu === 'shared' ? 'rotate-180 text-[#141923]' : ''
                  }`}
                  aria-hidden="true"
                />
                {activeSharedList && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                  />
                )}
              </button>

              {openListMenu === 'shared' && (
                <div
                  role="menu"
                  onMouseEnter={clearListCloseTimer}
                  onMouseLeave={scheduleListClose}
                  className="absolute right-0 sm:left-0 top-[calc(100%-2px)] z-40 min-w-[244px] bg-white border border-[#141923]/12 rounded-[8px] shadow-[0_14px_34px_-12px_rgba(20,25,35,0.16)] py-1.5"
                >
                  {sharedLists.map((list) => {
                    const active = selection.kind === 'list' && selection.listId === list.id;
                    return (
                      <div
                        key={list.id}
                        className={`group px-3.5 py-2 flex items-center justify-between gap-2 text-[13px] ${
                          active
                            ? 'bg-[#F7F8FA] text-[#141923] font-semibold'
                            : 'text-[#141923] font-medium hover:bg-[#F7F8FA]'
                        }`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setSelection({ kind: 'list', listId: list.id });
                            setOpenListMenu(null);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              LIST_COLOR_DOT[list.color] || 'bg-stone-500'
                            }`}
                          />
                          <span className="truncate">{list.name}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenListMenu(null);
                              openEditListModal(list);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 text-[#596273] hover:text-[#141923] cursor-pointer"
                            title="Edit team list"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenListMenu(null);
                              setConfirmDeleteListId(list.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 text-[#596273] hover:text-[#B81D38] cursor-pointer"
                            title="Delete team list"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                          <span className="font-mono tabular-nums text-[12px] text-[#596273] min-w-[16px] text-right">
                            {counts.byList.get(list.id) || 0}
                          </span>
                          {active && (
                            <Check
                              className="w-3.5 h-3.5 text-[#B81D38]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div className="mt-1 pt-1 border-t border-[#141923]/10 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenListMenu(null);
                        openCreateListModal('shared');
                      }}
                      className="w-full px-2 py-1.5 rounded-[6px] text-[12px] font-medium text-[#B81D38] hover:bg-[#F7F8FA] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Shared Team List</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Inline list delete confirmation */}
      {confirmDeleteListId && listMap.has(confirmDeleteListId) && (
        <div className="px-4 py-2.5 rounded-[8px] border border-[#B81D38]/25 bg-white text-[13px] flex flex-wrap items-center justify-between gap-2">
          <p className="text-[#141923]">
            Delete <span className="font-semibold">{listMap.get(confirmDeleteListId)?.name}</span>?
            Open tasks will move to your default list.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const id = confirmDeleteListId;
                setConfirmDeleteListId(null);
                await onDeleteTaskList(id);
              }}
              className="px-3 py-1 rounded-[6px] bg-[#B81D38] text-white text-[12px] font-semibold hover:opacity-90 cursor-pointer"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteListId(null)}
              className="px-2.5 py-1 text-[12px] text-[#596273] hover:text-[#141923] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Main Task Workspace + Optional Right-Hand Inspector */}
      <div className="flex-1 min-w-0 flex flex-col lg:flex-row gap-4">

      {/* Main Task Canvas */}
      <section className="flex-1 min-w-0 flex flex-col gap-3">
        {/* Top Header Card */}
        <div className="bg-white border border-[#D8E0EE] rounded-xl px-5 py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-semibold text-[#14204A] tracking-tight">
                  {headerTitle}
                </h1>
                {counts.overdue > 0 && selection.kind === 'smart' && selection.key === 'my-day' && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-red-600">
                    {counts.overdue} overdue
                  </span>
                )}
              </div>
              <p className="text-xs text-[#5C6B8A] mt-0.5">{headerSubtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlanModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#C8102E] text-white hover:bg-[#A51931] transition-colors"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Plan My Day</span>
                {counts.triageQueue > 0 && (
                  <span className="font-mono tabular-nums opacity-90">({counts.triageQueue})</span>
                )}
              </button>
            </div>
          </div>

          {/* Search & Filters row */}
          <div className="mt-3.5 pt-3 border-t border-[#E8EEF7] flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, notes, or linked orders..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-[#F8FAFD] text-[#14204A] placeholder:text-[#8A96B3] focus:bg-white focus:outline-none focus:border-[#C8102E]"
              />
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
              className="px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#44537A] focus:outline-none focus:border-[#C8102E]"
              aria-label="Filter by priority"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
            </select>

            {showAssigneeFilter && staffOptions.length > 0 && (
              <select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#44537A] focus:outline-none focus:border-[#C8102E]"
                aria-label="Filter by teammate"
              >
                <option value="all">All Teammates</option>
                <option value="__unassigned__">Unassigned</option>
                {staffOptions.map((s) => (
                  <option key={s.email} value={s.email.toLowerCase()}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            {selection.kind === 'list' && (
              <button
                type="button"
                onClick={() => setShowCompletedInList((prev) => !prev)}
                className={`px-2.5 py-1.5 text-xs rounded-md border transition-colors ${
                  showCompletedInList
                    ? 'border-[#1B2A5E] bg-[#1B2A5E] text-white'
                    : 'border-[#D8E0EE] bg-white text-[#44537A] hover:bg-[#F8FAFD]'
                }`}
              >
                {showCompletedInList ? 'Showing Completed' : 'Show Completed'}
              </button>
            )}
          </div>
        </div>

        {/* Inline Fast Task Capture Bar */}
        {!(selection.kind === 'smart' && selection.key === 'completed') && (
          <form
            onSubmit={handleInlineQuickAdd}
            className="bg-white border border-[#D8E0EE] rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 focus-within:border-[#C8102E] transition-colors"
          >
            <Plus className="w-4 h-4 text-[#C8102E] shrink-0" />
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder={
                selection.kind === 'list' && activeList
                  ? `Add a task to ${activeList.name}... (press Enter)`
                  : 'Add a task for today... (press Enter)'
              }
              maxLength={200}
              className="flex-1 min-w-[200px] text-sm text-[#14204A] placeholder:text-[#8A96B3] bg-transparent border-0 focus:outline-none focus:ring-0 py-1"
            />

            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-md border border-[#D8E0EE] overflow-hidden">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: 'tomorrow', label: 'Tomorrow' },
                    { id: 'someday', label: 'Someday' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setQuickSchedule(s.id)}
                    className={`px-2 py-1 text-[11px] font-medium transition-colors ${
                      quickSchedule === s.id
                        ? 'bg-[#1B2A5E] text-white'
                        : 'bg-white text-[#44537A] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {selection.kind === 'smart' && taskLists.length > 0 && (
                <select
                  value={quickListId}
                  onChange={(e) => setQuickListId(e.target.value)}
                  className="px-2 py-1 text-[11px] rounded-md border border-[#D8E0EE] bg-[#F8FAFD] text-[#44537A] focus:outline-none focus:border-[#C8102E]"
                  aria-label="Target list"
                >
                  {personalLists.length > 0 && (
                    <optgroup label="Personal">
                      {personalLists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {sharedLists.length > 0 && (
                    <optgroup label="Shared Team">
                      {sharedLists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              )}

              <button
                type="submit"
                disabled={quickBusy || !quickTitle.trim()}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#C8102E] text-white hover:bg-[#A51931] disabled:opacity-40 transition-colors"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {/* Task Lists / Smart Buckets */}
        {selection.kind === 'smart' && selection.key === 'my-day' ? (
          <div className="space-y-3">
            {visibleTasks.length === 0 ? (
              <div className="bg-white border border-[#D8E0EE] rounded-xl py-12 px-6 text-center">
                <Sun className="w-7 h-7 text-[#C8102E] mx-auto mb-2.5 opacity-80" />
                <h3 className="text-sm font-semibold text-[#14204A]">Clear slate for today</h3>
                <p className="text-xs text-[#5C6B8A] mt-1 max-w-sm mx-auto">
                  Add a follow-up above or press <span className="font-mono">Alt+T</span> from any
                  screen in OrderBook to capture tasks instantly.
                </p>
              </div>
            ) : (
              (['overdue', 'today', 'tomorrow', 'upcoming', 'someday'] as TaskSmartBucket[]).map(
                (bucketKey) => {
                  const items = bucketedTasks[bucketKey];
                  if (items.length === 0 && bucketKey !== 'today') return null;
                  const meta = BUCKET_META[bucketKey];
                  const collapsed = collapsedBuckets[bucketKey];

                  return (
                    <div
                      key={bucketKey}
                      className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedBuckets((prev) => ({
                            ...prev,
                            [bucketKey]: !prev[bucketKey],
                          }))
                        }
                        className="w-full px-4 py-2.5 bg-[#F8FAFD] border-b border-[#E8EEF7] flex items-center justify-between text-left"
                      >
                        <div className="flex items-center gap-2">
                          {collapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-[#5C6B8A]" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[#5C6B8A]" />
                          )}
                          <span className={`text-xs font-semibold uppercase tracking-wider ${meta.accentClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-[#5C6B8A]">
                          {items.length}
                        </span>
                      </button>

                      {!collapsed &&
                        (items.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-[#5C6B8A]">
                            No tasks scheduled for today yet. Use the bar above to add one.
                          </div>
                        ) : (
                          <div>{items.map(renderTaskRow)}</div>
                        ))}
                    </div>
                  );
                }
              )
            )}
          </div>
        ) : (
          <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
            {visibleTasks.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <CheckCircle2 className="w-7 h-7 text-stone-300 mx-auto mb-2.5" />
                <h3 className="text-sm font-semibold text-[#14204A]">No tasks in this view</h3>
                <p className="text-xs text-[#5C6B8A] mt-1">
                  {searchQuery
                    ? 'Try clearing your search or priority filter.'
                    : 'Capture a task using the quick-add bar above.'}
                </p>
              </div>
            ) : (
              <div>{visibleTasks.map(renderTaskRow)}</div>
            )}
          </div>
        )}
      </section>

      {/* Right-Hand Task Detail Slide-Over Inspector */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-stone-950/25 lg:static lg:inset-auto lg:bg-transparent lg:z-auto"
          onClick={() => setSelectedTaskId(null)}
        >
          <aside
            className="w-full max-w-md lg:w-88 xl:w-96 bg-white border-l lg:border border-[#D8E0EE] lg:rounded-xl h-full lg:h-auto lg:self-start flex flex-col overflow-y-auto max-h-screen lg:max-h-[calc(100vh-120px)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Inspector Header */}
            <div className="px-4 py-3 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onToggleTask(selectedTask)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                    selectedTask.status === 'completed'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-[#D8E0EE] bg-white text-[#14204A] hover:border-emerald-500 hover:text-emerald-700'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {selectedTask.status === 'completed' ? 'Completed' : 'Mark Complete'}
                </button>
                {inspectorSaving && (
                  <span className="text-[11px] text-[#5C6B8A]">Saving...</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskId(null)}
                className="p-1 rounded text-[#5C6B8A] hover:text-[#14204A] hover:bg-stone-100"
                aria-label="Close task inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inspector Body */}
            <div className="p-4 space-y-4">
              {/* Editable Title & Notes */}
              <div className="space-y-2">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onBlur={() => {
                    const clean = draftTitle.trim();
                    if (clean && clean !== selectedTask.title) {
                      void saveInspectorPatch({ title: clean });
                    } else if (!clean) {
                      setDraftTitle(selectedTask.title);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  maxLength={200}
                  className="w-full text-sm font-semibold text-[#14204A] bg-transparent border border-transparent hover:border-[#D8E0EE] focus:border-[#C8102E] focus:bg-white rounded-md px-2 py-1.5 -mx-2 focus:outline-none"
                />

                {isStaff && mentionParticipants.length > 0 ? (
                  <div className="space-y-1.5">
                    <MentionInput
                      value={draftNotes}
                      onChange={setDraftNotes}
                      participants={mentionParticipants}
                      multiline
                      rows={3}
                      maxLength={2000}
                      popupPlacement="bottom"
                      onSubmit={() => {
                        if (draftNotes.trim() !== (selectedTask.notes || '').trim()) {
                          void saveInspectorPatch({ notes: draftNotes.trim() });
                        }
                      }}
                      placeholder="Add notes, phone remarks, shade details… type @ to tag colleagues"
                      ariaLabel="Task notes with @mentions"
                      className="w-full text-xs text-[#44537A] placeholder:text-[#8A96B3] border border-[#D8E0EE] rounded-lg px-3 py-2 pr-8 bg-[#F8FAFD] focus:bg-white focus:outline-none focus:border-[#C8102E] resize-none"
                    />
                    {draftNotes.trim() !== (selectedTask.notes || '').trim() && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void saveInspectorPatch({ notes: draftNotes.trim() })}
                          className="text-[11px] font-semibold text-white bg-[#1B2A5E] hover:bg-[#14204A] px-2.5 py-1 rounded-md cursor-pointer"
                        >
                          Save Note
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    onBlur={() => {
                      if (draftNotes.trim() !== (selectedTask.notes || '').trim()) {
                        void saveInspectorPatch({ notes: draftNotes.trim() });
                      }
                    }}
                    placeholder="Add notes, phone remarks, shade details..."
                    maxLength={2000}
                    className="w-full text-xs text-[#44537A] placeholder:text-[#8A96B3] border border-[#D8E0EE] rounded-lg px-3 py-2 bg-[#F8FAFD] focus:bg-white focus:outline-none focus:border-[#C8102E] resize-none"
                  />
                )}
              </div>

              {/* Schedule */}
              <div className="space-y-2 pt-2 border-t border-[#E8EEF7]">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  Schedule
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { label: 'Today', date: todayIso, bucket: 'today' as TaskBucket },
                      { label: 'Tomorrow', date: tomorrowIso, bucket: 'tomorrow' as TaskBucket },
                      { label: '+7 Days', date: nextWeekIso, bucket: 'upcoming' as TaskBucket },
                      { label: 'Someday', date: '', bucket: 'someday' as TaskBucket },
                    ] as const
                  ).map((opt) => {
                    const isCurrent =
                      opt.date === selectedTask.dueDate &&
                      (opt.date !== '' || selectedTask.bucket === 'someday');
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          void saveInspectorPatch({ dueDate: opt.date, bucket: opt.bucket })
                        }
                        className={`py-1.5 text-[11px] font-medium rounded-md border transition-colors ${
                          isCurrent
                            ? 'border-[#C8102E] bg-[#C8102E]/10 text-[#C8102E]'
                            : 'border-[#D8E0EE] bg-white text-[#44537A] hover:bg-[#F8FAFD]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      value={selectedTask.dueDate || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        void saveInspectorPatch({
                          dueDate: val,
                          bucket: val ? 'upcoming' : 'someday',
                        });
                      }}
                      className="w-full pl-8 pr-2 py-1.5 font-mono text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="time"
                      value={selectedTask.dueTime || ''}
                      onChange={(e) => void saveInspectorPatch({ dueTime: e.target.value })}
                      className="w-full pl-8 pr-2 py-1.5 font-mono text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>
                </div>
              </div>

              {/* Priority & Recurrence */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E8EEF7]">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A] mb-1.5">
                    Priority
                  </label>
                  <div className="grid grid-cols-3 rounded-md border border-[#D8E0EE] overflow-hidden">
                    {TASK_PRIORITIES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void saveInspectorPatch({ priority: p })}
                        className={`py-1.5 text-[11px] font-medium capitalize transition-colors ${
                          selectedTask.priority === p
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
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A] mb-1.5">
                    Repeat
                  </label>
                  <select
                    value={selectedTask.recurrence}
                    onChange={(e) =>
                      void saveInspectorPatch({ recurrence: e.target.value as TaskRecurrence })
                    }
                    className="w-full px-2 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  >
                    {TASK_RECURRENCES.map((r) => (
                      <option key={r} value={r}>
                        {TASK_RECURRENCE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {selectedTask.recurrence !== 'none' && (
                <p className="text-[11px] text-[#5C6B8A] -mt-2">
                  Completing this task automatically schedules the next cycle with reset subtasks.
                </p>
              )}

              {/* List & Assignee */}
              <div className="space-y-2.5 pt-2 border-t border-[#E8EEF7]">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A] mb-1">
                    List
                  </label>
                  <select
                    value={selectedTask.listId}
                    onChange={(e) => void saveInspectorPatch({ listId: e.target.value })}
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

                {selectedTask.scope === 'shared' && staffOptions.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A] mb-1">
                      Assigned Teammate
                    </label>
                    <select
                      value={selectedTask.assigneeEmail || ''}
                      onChange={(e) => {
                        const email = e.target.value;
                        const match = staffOptions.find((s) => s.email === email);
                        void saveInspectorPatch({
                          assigneeUid: match?.uid || '',
                          assigneeName: match?.name || '',
                          assigneeEmail: match?.email || '',
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    >
                      <option value="">Unassigned</option>
                      {staffOptions.map((s) => (
                        <option key={s.email} value={s.email}>
                          {s.name} ({s.email})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Subtasks Checklist */}
              <div className="space-y-2 pt-2 border-t border-[#E8EEF7]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    Subtasks
                  </span>
                  {selectedTask.subtasks.length > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                      {selectedTask.subtasks.filter((s) => s.done).length}/
                      {selectedTask.subtasks.length}
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  {(Array.isArray(selectedTask.subtasks) ? selectedTask.subtasks : []).map(
                    (sub) => (
                      <div
                        key={sub.id}
                        className="group flex items-center gap-2 py-1 px-2 rounded-md hover:bg-[#F8FAFD]"
                      >
                        <button
                          type="button"
                          onClick={() => void handleToggleSubtask(sub.id)}
                          className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            sub.done
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-stone-300 hover:border-[#C8102E]'
                          }`}
                          aria-label={`Toggle subtask ${sub.title}`}
                        >
                          {sub.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </button>
                        <span
                          className={`text-xs flex-1 ${
                            sub.done ? 'line-through text-[#8A96B3]' : 'text-[#14204A]'
                          }`}
                        >
                          {sub.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSubtask(sub.id)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 text-[#5C6B8A] hover:text-red-600"
                          aria-label={`Remove subtask ${sub.title}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )
                  )}
                </div>

                <form onSubmit={handleAddSubtask} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    placeholder="+ Add a checklist step..."
                    maxLength={160}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-[#F8FAFD] focus:bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                  />
                  <button
                    type="submit"
                    disabled={!newSubtaskTitle.trim()}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#D8E0EE] bg-white text-[#14204A] hover:border-[#C8102E] disabled:opacity-40"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Manual Record Linker */}
              <div className="space-y-2 pt-2 border-t border-[#E8EEF7]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    <Link2 className="w-3 h-3" />
                    Linked OrderBook Record
                  </span>
                  {selectedTask.linkedEntityType && selectedTask.linkedEntityId && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLinkedEntity(
                          selectedTask.linkedEntityType,
                          selectedTask.linkedEntityId
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C8102E] hover:underline"
                    >
                      Open
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-4 rounded-md border border-[#D8E0EE] overflow-hidden">
                  {(
                    [
                      { id: '', label: 'None' },
                      { id: 'party', label: 'Party' },
                      { id: 'order', label: 'Order' },
                      { id: 'packing_slip', label: 'Slip' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id || 'none'}
                      type="button"
                      onClick={() => {
                        setLinkSearch('');
                        setDraftLinkType(opt.id);
                        if (opt.id === '') {
                          if (selectedTask.linkedEntityType || selectedTask.linkedEntityId) {
                            void saveInspectorPatch({
                              linkedEntityType: '',
                              linkedEntityId: '',
                              linkedEntityLabel: '',
                            });
                          }
                        }
                      }}
                      className={`py-1.5 text-[11px] font-medium transition-colors ${
                        draftLinkType === opt.id
                          ? 'bg-[#1B2A5E] text-white'
                          : 'bg-white text-[#44537A] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {draftLinkType && (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={linkSearch}
                      onChange={(e) => setLinkSearch(e.target.value)}
                      placeholder="Filter records..."
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-[#F8FAFD] focus:bg-white focus:outline-none focus:border-[#C8102E]"
                    />
                    <select
                      value={
                        selectedTask.linkedEntityType === draftLinkType
                          ? selectedTask.linkedEntityId || ''
                          : ''
                      }
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const match = inspectorLinkCandidates.find((c) => c.id === nextId);
                        void saveInspectorPatch({
                          linkedEntityType: match ? draftLinkType : '',
                          linkedEntityId: match ? match.id : '',
                          linkedEntityLabel: match ? match.label : '',
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    >
                      <option value="">Choose record to link...</option>
                      {selectedTask.linkedEntityType === draftLinkType &&
                        selectedTask.linkedEntityId &&
                        !inspectorLinkCandidates.some((c) => c.id === selectedTask.linkedEntityId) && (
                          <option value={selectedTask.linkedEntityId}>
                            {selectedTask.linkedEntityLabel || selectedTask.linkedEntityId}
                          </option>
                        )}
                      {inspectorLinkCandidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Delete Task */}
              <div className="pt-3 border-t border-[#E8EEF7] flex items-center justify-between">
                {confirmDeleteTaskId === selectedTask.id ? (
                  <div className="flex items-center gap-2 w-full justify-between">
                    <span className="text-xs text-red-700 font-medium">Delete this task?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const toDelete = selectedTask;
                          setSelectedTaskId(null);
                          await onDeleteTask(toDelete);
                        }}
                        className="px-2.5 py-1 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTaskId(null)}
                        className="px-2 py-1 text-xs text-[#5C6B8A] hover:text-[#14204A]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTaskId(selectedTask.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6B8A] hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Task
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
      </div>

      {/* Plan My Day Triage Modal */}
      <PlanMyDayModal
        isOpen={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        tasks={tasks}
        taskLists={taskLists}
        onTriageTask={onTriageTask}
        onOpenLinkedEntity={onOpenLinkedEntity}
      />

      {/* Create / Edit Task List Modal */}
      {listModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingList ? 'Edit Task List' : 'Create Task List'}
          onClick={() => setListModalOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white border border-[#D8E0EE] rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-[#C8102E]" />
                <h2 className="text-sm font-semibold text-[#14204A]">
                  {editingList ? 'Edit List' : 'New Task List'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setListModalOpen(false)}
                className="p-1 rounded text-[#5C6B8A] hover:text-[#14204A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveListModal} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#44537A] mb-1">List Name</label>
                <input
                  type="text"
                  autoFocus
                  value={listFormName}
                  onChange={(e) => setListFormName(e.target.value)}
                  placeholder="e.g. Urgent LR Follow-ups"
                  maxLength={60}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              {!editingList && isStaff && (
                <div>
                  <label className="block text-xs font-medium text-[#44537A] mb-1">
                    Visibility
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setListFormScope('personal')}
                      className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                        listFormScope === 'personal'
                          ? 'border-[#C8102E] bg-[#C8102E]/10 text-[#C8102E]'
                          : 'border-[#D8E0EE] bg-white text-[#44537A]'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Personal
                    </button>
                    <button
                      type="button"
                      onClick={() => setListFormScope('shared')}
                      className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                        listFormScope === 'shared'
                          ? 'border-[#C8102E] bg-[#C8102E]/10 text-[#C8102E]'
                          : 'border-[#D8E0EE] bg-white text-[#44537A]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Shared Team
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#44537A] mb-1.5">
                  Color Marker
                </label>
                <div className="flex items-center gap-2">
                  {TASK_LIST_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setListFormColor(c)}
                      className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-[11px] transition-colors ${
                        listFormColor === c
                          ? 'border-[#1B2A5E] bg-[#F8FAFD] text-[#14204A] font-semibold'
                          : 'border-[#D8E0EE] text-[#5C6B8A] hover:border-[#8EA2CC]'
                      }`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${LIST_COLOR_DOT[c]}`} />
                      <span className="sr-only sm:not-sr-only">{LIST_COLOR_LABEL[c]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setListModalOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-[#5C6B8A] hover:text-[#14204A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={listFormBusy || !listFormName.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C8102E] text-white hover:bg-[#A51931] disabled:opacity-50"
                >
                  {listFormBusy ? 'Saving...' : editingList ? 'Save Changes' : 'Create List'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
