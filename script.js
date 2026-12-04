'use strict';
const KEY = 'moya-nedelya-tasks-v1';
const weekEl = document.querySelector('#week');
const title = document.querySelector('#week-title');
const status = document.querySelector('#status');
const storageWarning = document.querySelector('#storage-warning');
const dialog = document.querySelector('#move-dialog');
const moveForm = document.querySelector('#move-form');
const moveDate = document.querySelector('#move-date');
const days = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
let tasks = [], moving = null, dragging = null, editing = null;
let weekStart = startOfWeek(new Date()), lastToday = dateKey(new Date()), readFailed = false;

function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return d;
}
function addDays(date, n) { const d = new Date(date); d.setDate(d.getDate() + n); return d; }
function dateKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function announce(text) { status.textContent = text; }
function warn(text) { storageWarning.textContent = text; storageWarning.hidden = false; }

try {
  const raw = localStorage.getItem(KEY);
  const stored = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(stored) || stored.some(t => !t || typeof t.id !== 'string' || typeof t.text !== 'string' || typeof t.date !== 'string' || typeof t.done !== 'boolean')) throw new Error('Invalid data');
  tasks = stored;
} catch (error) {
  readFailed = true;
  warn('Не удалось прочитать сохранённые задачи. Чтобы не потерять данные, изменения не сохраняются.');
}
function save() {
  if (readFailed) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(tasks));
    storageWarning.hidden = true;
    return true;
  } catch (error) {
    warn('Не удалось сохранить задачи в браузере. Изменения могут быть потеряны.');
    return false;
  }
}
function makeButton(label, text, fn) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = text; b.title = label; b.setAttribute('aria-label', label);
  b.addEventListener('click', fn);
  return b;
}
function taskControl(taskId, action) {
  const row = [...weekEl.querySelectorAll('.task')].find(item => item.dataset.id === taskId);
  return row && row.querySelector(`[data-action="${action}"]`);
}
function focusTask(taskId, action) {
  const control = taskControl(taskId, action);
  if (control && !control.disabled) control.focus();
  else document.querySelector('#today').focus();
}
function cancelEdit(restoreFocus = false) {
  if (!editing) return;
  const { task, row } = editing;
  editing = null;
  if (row.isConnected) { row.replaceWith(makeTask(task)); if (restoreFocus) focusTask(task.id, 'edit'); }
}
function startEdit(task, row) {
  cancelEdit();
  editing = { task, row };
  row.classList.add('editing');
  row.draggable = false;
  const form = document.createElement('form');
  form.className = 'edit-form';
  const input = document.createElement('input');
  input.value = task.text; input.maxLength = 300;
  input.setAttribute('aria-label', 'Название задачи');
  const error = document.createElement('span');
  error.className = 'edit-error'; error.hidden = true; error.setAttribute('role', 'alert');
  const actions = document.createElement('div'); actions.className = 'edit-actions';
  const saveButton = document.createElement('button'); saveButton.type = 'submit'; saveButton.textContent = 'Сохранить';
  const cancelButton = makeButton('Отменить редактирование', 'Отмена', () => { cancelEdit(true); });
  actions.append(saveButton, cancelButton);
  form.append(input, error, actions);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) { error.textContent = 'Введите название задачи.'; error.hidden = false; input.focus(); return; }
    task.text = text; editing = null; save(); render(); focusTask(task.id, 'edit'); announce('Задача изменена.');
  });
  input.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); cancelEdit(true); } });
  row.replaceChildren(form);
  input.focus(); input.select();
}
function moveTask(task, date, beforeId = null) {
  if (beforeId === task.id) return false;
  const original = tasks.map(t => t.id).join('|');
  const previousDate = task.date;
  tasks = tasks.filter(t => t.id !== task.id);
  task.date = date;
  const index = beforeId ? tasks.findIndex(t => t.id === beforeId) : -1;
  if (index < 0) tasks.push(task); else tasks.splice(index, 0, task);
  return previousDate !== date || original !== tasks.map(t => t.id).join('|');
}
function changeOrder(task, direction) {
  const siblings = tasks.filter(t => t.date === task.date);
  const index = siblings.findIndex(t => t.id === task.id);
  const neighbor = siblings[index + direction];
  if (!neighbor) return;
  const a = tasks.indexOf(task), b = tasks.indexOf(neighbor);
  [tasks[a], tasks[b]] = [tasks[b], tasks[a]];
  save(); render();
  const button = weekEl.querySelector(`[data-id="${CSS.escape(task.id)}"] [data-order="${direction}"]`);
  if (button && !button.disabled) button.focus(); else focusTask(task.id, direction === -1 ? 'down' : 'up');
  announce('Порядок задач изменён.');
}
function clearDropHints() {
  document.querySelectorAll('.drop-before, .drop-after, .drag-over').forEach(el => el.classList.remove('drop-before', 'drop-after', 'drag-over'));
}
function makeTask(task) {
  const row = document.createElement('div');
  row.className = 'task' + (task.done ? ' done' : ''); row.draggable = true; row.dataset.id = task.id;
  row.addEventListener('dragstart', e => { cancelEdit(); dragging = task.id; row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); });
  row.addEventListener('dragend', () => { dragging = null; row.classList.remove('dragging'); clearDropHints(); });
  const check = document.createElement('input'); check.type = 'checkbox'; check.className = 'check'; check.checked = task.done;
  check.setAttribute('aria-label', `Выполнено: ${task.text}`);
  check.dataset.action = 'check';
  check.addEventListener('change', () => { task.done = check.checked; save(); render(); focusTask(task.id, 'check'); });
  const text = document.createElement('span'); text.className = 'task-text'; text.textContent = task.text;
  const actions = document.createElement('div'); actions.className = 'task-actions';
  const siblings = tasks.filter(t => t.date === task.date);
  const position = siblings.findIndex(t => t.id === task.id);
  const up = makeButton(`Вверх: ${task.text}`, '↑', () => changeOrder(task, -1));
  const down = makeButton(`Вниз: ${task.text}`, '↓', () => changeOrder(task, 1));
  up.dataset.order = '-1'; down.dataset.order = '1';
  up.disabled = position === 0; down.disabled = position === siblings.length - 1;
  up.dataset.action = 'up'; down.dataset.action = 'down';
  const editButton = makeButton(`Изменить: ${task.text}`, '✎', () => startEdit(task, row));
  editButton.dataset.action = 'edit';
  const moveButton = makeButton(`Перенести: ${task.text}`, '↗', () => {
    moving = task.id; moveDate.value = task.date;
    document.querySelector('#move-name').textContent = task.text; dialog.showModal(); moveDate.focus();
  });
  moveButton.dataset.action = 'move';
  const deleteButton = makeButton(`Удалить: ${task.text}`, '×', () => {
    if (confirm('Удалить задачу «' + task.text + '»?')) {
      tasks = tasks.filter(t => t.id !== task.id); save(); render();
      const fallback = weekEl.querySelector(`[aria-label="Новая задача на ${days[(parseDate(task.date).getDay() + 6) % 7]}"]`);
      if (fallback) fallback.focus();
    }
  });
  deleteButton.dataset.action = 'delete';
  actions.append(up, down, editButton, moveButton, deleteButton);
  row.append(check, text, actions);
  return row;
}
function render() {
  const scroll = weekEl.parentElement, previousScroll = scroll.scrollLeft;
  editing = null;
  const end = addDays(weekStart, 6), opts = { day: 'numeric', month: 'long' };
  title.textContent = `${weekStart.toLocaleDateString('ru-RU', weekStart.getFullYear() === end.getFullYear() ? opts : { ...opts, year: 'numeric' })} — ${end.toLocaleDateString('ru-RU', { ...opts, year: 'numeric' })}`;
  weekEl.replaceChildren();
  const today = dateKey(new Date());
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i), key = dateKey(date), day = document.createElement('section');
    day.className = 'day' + (key === today ? ' current' : '');
    day.setAttribute('aria-label', `${days[i]}, ${date.toLocaleDateString('ru-RU')}`);
    const head = document.createElement('div'); head.className = 'day-head';
    const desc = document.createElement('div'), name = document.createElement('div'), month = document.createElement('div'), number = document.createElement('div');
    name.className = 'day-name'; name.textContent = days[i]; month.className = 'day-date';
    month.textContent = key === today ? 'Сегодня' : date.toLocaleDateString('ru-RU', { month: 'long' });
    number.className = 'date-number'; number.textContent = date.getDate(); desc.append(name, month); head.append(desc, number);
    const list = document.createElement('div'); list.className = 'tasks';
    function dropPosition(e) {
      const target = e.target.closest('.task');
      if (!target || !list.contains(target)) return { beforeId: null, target: null, after: false };
      const task = tasks.find(t => t.id === dragging);
      const rect = target.getBoundingClientRect();
      const after = task && task.date === key && e.clientY >= rect.top + rect.height / 2;
      const next = after ? target.nextElementSibling : target;
      return { beforeId: next ? next.dataset.id : null, target, after };
    }
    list.addEventListener('dragover', e => {
      if (!dragging) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      clearDropHints();
      const position = dropPosition(e);
      if (position.target) position.target.classList.add(position.after ? 'drop-after' : 'drop-before');
      else list.classList.add('drag-over');
    });
    list.addEventListener('dragleave', e => { if (!list.contains(e.relatedTarget)) clearDropHints(); });
    list.addEventListener('drop', e => {
      e.preventDefault();
      const position = dropPosition(e); clearDropHints();
      const task = tasks.find(t => t.id === dragging);
      dragging = null; if (!task) return;
      if (moveTask(task, key, position.beforeId)) { save(); render(); announce('Задача перенесена.'); }
    });
    for (const task of tasks.filter(t => t.date === key)) list.append(makeTask(task));
    const form = document.createElement('form'); form.className = 'add-form';
    const input = document.createElement('input'); input.placeholder = '+ Добавить задачу'; input.setAttribute('aria-label', `Новая задача на ${days[i]}`); input.maxLength = 300;
    const button = document.createElement('button'); button.type = 'submit'; button.textContent = 'Добавить'; button.setAttribute('aria-label', 'Добавить задачу'); form.append(input, button);
    form.addEventListener('submit', e => {
      e.preventDefault(); const text = input.value.trim(); if (!text) return;
      tasks.push({ id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, date: key, text, done: false });
      save(); render(); announce('Задача добавлена.'); weekEl.children[i].querySelector('.add-form input').focus();
    });
    day.append(head, list, form); weekEl.append(day);
  }
  scroll.scrollLeft = previousScroll;
}
// Отмена правки при переходе к другому действию, не удаляя элемент, на который нажали.
let pointerActive = false;
document.addEventListener('pointerdown', () => { pointerActive = true; }, true);
document.addEventListener('pointerup', () => { setTimeout(() => { pointerActive = false; }, 0); }, true);
document.addEventListener('pointercancel', () => { pointerActive = false; }, true);
document.addEventListener('click', e => { pointerActive = false; if (editing && !editing.row.contains(e.target)) cancelEdit(); }, true);
document.addEventListener('focusin', e => { if (!pointerActive && editing && !editing.row.contains(e.target)) cancelEdit(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { const today = dateKey(new Date()); if (today !== lastToday) { lastToday = today; render(); } } });
document.querySelector('#prev').addEventListener('click', () => { weekStart = addDays(weekStart, -7); render(); });
document.querySelector('#next').addEventListener('click', () => { weekStart = addDays(weekStart, 7); render(); });
document.querySelector('#today').addEventListener('click', () => { weekStart = startOfWeek(new Date()); render(); });
function cancelMove() { dialog.close(); if (moving) focusTask(moving, 'move'); }
document.querySelector('#cancel-move').addEventListener('click', cancelMove);
dialog.addEventListener('cancel', e => { e.preventDefault(); cancelMove(); });
moveForm.addEventListener('submit', e => {
  e.preventDefault();
  const task = tasks.find(t => t.id === moving);
  if (!task || !moveDate.value) return;
  const date = moveDate.value;
  const changed = date !== task.date;
  if (changed) { moveTask(task, date); save(); }
  dialog.close(); render(); focusTask(task.id, 'move');
  announce((changed ? 'Задача перенесена на ' : 'Дата задачи не изменилась: ') + parseDate(date).toLocaleDateString('ru-RU'));
});
render();
