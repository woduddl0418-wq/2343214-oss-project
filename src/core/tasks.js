'use strict';

/**
 * StudyFlow 핵심 과제 도메인 로직.
 * 순수 함수로만 구성되어 서버/프론트엔드/패키지에서 동일하게 재사용된다.
 */

const STATUSES = Object.freeze(['todo', 'in_progress', 'done']);
const DAY_MS = 24 * 60 * 60 * 1000;

const isBlank = (value) => value === undefined || value === null || String(value).trim() === '';
const isValidDate = (value) => !isBlank(value) && !Number.isNaN(new Date(value).getTime());
const generateId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const toUtcDay = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

function createTask(input = {}, { now = new Date(), id = generateId() } = {}) {
  if (isBlank(input.title)) throw new Error('title is required');
  if (isBlank(input.subject)) throw new Error('subject is required');
  if (!isValidDate(input.dueDate)) throw new Error('dueDate must be a valid date');

  return {
    id,
    title: String(input.title).trim(),
    subject: String(input.subject).trim(),
    dueDate: input.dueDate,
    status: 'todo',
    createdAt: now.toISOString(),
  };
}

function updateTaskStatus(task, status) {
  if (!STATUSES.includes(status)) throw new Error(`Invalid status: ${status}`);
  return { ...task, status };
}

function completionRate(tasks) {
  if (tasks.length === 0) return 0;
  const done = tasks.filter((task) => task.status === 'done').length;
  return Math.round((done / tasks.length) * 1000) / 10;
}

function sortByDeadline(tasks, { doneLast = false } = {}) {
  const doneRank = (task) => (doneLast && task.status === 'done' ? 1 : 0);
  return [...tasks].sort(
    (a, b) => doneRank(a) - doneRank(b) || new Date(a.dueDate) - new Date(b.dueDate),
  );
}

function groupBySubject(tasks) {
  return tasks.reduce((groups, task) => {
    (groups[task.subject] ||= []).push(task);
    return groups;
  }, {});
}

function getDDay(dueDate, now = new Date()) {
  return Math.round((toUtcDay(new Date(dueDate)) - toUtcDay(now)) / DAY_MS);
}

function isOverdue(task, now = new Date()) {
  return task.status !== 'done' && getDDay(task.dueDate, now) < 0;
}

module.exports = {
  STATUSES,
  createTask,
  updateTaskStatus,
  completionRate,
  sortByDeadline,
  groupBySubject,
  getDDay,
  isOverdue,
};
