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
function cancelEdit() {
  if (!editing) return;
  const { task, row } = editing;
  editing = null;
  if (row.isConnected) row.replaceWith(makeTask(task));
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
  const cancelButton = makeButton('Отменить редактирование', 'Отмена', () => { cancelEdit(); });
  actions.append(saveButton, cancelButton);
  form.append(input, error, actions);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) { error.textContent = 'Введите название задачи.'; error.hidden = false; input.focus(); return; }
    task.text = text; editing = null; save(); render(); announce('Задача изменена.');
  });
  input.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); cancelEdit(); } });
  row.replaceChildren(form);
  input.focus(); input.select();
}
function makeTask(task) {
  const row = document.createElement('div');
  row.className = 'task' + (task.done ? ' done' : ''); row.draggable = true; row.dataset.id = task.id;
  row.addEventListener('dragstart', e => { cancelEdit(); dragging = task.id; row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); });
  row.addEventListener('dragend', () => { dragging = null; row.classList.remove('dragging'); document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over')); });
  const check = document.createElement('input'); check.type = 'checkbox'; check.className = 'check'; check.checked = task.done;
  check.setAttribute('aria-label', `Выполнено: ${task.text}`);
  check.addEventListener('change', () => { task.done = check.checked; save(); render(); });
  const text = document.createElement('span'); text.className = 'task-text'; text.textContent = task.text;
  const actions = document.createElement('div'); actions.className = 'task-actions';
  actions.append(
    makeButton(`Изменить: ${task.text}`, '✎', () => startEdit(task, row)),
    makeButton(`Перенести: ${task.text}`, '↗', () => { moving = task.id; moveDate.value = task.date; document.querySelector('#move-name').textContent = task.text; dialog.showModal(); }),
    makeButton(`Удалить: ${task.text}`, '×', () => { if (confirm('Удалить задачу «' + task.text + '»?')) { tasks = tasks.filter(t => t.id !== task.id); save(); render(); } })
  );
  row.append(check, text, actions);
  return row;
}
function render() {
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
    list.addEventListener('dragover', e => { e.preventDefault(); list.classList.add('drag-over'); });
    list.addEventListener('dragleave', e => { if (!list.contains(e.relatedTarget)) list.classList.remove('drag-over'); });
    list.addEventListener('drop', e => {
      e.preventDefault(); list.classList.remove('drag-over'); if (!dragging) return;
      const task = tasks.find(t => t.id === dragging); if (!task) return;
      const target = e.target.closest('.task'); tasks = tasks.filter(t => t.id !== task.id); task.date = key;
      const index = target ? tasks.findIndex(t => t.id === target.dataset.id) : -1;
      if (index < 0) tasks.push(task); else tasks.splice(index, 0, task);
      dragging = null; save(); render(); announce('Задача перенесена.');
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
document.querySelector('#cancel-move').addEventListener('click', () => dialog.close());
moveForm.addEventListener('submit', e => { e.preventDefault(); const task = tasks.find(t => t.id === moving); if (!task || !moveDate.value) return; task.date = moveDate.value; save(); dialog.close(); render(); announce('Задача перенесена на ' + parseDate(task.date).toLocaleDateString('ru-RU')); });
render();
