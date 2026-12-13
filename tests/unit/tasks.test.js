// TDD 대상 핵심 기능 5개 (Red-Green-Refactor 사이클로 구현)
// 1. createTask        과제 생성 + 입력 검증
// 2. updateTaskStatus  과제 상태 변경
// 3. completionRate    전체 완료율 계산
// 4. sortByDeadline    마감일 순 정렬
// 5. groupBySubject    과목별 그룹화
// 6. getDDay/isOverdue D-day 계산 및 마감 초과 판정 (보너스)
const {
  createTask,
  updateTaskStatus,
  completionRate,
  sortByDeadline,
  groupBySubject,
  getDDay,
  isOverdue,
  STATUSES,
} = require('../../src/core/tasks');

const NOW = new Date('2026-12-10T00:00:00Z');

describe('1. createTask', () => {
  test('필수 값으로 과제를 생성하면 기본 상태는 todo 이다', () => {
    const task = createTask({ title: '9주차 과제', subject: '오픈소스', dueDate: '2026-12-13' }, { now: NOW, id: 't1' });
    expect(task).toEqual({
      id: 't1',
      title: '9주차 과제',
      subject: '오픈소스',
      dueDate: '2026-12-13',
      status: 'todo',
      createdAt: NOW.toISOString(),
    });
  });

  test('제목 앞뒤 공백을 제거한다', () => {
    const task = createTask({ title: '  리포트  ', subject: '경영', dueDate: '2026-12-20' }, { now: NOW });
    expect(task.title).toBe('리포트');
    expect(typeof task.id).toBe('string');
  });

  test.each([
    [{ subject: 'a', dueDate: '2026-12-01' }, 'title'],
    [{ title: '  ', subject: 'a', dueDate: '2026-12-01' }, 'title'],
    [{ title: 'a', dueDate: '2026-12-01' }, 'subject'],
    [{ title: 'a', subject: 'b' }, 'dueDate'],
    [{ title: 'a', subject: 'b', dueDate: 'not-a-date' }, 'dueDate'],
  ])('잘못된 입력 %o 은 %s 오류를 던진다', (input, field) => {
    expect(() => createTask(input)).toThrow(field);
  });

  test('입력이 없으면 오류를 던진다', () => {
    expect(() => createTask()).toThrow('title');
  });
});

describe('2. updateTaskStatus', () => {
  const base = { id: 't1', title: 'a', subject: 'b', dueDate: '2026-12-01', status: 'todo' };

  test('허용된 상태로 변경하면 새 객체를 반환한다(불변성)', () => {
    const updated = updateTaskStatus(base, 'done');
    expect(updated.status).toBe('done');
    expect(base.status).toBe('todo');
  });

  test('허용되지 않은 상태는 오류를 던진다', () => {
    expect(() => updateTaskStatus(base, 'finished')).toThrow('Invalid status');
  });

  test('STATUSES 는 todo, in_progress, done 이다', () => {
    expect(STATUSES).toEqual(['todo', 'in_progress', 'done']);
  });
});

describe('3. completionRate', () => {
  test('과제가 없으면 0 이다', () => {
    expect(completionRate([])).toBe(0);
  });

  test('완료된 과제 비율을 소수점 첫째 자리까지 퍼센트로 반환한다', () => {
    const tasks = [{ status: 'done' }, { status: 'todo' }, { status: 'in_progress' }];
    expect(completionRate(tasks)).toBe(33.3);
  });

  test('모두 완료하면 100 이다', () => {
    expect(completionRate([{ status: 'done' }, { status: 'done' }])).toBe(100);
  });
});

describe('4. sortByDeadline', () => {
  test('마감일이 빠른 순으로 정렬하고 원본은 변경하지 않는다', () => {
    const tasks = [
      { id: 'b', dueDate: '2026-12-20' },
      { id: 'a', dueDate: '2026-12-13' },
      { id: 'c', dueDate: '2026-12-31' },
    ];
    expect(sortByDeadline(tasks).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(tasks[0].id).toBe('b');
  });

  test('완료 과제는 뒤로 보낸다(옵션)', () => {
    const tasks = [
      { id: 'done', dueDate: '2026-12-01', status: 'done' },
      { id: 'todo', dueDate: '2026-12-05', status: 'todo' },
    ];
    expect(sortByDeadline(tasks, { doneLast: true }).map((t) => t.id)).toEqual(['todo', 'done']);
    expect(sortByDeadline(tasks).map((t) => t.id)).toEqual(['done', 'todo']);
  });
});

describe('5. groupBySubject', () => {
  test('과목별로 과제를 묶는다', () => {
    const tasks = [
      { id: 1, subject: '오픈소스' },
      { id: 2, subject: '경영' },
      { id: 3, subject: '오픈소스' },
    ];
    expect(groupBySubject(tasks)).toEqual({
      오픈소스: [{ id: 1, subject: '오픈소스' }, { id: 3, subject: '오픈소스' }],
      경영: [{ id: 2, subject: '경영' }],
    });
  });

  test('빈 목록은 빈 객체이다', () => {
    expect(groupBySubject([])).toEqual({});
  });
});

describe('6. getDDay / isOverdue', () => {
  test('마감일까지 남은 일수를 계산한다', () => {
    expect(getDDay('2026-12-13', NOW)).toBe(3);
    expect(getDDay('2026-12-10', NOW)).toBe(0);
    expect(getDDay('2026-12-08', NOW)).toBe(-2);
  });

  test('마감이 지났고 완료되지 않았으면 overdue 이다', () => {
    expect(isOverdue({ dueDate: '2026-12-08', status: 'todo' }, NOW)).toBe(true);
    expect(isOverdue({ dueDate: '2026-12-08', status: 'done' }, NOW)).toBe(false);
    expect(isOverdue({ dueDate: '2026-12-13', status: 'todo' }, NOW)).toBe(false);
  });
});
