'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createTask, updateTaskStatus } = require('../core/tasks');

/** 과제 저장소: 메모리 + (선택) JSON 파일 영속화 */
function createTaskStore({ file } = {}) {
  let tasks = [];
  if (file && fs.existsSync(file)) {
    tasks = JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  const persist = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(tasks, null, 2));
  };

  return {
    list: () => [...tasks],
    add(input) {
      const task = createTask(input);
      tasks.push(task);
      persist();
      return task;
    },
    setStatus(id, status) {
      const index = tasks.findIndex((t) => t.id === id);
      if (index === -1) return null;
      tasks[index] = updateTaskStatus(tasks[index], status);
      persist();
      return tasks[index];
    },
    remove(id) {
      const before = tasks.length;
      tasks = tasks.filter((t) => t.id !== id);
      persist();
      return tasks.length !== before;
    },
  };
}

module.exports = { createTaskStore };
