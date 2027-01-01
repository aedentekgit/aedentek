import {
  useLiveSync,
  useBranch,
  BranchSelectField,
  D as toast,
  S as confirmModal,
  b as closeDrawer,
  c as EmptyState,
  g as SearchInput,
  h as StatusPill,
  m as PageHeader,
  r as Card,
  s as ModalDrawer,
  vt as Icon,
  w as openDrawer
} from './ui-D4_WaMI9.js';
import {
  jsx,
  jsxs,
  Fragment,
  useState,
  useEffect,
  useMemo,
  wfFetch,
  streamUploadFile,
  fmtDate,
  fmtTime,
  fmtDateTime,
  fetchClientOptions,
  getCurrentSessionUser,
  playNotifyChime,
  notifyDesktop
} from './workflow-shared.js';

const STATUS_META = {
  NEW: { label: 'New', tone: 'cobalt' },
  PENDING_ASSIGNMENT: { label: 'Pending Assignment', tone: 'amber' },
  ASSIGNED: { label: 'Assigned', tone: 'cobalt' },
  ACCEPTED: { label: 'Accepted', tone: 'teal' },
  IN_PROGRESS: { label: 'In Progress', tone: 'primary' },
  PAUSED: { label: 'Paused', tone: 'amber' },
  SUBMITTED_FOR_REVIEW: { label: 'For Review', tone: 'cobalt' },
  APPROVED: { label: 'Approved', tone: 'teal' },
  REVISION_REQUIRED: { label: 'Revision Required', tone: 'bad' },
  RESUBMITTED: { label: 'Resubmitted', tone: 'cobalt' },
  COMPLETED: { label: 'Completed', tone: 'good' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' }
};

const PRIORITY_TONE = { LOW: 'slate', MEDIUM: 'cobalt', HIGH: 'amber', URGENT: 'bad' };

function TaskFormDrawer({ task = null, clients = [], assignees = [], defaultBranch = '', onDone }) {
  const editing = Boolean(task);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [v, setV] = useState({
    title: task?.title || '',
    description: task?.description || '',
    category: task?.category || 'General',
    priority: task?.priority || 'MEDIUM',
    clientId: task?.clientId || '',
    branch: task?.branch || defaultBranch || '',
    dueDate: task?.dueDate || '',
    dueTime: task?.dueTime || '18:00',
    assignedToId: task?.assignedToId || '',
    requiresMgmtApproval: Boolean(task?.requiresMgmtApproval),
    referenceFiles: task?.referenceFiles || []
  });

  const handleUpload = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const up = await streamUploadFile(file);
      setV((prev) => ({
        ...prev,
        referenceFiles: [...prev.referenceFiles, { name: up.originalName, url: up.url, contentType: up.contentType, size: up.sizeBytes }]
      }));
      toast('Reference file attached', { icon: 'check' });
    } catch (e) {
      toast(e.message || 'Upload failed', { icon: 'x' });
    } finally {
      setUploading(false);
    }
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!v.title.trim()) return toast('Task title is required', { icon: 'x' });
    setSaving(true);
    const res = await wfFetch(editing ? `/api/tasks/${task._id}` : '/api/tasks', {
      method: editing ? 'PUT' : 'POST',
      body: JSON.stringify(v)
    });
    setSaving(false);
    if (res.ok) {
      toast(res.data?.message || 'Task saved', { icon: 'check' });
      closeDrawer();
      onDone?.();
    } else {
      toast(res.data?.message || 'Could not save task', { icon: 'x' });
    }
  };

  return jsx(ModalDrawer, {
    title: editing ? `Edit ${task.taskCode}` : 'New Workflow Task',
    sub: editing ? 'Updating due date re-arms overdue escalation notifications.' : 'Linked directly to your CRM Client & Branch scope.',
    foot: jsxs(Fragment, {
      children: [
        jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Cancel' }),
        jsx('button', { type: 'submit', form: 'wf-task-form', className: 'btn btn--primary', disabled: saving, children: saving ? 'Saving…' : editing ? 'Save Task' : 'Create Task' })
      ]
    }),
    children: jsxs('form', {
      id: 'wf-task-form',
      onSubmit: submit,
      className: 'acct-stack',
      children: [
        jsxs('div', {
          className: 'form-grid',
          children: [
            jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Title *' }), jsx('input', { className: 'input', value: v.title, onChange: (e) => setV((p) => ({ ...p, title: e.target.value })), placeholder: 'e.g. Monthly Campaign Creative & Landing Page' })] }),
            jsxs('label', {
              className: 'field',
              children: [
                jsx('span', { className: 'field__label', children: 'Client' }),
                jsxs('select', {
                  className: 'select',
                  value: v.clientId,
                  onChange: (e) => {
                    const cid = e.target.value;
                    const cl = clients.find((c) => c.id === cid);
                    setV((p) => ({ ...p, clientId: cid, branch: cl?.branch || p.branch }));
                  },
                  children: [
                    jsx('option', { value: '', children: 'Select client (optional)…' }),
                    ...clients.map((c) => jsx('option', { key: c.id, value: c.id, children: c.name }))
                  ]
                })
              ]
            }),
            jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Branch' }), jsx(BranchSelectField, { value: v.branch, onChange: (br) => setV((p) => ({ ...p, branch: br })) })] }),
            jsxs('label', {
              className: 'field',
              children: [
                jsx('span', { className: 'field__label', children: 'Priority' }),
                jsxs('select', {
                  className: 'select',
                  value: v.priority,
                  onChange: (e) => setV((p) => ({ ...p, priority: e.target.value })),
                  children: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => jsx('option', { key: p, value: p, children: p }))
                })
              ]
            }),
            jsxs('label', {
              className: 'field',
              children: [
                jsx('span', { className: 'field__label', children: 'Category' }),
                jsx('input', { className: 'input', value: v.category, onChange: (e) => setV((p) => ({ ...p, category: e.target.value })), placeholder: 'Design / Dev / SEO / Media' })
              ]
            }),
            jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Due Date' }), jsx('input', { className: 'input', type: 'date', value: v.dueDate, onChange: (e) => setV((p) => ({ ...p, dueDate: e.target.value })) })] }),
            jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Due Time' }), jsx('input', { className: 'input', type: 'time', value: v.dueTime, onChange: (e) => setV((p) => ({ ...p, dueTime: e.target.value })) })] }),
            !editing
              ? jsxs('label', {
                  className: 'field span-2',
                  children: [
                    jsx('span', { className: 'field__label', children: 'Assign Directly (optional)' }),
                    jsxs('select', {
                      className: 'select',
                      value: v.assignedToId,
                      onChange: (e) => setV((p) => ({ ...p, assignedToId: e.target.value })),
                      children: [
                        jsx('option', { value: '', children: 'Leave unassigned (NEW)…' }),
                        ...assignees.map((a) => jsx('option', { key: a.id, value: a.id, children: `${a.name} (${a.role})` }))
                      ]
                    })
                  ]
                })
              : null,
            jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Description' }), jsx('textarea', { className: 'input', rows: 3, style: { height: 'auto', padding: 10 }, value: v.description, onChange: (e) => setV((p) => ({ ...p, description: e.target.value })), placeholder: 'Detailed instructions & scope…' })] }),
            jsxs('label', {
              className: 'field span-2',
              style: { flexDirection: 'row', alignItems: 'center', gap: 10 },
              children: [
                jsx('input', { type: 'checkbox', checked: v.requiresMgmtApproval, onChange: (e) => setV((p) => ({ ...p, requiresMgmtApproval: e.target.checked })) }),
                jsx('span', { children: 'Require 2-step Management Final Approval (APPROVED -> Final Approve -> COMPLETED)' })
              ]
            }),
            jsxs('div', {
              className: 'field span-2',
              children: [
                jsx('span', { className: 'field__label', children: 'Reference Files' }),
                jsxs('div', {
                  style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
                  children: [
                    jsxs('label', {
                      className: 'btn btn--ghost btn--sm',
                      children: [uploading ? 'Uploading…' : 'Attach File', jsx('input', { type: 'file', style: { display: 'none' }, onChange: handleUpload })]
                    }),
                    ...v.referenceFiles.map((f, idx) =>
                      jsxs('span', {
                        key: `${f.url}-${idx}`,
                        className: 'pill',
                        children: [f.name, ' ', jsx('button', { type: 'button', onClick: () => setV((p) => ({ ...p, referenceFiles: p.referenceFiles.filter((_, i) => i !== idx) })), style: { border: 0, background: 'transparent', cursor: 'pointer' }, children: '×' })]
                      })
                    )
                  ]
                })
              ]
            })
          ]
        })
      ]
    })
  });
}

function TaskDetailDrawer({ taskId, clients, assignees, onChanged }) {
  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [assignId, setAssignId] = useState('');
  const [assignPriority, setAssignPriority] = useState('');
  const [assignDueDate, setAssignDueDate] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [assignFiles, setAssignFiles] = useState([]);
  const [pauseReason, setPauseReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [submitNotes, setSubmitNotes] = useState('');
  const [submitFiles, setSubmitFiles] = useState([]);
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [reviewFiles, setReviewFiles] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [commentFiles, setCommentFiles] = useState([]);
  const [replyParentId, setReplyParentId] = useState('');

  const load = async () => {
    const res = await wfFetch(`/api/tasks/${taskId}`);
    setLoading(false);
    if (res.ok && res.data?.data) {
      setTask(res.data.data);
      setAssignId(res.data.data.assignedToId || '');
      setAssignPriority(res.data.data.internalPriority || '');
      setAssignDueDate(res.data.data.internalDueDate || '');
      setAssignNotes(res.data.data.internalInstructions || '');
      setAssignFiles(res.data.data.internalFiles || []);
      if (res.data.data.unreadComments > 0) {
        wfFetch(`/api/tasks/${taskId}/comments/read`, { method: 'POST' }).catch(() => {});
      }
    }
  };

  useEffect(() => { load(); }, [taskId]);
  useLiveSync(() => { load(); }, ['tasks']);

  const runTransition = async (action, extra = {}) => {
    const res = await wfFetch(`/api/tasks/${taskId}/transition`, {
      method: 'POST',
      body: JSON.stringify({ action, ...extra })
    });
    if (res.ok) {
      toast(res.data?.message || 'Updated', { icon: 'check' });
      setTask(res.data.data);
      setPauseReason('');
      setCancelReason('');
      onChanged?.();
    } else {
      toast(res.data?.message || 'Action failed', { icon: 'x' });
    }
  };

  const attachTaskFile = async (ev, setter, label = 'File attached') => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const up = await streamUploadFile(file);
      setter((prev) => [...prev, { name: up.originalName, url: up.url, contentType: up.contentType, size: up.sizeBytes }]);
      toast(label, { icon: 'check' });
    } catch (e) {
      toast(e.message || 'Upload failed', { icon: 'x' });
    }
  };

  const submitDeliverable = async (ev) => {
    ev.preventDefault();
    const res = await wfFetch(`/api/tasks/${taskId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ notes: submitNotes, files: submitFiles })
    });
    if (res.ok) {
      toast(res.data?.message || 'Deliverable submitted', { icon: 'check' });
      setTask(res.data.data);
      setSubmitNotes('');
      setSubmitFiles([]);
      onChanged?.();
    } else {
      toast(res.data?.message || 'Submission failed', { icon: 'x' });
    }
  };

  const reviewTask = async (decision) => {
    const res = await wfFetch(`/api/tasks/${taskId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, feedback: reviewFeedback, files: reviewFiles })
    });
    if (res.ok) {
      toast(res.data?.message || 'Review saved', { icon: 'check' });
      setTask(res.data.data);
      setReviewFeedback('');
      setReviewFiles([]);
      onChanged?.();
    } else {
      toast(res.data?.message || 'Review failed', { icon: 'x' });
    }
  };

  const sendComment = async (ev) => {
    ev.preventDefault();
    if (!commentText.trim() && !commentFiles.length) return;
    const res = await wfFetch(`/api/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ text: commentText, parentId: replyParentId, files: commentFiles })
    });
    if (res.ok) {
      setTask(res.data.data);
      setCommentText('');
      setCommentFiles([]);
      setReplyParentId('');
      onChanged?.();
    } else {
      toast(res.data?.message || 'Failed to post comment', { icon: 'x' });
    }
  };

  const removeTask = async (permanent = false) => {
    const ok = await confirmModal({
      title: permanent ? 'Permanently delete task?' : 'Move task to Trash?',
      body: permanent ? 'This removes the task and all uploaded files forever.' : 'You can restore soft-deleted tasks from the Trash filter.',
      confirmLabel: permanent ? 'Delete Permanently' : 'Move to Trash',
      danger: true
    });
    if (!ok) return;
    const res = await wfFetch(`/api/tasks/${taskId}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
    if (res.ok) {
      toast(res.data?.message || 'Deleted', { icon: 'check' });
      closeDrawer();
      onChanged?.();
    } else {
      toast(res.data?.message || 'Delete failed', { icon: 'x' });
    }
  };

  if (loading || !task) {
    return jsx(ModalDrawer, { title: 'Task Details', children: jsx('p', { className: 'muted', children: 'Loading task workflow…' }) });
  }

  const stMeta = STATUS_META[task.status] || { label: task.status, tone: 'slate' };
  const canSubmit = ['IN_PROGRESS', 'ACCEPTED', 'ASSIGNED', 'REVISION_REQUIRED'].includes(task.status);
  const canReview = ['SUBMITTED_FOR_REVIEW', 'RESUBMITTED'].includes(task.status);
  const canFinal = task.status === 'APPROVED';

  return jsx(ModalDrawer, {
    title: `${task.taskCode} · ${task.title}`,
    sub: `${task.clientName || 'Internal'} · Branch: ${task.branch || 'All Branches'}`,
    foot: jsxs(Fragment, {
      children: [
        !task.deletedAt
          ? jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => openDrawer(jsx(TaskFormDrawer, { task, clients, assignees, onDone: onChanged })), children: 'Edit / Deadline' })
          : jsx('button', { type: 'button', className: 'btn btn--primary', onClick: async () => { const r = await wfFetch(`/api/tasks/${task._id}/restore`, { method: 'POST' }); if (r.ok) { toast('Restored', { icon: 'check' }); load(); onChanged?.(); } }, children: 'Restore Task' }),
        jsx('button', { type: 'button', className: 'btn btn--ghost', style: { color: 'var(--bad, #c0392b)' }, onClick: () => removeTask(Boolean(task.deletedAt)), children: task.deletedAt ? 'Delete Forever' : 'Trash' }),
        jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Close' })
      ]
    }),
    children: jsxs('div', {
      className: 'acct-stack',
      children: [
        jsxs('div', {
          style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
          children: [
            jsx(StatusPill, { tone: stMeta.tone, children: stMeta.label }),
            jsx(StatusPill, { tone: PRIORITY_TONE[task.priority] || 'cobalt', children: task.priority }),
            task.isOverdue ? jsx(StatusPill, { tone: 'bad', children: 'OVERDUE' }) : null,
            task.requiresMgmtApproval ? jsx(StatusPill, { tone: 'amber', children: '2-Step Final Approval' }) : null,
            jsx('span', { className: 'muted', style: { fontSize: 12 }, children: `Due: ${task.dueDate ? fmtDate(task.dueDate) : 'None'}${task.dueTime ? ' ' + fmtTime(task.dueTime) : ''}` })
          ]
        }),
        task.description ? jsx('p', { style: { margin: 0, lineHeight: 1.5 }, children: task.description }) : null,
        task.pauseReason ? jsxs('div', { className: 'card', style: { padding: 10 }, children: [jsx('b', { children: 'Paused Reason: ' }), task.pauseReason] }) : null,
        task.cancelReason ? jsxs('div', { className: 'card', style: { padding: 10 }, children: [jsx('b', { children: 'Cancel Reason: ' }), task.cancelReason] }) : null,

        // Workflow Action Controls
        !task.deletedAt && !['COMPLETED', 'CANCELLED'].includes(task.status)
          ? jsxs('div', {
              className: 'card',
              style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 10 },
              children: [
                jsx('b', { children: 'Workflow Actions' }),
                jsxs('div', {
                  style: { display: 'flex', gap: 8, flexWrap: 'wrap' },
                  children: [
                    task.status === 'NEW' ? jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => runTransition('acknowledge'), children: 'Acknowledge (Pending)' }) : null,
                    ['NEW', 'PENDING_ASSIGNMENT', 'ASSIGNED'].includes(task.status) ? jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => runTransition('accept'), children: 'Accept Task' }) : null,
                    ['NEW', 'PENDING_ASSIGNMENT', 'ASSIGNED', 'ACCEPTED', 'PAUSED', 'REVISION_REQUIRED'].includes(task.status) ? jsx('button', { type: 'button', className: 'btn btn--primary btn--sm', onClick: () => runTransition('start'), children: task.status === 'PAUSED' ? 'Resume Task' : 'Start Work' }) : null
                  ]
                }),
                jsxs('div', {
                  style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
                  children: [
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 160, flex: '1 1 160px' },
                      value: assignId,
                      onChange: (e) => setAssignId(e.target.value),
                      children: [
                        jsx('option', { value: '', children: 'Select assignee…' }),
                        ...assignees.map((a) => jsx('option', { key: a.id, value: a.id, children: `${a.name} (${a.role})` }))
                      ]
                    }),
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 130 },
                      value: assignPriority,
                      onChange: (e) => setAssignPriority(e.target.value),
                      children: [
                        jsx('option', { value: '', children: 'Internal priority…' }),
                        ...['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((p) => jsx('option', { key: p, value: p, children: p }))
                      ]
                    }),
                    jsx('input', { className: 'input', type: 'date', style: { width: 'auto', minWidth: 135 }, value: assignDueDate, onChange: (e) => setAssignDueDate(e.target.value) }),
                    jsx('input', { className: 'input', style: { flex: '1 1 160px', minWidth: 150 }, placeholder: 'Internal instructions…', value: assignNotes, onChange: (e) => setAssignNotes(e.target.value) }),
                    jsxs('label', { className: 'btn btn--ghost btn--sm', children: ['Attach', jsx('input', { type: 'file', style: { display: 'none' }, onChange: (e) => attachTaskFile(e, setAssignFiles, 'Instruction file attached') })] }),
                    ...assignFiles.map((f, i) => jsx('span', { key: i, className: 'pill', children: f.name })),
                    jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => runTransition(task.assignedToId ? 'reassign' : 'assign', { assignedToId: assignId, internalPriority: assignPriority, internalDueDate: assignDueDate, internalInstructions: assignNotes, internalFiles: assignFiles }), children: task.assignedToId ? 'Reassign' : 'Assign' })
                  ]
                }),
                task.status === 'IN_PROGRESS'
                  ? jsxs('div', {
                      style: { display: 'flex', gap: 8 },
                      children: [
                        jsx('input', { className: 'input', style: { flex: 1 }, placeholder: 'Reason to pause (required)…', value: pauseReason, onChange: (e) => setPauseReason(e.target.value) }),
                        jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => runTransition('pause', { reason: pauseReason }), children: 'Pause' })
                      ]
                    })
                  : null,
                jsxs('div', {
                  style: { display: 'flex', gap: 8 },
                  children: [
                    jsx('input', { className: 'input', style: { flex: 1 }, placeholder: 'Cancel reason (required)…', value: cancelReason, onChange: (e) => setCancelReason(e.target.value) }),
                    jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', style: { color: 'var(--bad, #c0392b)' }, onClick: () => runTransition('cancel', { reason: cancelReason }), children: 'Cancel Task' })
                  ]
                })
              ]
            })
          : null,

        // Submit Deliverable (v1, v2...)
        !task.deletedAt && canSubmit
          ? jsxs('form', {
              className: 'card',
              style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
              onSubmit: submitDeliverable,
              children: [
                jsx('b', { children: `Submit Deliverable (v${(task.revisions || []).length + 1})` }),
                jsx('textarea', { className: 'input', rows: 2, style: { height: 'auto', padding: 8 }, placeholder: 'Deliverable summary & notes…', value: submitNotes, onChange: (e) => setSubmitNotes(e.target.value) }),
                jsxs('div', {
                  style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
                  children: [
                    jsxs('label', { className: 'btn btn--ghost btn--sm', children: ['Attach Deliverable', jsx('input', { type: 'file', style: { display: 'none' }, onChange: (e) => attachTaskFile(e, setSubmitFiles, 'Deliverable file attached') })] }),
                    ...submitFiles.map((f, i) => jsx('span', { key: i, className: 'pill', children: f.name })),
                    jsx('button', { type: 'submit', className: 'btn btn--primary btn--sm', style: { marginLeft: 'auto' }, children: task.status === 'REVISION_REQUIRED' ? 'Resubmit Deliverable' : 'Submit for Review' })
                  ]
                })
              ]
            })
          : null,

        // Reviewer Approval / Revision Request
        !task.deletedAt && (canReview || canFinal)
          ? jsxs('div', {
              className: 'card',
              style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
              children: [
                jsx('b', { children: canFinal ? 'Final Management Approval' : 'Review Deliverable' }),
                jsx('input', { className: 'input', placeholder: 'Reviewer feedback / approval notes (required for revision)…', value: reviewFeedback, onChange: (e) => setReviewFeedback(e.target.value) }),
                jsxs('div', {
                  style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
                  children: [
                    jsxs('label', { className: 'btn btn--ghost btn--sm', children: ['Attach Feedback File', jsx('input', { type: 'file', style: { display: 'none' }, onChange: (e) => attachTaskFile(e, setReviewFiles, 'Review file attached') })] }),
                    ...reviewFiles.map((f, i) => jsx('span', { key: i, className: 'pill', children: f.name })),
                    canReview ? jsx('button', { type: 'button', className: 'btn btn--primary btn--sm', onClick: () => reviewTask('approve'), children: task.requiresMgmtApproval ? 'Approve (Stage 1)' : 'Approve & Complete' }) : null,
                    canFinal ? jsx('button', { type: 'button', className: 'btn btn--primary btn--sm', onClick: () => reviewTask('final_approve'), children: 'Give Final Approval' }) : null,
                    jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', style: { color: 'var(--bad, #c0392b)' }, onClick: () => reviewTask('request_revision'), children: 'Request Revision' })
                  ]
                })
              ]
            })
          : null,

        // Deliverable Version History
        jsxs('div', {
          className: 'card',
          style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
          children: [
            jsx('b', { children: `Deliverable Versions (${(task.revisions || []).length})` }),
            !(task.revisions || []).length
              ? jsx('small', { className: 'muted', children: 'No deliverables submitted yet.' })
              : (task.revisions || []).slice().reverse().map((rev) =>
                  jsxs('div', {
                    key: rev.version,
                    style: { padding: 8, border: '1px solid var(--line)', borderRadius: 10 },
                    children: [
                      jsxs('div', {
                        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
                        children: [
                          jsx('b', { children: `v${rev.version} · ${rev.submittedByName}` }),
                          jsx(StatusPill, { tone: rev.outcome.includes('Approved') ? 'good' : rev.outcome.includes('Revision') ? 'bad' : 'cobalt', children: rev.outcome })
                        ]
                      }),
                      rev.notes ? jsx('p', { style: { margin: '4px 0', fontSize: 13 }, children: rev.notes }) : null,
                      rev.reviewerNotes ? jsx('p', { style: { margin: '4px 0', fontSize: 12, color: 'var(--muted)' }, children: `Review (${rev.reviewerName}): ${rev.reviewerNotes}` }) : null,
                      (rev.files || []).length
                        ? jsxs('div', {
                            style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 },
                            children: rev.files.map((f, i) => jsx('a', { key: i, href: f.url, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn--ghost btn--sm', children: f.name }))
                          })
                        : null,
                      (rev.reviewFiles || []).length
                        ? jsxs('div', {
                            style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 },
                            children: rev.reviewFiles.map((f, i) => jsx('a', { key: `rf-${i}`, href: f.url, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn--ghost btn--sm', children: `Review: ${f.name}` }))
                          })
                        : null
                    ]
                  })
                )
          ]
        }),

        // Threaded Comments with @Mentions
        jsxs('div', {
          className: 'card',
          style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
          children: [
            jsx('b', { children: `Comments (${(task.comments || []).length})` }),
            (task.comments || []).map((c) =>
              jsxs('div', {
                key: c.id,
                style: { padding: 8, borderLeft: c.parentId ? '3px solid var(--primary)' : '3px solid var(--line)', paddingLeft: 10 },
                children: [
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: 12 },
                    children: [
                      jsx('b', { children: `${c.authorName} (${c.authorRole || 'User'})` }),
                      jsx('span', { className: 'muted', children: fmtDateTime(c.createdAt) })
                    ]
                  }),
                  jsx('div', { style: { marginTop: 3 }, children: c.text }),
                  (c.files || []).length
                    ? jsxs('div', {
                        style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 },
                        children: c.files.map((f, i) => jsx('a', { key: i, href: f.url, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn--ghost btn--sm', children: f.name }))
                      })
                    : null,
                  jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', style: { marginTop: 4, fontSize: 11 }, onClick: () => setReplyParentId(c.id), children: 'Reply' })
                ]
              })
            ),
            jsxs('form', {
              onSubmit: sendComment,
              style: { display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap', alignItems: 'center' },
              children: [
                jsx('input', {
                  className: 'input',
                  style: { flex: '1 1 200px' },
                  value: commentText,
                  onChange: (e) => setCommentText(e.target.value),
                  placeholder: replyParentId ? 'Replying to thread (use @username to mention)…' : 'Add comment (use @username to mention)…'
                }),
                jsxs('label', { className: 'btn btn--ghost btn--sm', children: ['Attach', jsx('input', { type: 'file', style: { display: 'none' }, onChange: (e) => attachTaskFile(e, setCommentFiles, 'Comment file attached') })] }),
                ...commentFiles.map((f, i) => jsx('span', { key: i, className: 'pill', children: f.name })),
                replyParentId ? jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => setReplyParentId(''), children: 'Clear' }) : null,
                jsx('button', { type: 'submit', className: 'btn btn--primary btn--sm', children: 'Send' })
              ]
            })
          ]
        }),

        // Audit / Transition Timeline
        (task.history || []).length
          ? jsxs('div', {
              className: 'card',
              style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 6 },
              children: [
                jsx('b', { children: `Workflow History (${task.history.length})` }),
                task.history.slice().reverse().map((h, i) =>
                  jsxs('div', {
                    key: i,
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8 },
                    children: [
                      jsx('span', { children: `${h.action}: ${h.fromStatus ? `${h.fromStatus} -> ` : ''}${h.toStatus}${h.note ? ` · ${h.note}` : ''}` }),
                      jsx('span', { className: 'muted', style: { whiteSpace: 'nowrap' }, children: `${h.byName || 'System'} · ${fmtDateTime(h.at)}` })
                    ]
                  })
                )
              ]
            })
          : null
      ]
    })
  });
}

export default function TasksWorkflowPage() {
  const { activeBranch } = useBranch();
  const me = getCurrentSessionUser();
  const [tasks, setTasks] = useState([]);
  const [counts, setCounts] = useState({});
  const [clients, setClients] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [clientFilter, setClientFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [trashOnly, setTrashOnly] = useState(false);

  const load = async () => {
    const params = new URLSearchParams();
    if (activeBranch && !/^all/i.test(activeBranch)) params.set('branch', activeBranch);
    if (clientFilter !== 'ALL') params.set('clientId', clientFilter);
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (overdueOnly) params.set('overdue', '1');
    if (trashOnly) params.set('includeDeleted', '1');
    if (q.trim()) params.set('q', q.trim());

    const [tRes, cOpts, aRes] = await Promise.all([
      wfFetch(`/api/tasks?${params.toString()}`),
      fetchClientOptions(),
      wfFetch('/api/tasks/assignees')
    ]);
    setLoading(false);
    if (tRes.ok) {
      setTasks(Array.isArray(tRes.data?.data) ? tRes.data.data : []);
      setCounts(tRes.data?.counts || {});
    }
    setClients(cOpts);
    if (aRes.ok && Array.isArray(aRes.data?.data)) setAssignees(aRes.data.data);
  };

  useEffect(() => { load(); }, [activeBranch, clientFilter, statusFilter, overdueOnly, trashOnly, q]);
  useLiveSync((ev) => {
    load();
    if (ev?._fromRemote && (!ev.actorId || ev.actorId !== String(me.id || ''))) {
      playNotifyChime();
      notifyDesktop('Task Workflow Updated', 'A CRM task was updated');
    }
  }, ['tasks', 'projects', 'clients']);

  const kpis = useMemo(() => {
    const openCnt = tasks.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)).length;
    const revCnt = tasks.filter((t) => ['SUBMITTED_FOR_REVIEW', 'RESUBMITTED', 'APPROVED'].includes(t.status)).length;
    const doneCnt = tasks.filter((t) => t.status === 'COMPLETED').length;
    return [
      { label: 'Total Tasks', value: tasks.length, foot: 'Filtered scope', tone: 'cobalt' },
      { label: 'Open / Active', value: openCnt, foot: 'Pending & in progress', tone: 'primary' },
      { label: 'In Review / Approved', value: revCnt, foot: 'Awaiting closure', tone: 'amber' },
      { label: 'Completed', value: doneCnt, foot: 'Final approved', tone: 'good' },
      { label: 'Overdue', value: counts.overdue || 0, foot: 'Past due target', tone: 'bad' }
    ];
  }, [tasks, counts]);

  return jsxs('div', {
    className: 'page tasks-wf',
    style: { display: 'flex', flexDirection: 'column', gap: 16 },
    children: [
      jsx(PageHeader, {
        crumbs: [{ label: 'Workspace' }, { label: 'Tasks & Workflow' }],
        title: 'Tasks & Workflow',
        sub: 'Client task requests, assignments, versioned deliverables, revisions, and approvals.'
      }),
      jsxs('div', {
        className: 'kpis',
        children: kpis.map((k) =>
          jsxs('div', {
            key: k.label,
            className: `kpi kpi--${k.tone}`,
            style: { minHeight: 98, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' },
            children: [
              jsx('span', { className: 'kpi__label', children: k.label }),
              jsx('b', { className: 'kpi__value', children: k.value }),
              jsx('span', { className: 'kpi__foot', children: k.foot })
            ]
          })
        )
      }),
      jsx(Card, {
        flush: true,
        children: jsxs(Fragment, {
          children: [
            jsxs('div', {
              className: 'toolbar',
              style: { padding: '14px 18px', marginBottom: 0, borderBottom: '1px solid var(--line)', gap: 10 },
              children: [
                jsx(SearchInput, { value: q, onChange: setQ, placeholder: 'Search task ID, title, client…' }),
                jsxs('select', {
                  className: 'select',
                  style: { width: 'auto', minWidth: 150 },
                  value: clientFilter,
                  onChange: (e) => setClientFilter(e.target.value),
                  children: [
                    jsx('option', { value: 'ALL', children: 'All Clients' }),
                    ...clients.map((c) => jsx('option', { key: c.id, value: c.id, children: c.name }))
                  ]
                }),
                jsxs('select', {
                  className: 'select',
                  style: { width: 'auto', minWidth: 140 },
                  value: statusFilter,
                  onChange: (e) => setStatusFilter(e.target.value),
                  children: [
                    jsx('option', { value: 'ALL', children: 'All Statuses' }),
                    ...Object.entries(STATUS_META).map(([k, v]) => jsx('option', { key: k, value: k, children: v.label }))
                  ]
                }),
                jsx('button', { type: 'button', className: `btn btn--sm ${overdueOnly ? 'btn--primary' : 'btn--ghost'}`, onClick: () => setOverdueOnly((v) => !v), children: 'Overdue' }),
                jsx('button', { type: 'button', className: `btn btn--sm ${trashOnly ? 'btn--primary' : 'btn--ghost'}`, onClick: () => setTrashOnly((v) => !v), children: trashOnly ? 'Showing Deleted' : 'Deleted' }),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  style: { marginLeft: 'auto' },
                  onClick: () => openDrawer(jsx(TaskFormDrawer, { clients, assignees, defaultBranch: activeBranch, onDone: load })),
                  children: [jsx(Icon, { name: 'plus' }), ' New Task']
                })
              ]
            }),
            !loading && !tasks.length
              ? jsx('div', { style: { padding: 24 }, children: jsx(EmptyState, { icon: 'check', title: trashOnly ? 'No deleted tasks' : 'No matching tasks', text: 'Create a workflow task or clear active filters.' }) })
              : jsx('div', {
                  className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table table--stack',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { children: 'Task ID' }),
                            jsx('th', { children: 'Title' }),
                            jsx('th', { children: 'Client' }),
                            jsx('th', { children: 'Priority' }),
                            jsx('th', { children: 'Status' }),
                            jsx('th', { children: 'Assignee' }),
                            jsx('th', { children: 'Due' }),
                            jsx('th', { children: 'Version' }),
                            jsx('th', { children: 'Actions' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: tasks.map((t) => {
                          const sm = STATUS_META[t.status] || { label: t.status, tone: 'slate' };
                          return jsxs('tr', {
                            key: t._id,
                            children: [
                              jsx('td', { 'data-label': 'Task ID', children: jsx('b', { children: t.taskCode }) }),
                              jsx('td', {
                                'data-label': 'Title',
                                children: jsxs('div', {
                                  children: [
                                    jsx('b', { children: t.title }),
                                    t.isOverdue ? jsxs('span', { style: { marginLeft: 6 }, children: [jsx(StatusPill, { tone: 'bad', children: 'OVERDUE' })] }) : null,
                                    t.unreadComments > 0 ? jsx('span', { style: { marginLeft: 6, fontSize: 11, color: 'var(--primary)' }, children: `(${t.unreadComments} unread)` }) : null
                                  ]
                                })
                              }),
                              jsx('td', { 'data-label': 'Client', children: t.clientName || 'Internal' }),
                              jsx('td', { 'data-label': 'Priority', children: jsx(StatusPill, { tone: PRIORITY_TONE[t.priority] || 'cobalt', children: t.priority }) }),
                              jsx('td', { 'data-label': 'Status', children: jsx(StatusPill, { tone: sm.tone, children: sm.label }) }),
                              jsx('td', { 'data-label': 'Assignee', children: t.assignedToName || 'Unassigned' }),
                              jsx('td', { 'data-label': 'Due', children: t.dueDate ? `${fmtDate(t.dueDate)}${t.dueTime ? ' ' + fmtTime(t.dueTime) : ''}` : '—' }),
                              jsx('td', { 'data-label': 'Version', children: t.latestVersion > 0 ? `v${t.latestVersion}` : '—' }),
                              jsx('td', {
                                'data-label': 'Actions',
                                children: jsx('button', {
                                  type: 'button',
                                  className: 'btn btn--ghost btn--sm',
                                  onClick: () => openDrawer(jsx(TaskDetailDrawer, { taskId: t._id, clients, assignees, onChanged: load })),
                                  children: 'Open'
                                })
                              })
                            ]
                          });
                        })
                      })
                    ]
                  })
                })
          ]
        })
      })
    ]
  });
}
