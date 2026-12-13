const STATUSES = ['todo', 'in_progress', 'done'];

function createTask(input, options) {
  input = input || {};
  options = options || {};
  if (!input.title || !String(input.title).trim()) throw new Error('title is required');
  if (!input.subject) throw new Error('subject is required');
  if (!input.dueDate || isNaN(new Date(input.dueDate).getTime())) throw new Error('dueDate is invalid');
  const now = options.now || new Date();
  return {
    id: options.id || Math.random().toString(36).slice(2),
    title: String(input.title).trim(),
    subject: input.subject,
    dueDate: input.dueDate,
    status: 'todo',
    createdAt: now.toISOString(),
  };
}

function updateTaskStatus(task, status) {
  if (STATUSES.indexOf(status) === -1) throw new Error('Invalid status: ' + status);
  return Object.assign({}, task, { status: status });
}

function completionRate(tasks) {
  if (tasks.length === 0) return 0;
  let done = 0;
  for (let i = 0; i < tasks.length; i++) if (tasks[i].status === 'done') done++;
  return Math.round((done / tasks.length) * 1000) / 10;
}

function sortByDeadline(tasks, options) {
  const copy = tasks.slice();
  copy.sort(function (a, b) {
    if (options && options.doneLast) {
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (b.status === 'done' && a.status !== 'done') return -1;
    }
    return new Date(a.dueDate) - new Date(b.dueDate);
  });
  return copy;
}

function groupBySubject(tasks) {
  const result = {};
  for (let i = 0; i < tasks.length; i++) {
    if (!result[tasks[i].subject]) result[tasks[i].subject] = [];
    result[tasks[i].subject].push(tasks[i]);
  }
  return result;
}

function getDDay(dueDate, now) {
  const a = new Date(dueDate);
  const b = now || new Date();
  return Math.round((Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()) -
    Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate())) / 86400000);
}

function isOverdue(task, now) {
  return task.status !== 'done' && getDDay(task.dueDate, now) < 0;
}

module.exports = { STATUSES, createTask, updateTaskStatus, completionRate, sortByDeadline, groupBySubject, getDDay, isOverdue };
