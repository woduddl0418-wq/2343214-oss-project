/* StudyFlow 프론트엔드 - 서버 모드(API)와 정적 모드(localStorage)를 모두 지원 */
(function () {
  'use strict';

  var CONFIG = window.STUDYFLOW_CONFIG || { mode: 'server' };
  var SF = window.StudyFlow;
  var STATIC = CONFIG.mode === 'static';
  var EXPERIMENT = 'dashboard_layout';
  var $ = function (id) { return document.getElementById(id); };

  // ---------- 저장소 ----------
  function safeGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  }
  function safeSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }

  // ---------- 사용자 식별 (?user= 로 대상 사용자 테스트 가능) ----------
  var params = new URLSearchParams(location.search);
  var userId = params.get('user') || safeGet('sf_user', null);
  if (!userId) userId = 'user-' + Math.random().toString(36).slice(2, 10);
  safeSet('sf_user', userId);

  var api = {
    list: function () {
      if (STATIC) return Promise.resolve(safeGet('sf_tasks', []));
      return fetch('api/tasks').then(function (r) { return r.json(); });
    },
    add: function (input) {
      if (STATIC) {
        var task = SF.tasks.createTask(input);
        var list = safeGet('sf_tasks', []); list.push(task); safeSet('sf_tasks', list);
        return Promise.resolve(task);
      }
      return fetch('api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
        .then(function (r) { return r.json().then(function (b) { if (!r.ok) throw new Error(b.error); return b; }); });
    },
    setStatus: function (id, status) {
      if (STATIC) {
        var list = safeGet('sf_tasks', []).map(function (t) { return t.id === id ? SF.tasks.updateTaskStatus(t, status) : t; });
        safeSet('sf_tasks', list); return Promise.resolve();
      }
      return fetch('api/tasks/' + encodeURIComponent(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: status }) });
    },
    remove: function (id) {
      if (STATIC) {
        safeSet('sf_tasks', safeGet('sf_tasks', []).filter(function (t) { return t.id !== id; }));
        return Promise.resolve();
      }
      return fetch('api/tasks/' + encodeURIComponent(id), { method: 'DELETE' });
    },
    flags: function () {
      if (STATIC) {
        return fetch('flag-config.json').then(function (r) { return r.json(); }).then(function (cfg) {
          return {
            userId: userId,
            flags: SF.flags.evaluateAll(cfg, { userId: userId, env: CONFIG.env || {} }),
            experiments: { dashboard_layout: SF.ab.assignVariant(cfg.experiments.dashboard_layout, userId) },
          };
        });
      }
      return fetch('api/flags?user=' + encodeURIComponent(userId)).then(function (r) { return r.json(); });
    },
  };

  // ---------- 이벤트 추적 ----------
  var state = { tasks: [], flags: {}, variant: null };
  var tracker = SF.ab.createTracker({
    sink: function (event) {
      if (STATIC) {
        var log = safeGet('sf_events', []); log.push(event); safeSet('sf_events', log.slice(-500));
      } else {
        fetch('api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event) })
          .catch(function () { /* 추적 실패는 UX 에 영향 주지 않음 */ });
      }
    },
  });
  function track(type, properties) {
    tracker.track({ type: type, userId: userId, experiment: EXPERIMENT, variant: state.variant, properties: properties || {} });
  }
  function on(flag) { return Boolean(state.flags[flag] && state.flags[flag].value); }

  // ---------- 렌더링 ----------
  // 13주차 피드백(P06): 서버/도메인 오류 메시지를 한국어로 안내
  var ERROR_TEXT = {
    'title is required': '과제 제목을 입력해 주세요. (Please enter a title.)',
    'subject is required': '과목을 입력해 주세요. (Please enter a subject.)',
    'dueDate must be a valid date': '마감일을 선택해 주세요. (Please pick a due date.)',
  };
  function friendlyError(message) { return ERROR_TEXT[message] || message; }

  function ddayLabel(d) { return d === 0 ? 'D-Day' : d > 0 ? 'D-' + d : 'D+' + Math.abs(d); }

  function taskEl(task) {
    var d = SF.tasks.getDDay(task.dueDate);
    var el = document.createElement('div');
    el.className = 'task' + (task.status === 'done' ? ' done' : '');
    el.setAttribute('data-testid', 'task-item');

    var box = document.createElement('input');
    box.type = 'checkbox'; box.checked = task.status === 'done';
    box.setAttribute('aria-label', task.title + ' 완료');
    box.setAttribute('data-testid', 'task-toggle');
    box.addEventListener('change', function () {
      var next = box.checked ? 'done' : 'todo';
      api.setStatus(task.id, next).then(function () {
        if (next === 'done') track('task_completed', { subject: task.subject, dday: d });
        refresh();
      });
    });

    var title = document.createElement('span');
    title.className = 'title'; title.textContent = task.title;

    var meta = document.createElement('span');
    meta.className = 'meta'; meta.textContent = task.subject + ' · ' + task.dueDate;

    var dday = document.createElement('span');
    dday.className = 'dday' + (SF.tasks.isOverdue(task) ? ' overdue' : '');
    dday.textContent = ddayLabel(d);

    var del = document.createElement('button');
    del.className = 'ghost'; del.textContent = '삭제';
    del.setAttribute('data-testid', 'task-delete');
    del.setAttribute('aria-label', task.title + ' 삭제'); // 13주차 피드백(P05)
    del.addEventListener('click', function () {
      if (!window.confirm('"' + task.title + '" 과제를 삭제할까요?')) return; // 13주차 피드백(P09)
      api.remove(task.id).then(function () { track('task_deleted', {}); refresh(); });
    });

    [box, title, meta, dday, del].forEach(function (c) { el.appendChild(c); });
    return el;
  }

  function render() {
    var tasks = SF.tasks.sortByDeadline(state.tasks, { doneLast: true });
    var rate = SF.tasks.completionRate(tasks);
    $('rate').textContent = rate + '%';
    $('progress-bar').style.width = rate + '%';

    var root = $('tasks');
    root.innerHTML = '';
    if (tasks.length === 0) {
      root.innerHTML = '<p class="empty">등록된 과제가 없습니다.</p>';
    } else if (on('subject_grouping')) {
      var groups = SF.tasks.groupBySubject(tasks);
      Object.keys(groups).forEach(function (subject) {
        var h = document.createElement('h3'); h.className = 'group-title'; h.textContent = subject;
        root.appendChild(h);
        groups[subject].forEach(function (t) { root.appendChild(taskEl(t)); });
      });
    } else {
      tasks.forEach(function (t) { root.appendChild(taskEl(t)); });
    }

    var urgent = tasks.filter(function (t) { var d = SF.tasks.getDDay(t.dueDate); return t.status !== 'done' && d >= 0 && d <= 3; });
    var reminder = $('reminder');
    reminder.hidden = !(on('deadline_reminder') && urgent.length > 0);
    reminder.textContent = '⏰ 3일 이내 마감 과제 ' + urgent.length + '개가 있습니다.';

    $('export').hidden = !on('export_csv');
    document.body.classList.toggle('dark', on('dark_mode'));
    document.body.classList.toggle('layout-B', state.variant === 'B');

    $('debug').textContent = JSON.stringify({ userId: userId, variant: state.variant, flags: state.flags }, null, 2);
  }

  function refresh() {
    return api.list().then(function (tasks) { state.tasks = tasks; render(); });
  }

  // ---------- 이벤트 핸들러 ----------
  $('task-form').addEventListener('submit', function (e) {
    e.preventDefault();
    $('form-error').textContent = '';
    var input = { title: $('title').value, subject: $('subject').value, dueDate: $('dueDate').value };
    api.add(input).then(function (task) {
      track('task_created', { subject: task.subject });
      e.target.reset();
      return refresh();
    }).catch(function (err) { $('form-error').textContent = friendlyError(err.message); });
  });

  $('export').addEventListener('click', function () {
    var rows = [['title', 'subject', 'dueDate', 'status']].concat(state.tasks.map(function (t) { return [t.title, t.subject, t.dueDate, t.status]; }));
    var csv = rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'studyflow-tasks.csv'; a.click();
  });

  // ---------- 시작 ----------
  $('version').textContent = CONFIG.version || 'dev';
  $('mode').textContent = STATIC ? 'static (GitHub Pages)' : 'server';

  api.flags().then(function (result) {
    state.flags = result.flags || {};
    state.variant = (result.experiments || {})[EXPERIMENT] || 'A';
    track('session_start', {});
    track('exposure', {});
  }).catch(function () { state.variant = 'A'; }).then(refresh);
})();
