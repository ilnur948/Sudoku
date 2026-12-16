import {
  generateSolution, makePuzzle, findErrors,
  computeAutoNotes, isValid
} from './sudoku.js';
import { saveState, loadState, clearState, saveSettings, loadSettings } from './storage.js';
import { initSW, checkForUpdates, applyUpdate } from './sw-register.js';

// ===== DOM =====
const boardEl = document.getElementById('board');
const messageEl = document.getElementById('message');
const numpadEl = document.getElementById('numpad');
const menuEl = document.getElementById('menu');
const timerEl = document.getElementById('timer');
const loadingEl = document.getElementById('loading');
const updateBadge = document.getElementById('updateBadge');
const darkToggle = document.getElementById('darkToggle');

// ===== Состояние =====
const LEVELS = {
  easy:   { holes: 38 },
  medium: { holes: 47 },
  hard:   { holes: 54 },
  pro:    { holes: 58 }
};

let solution, puzzle, fixed, notes;
let selected = null;       // { row, col } | null
let noteMode = false;
let currentLevel = 'medium';
let errors = new Set();
let undoStack = [];        // массив снимков { puzzle, notes }
let elapsed = 0;           // секунды
let timerId = null;
let lastTick = 0;
let gameWon = false;

// ===== Undo =====
const UNDO_LIMIT = 100;

function snapshot() {
  return {
    puzzle: puzzle.map(r => [...r]),
    notes: notes.map(row => row.map(s => new Set(s)))
  };
}

function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  updateUndoBtn();
}

function undo() {
  const prev = undoStack.pop();
  if (!prev) return;
  puzzle = prev.puzzle;
  notes = prev.notes;
  errors = findErrors(puzzle, fixed);
  update();
  updateUndoBtn();
  saveProgress();
}

function updateUndoBtn() {
  const btn = document.getElementById('undoBtn');
  if (btn) btn.disabled = undoStack.length === 0;
}

// ===== Таймер =====
function startTimer() {
  if (timerId) return;
  lastTick = Date.now();
  timerId = setInterval(() => {
    const now = Date.now();
    elapsed += Math.floor((now - lastTick) / 1000);
    lastTick = now;
    renderTimer();
  }, 1000);
}

function stopTimer() {
  if (timerId) { clearInterval(timerId); timerId = null; }
}

function resetTimer() {
  stopTimer();
  elapsed = 0;
  renderTimer();
}

function renderTimer() {
  const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const s = String(elapsed % 60).padStart(2, '0');
  timerEl.textContent = `${m}:${s}`;
}

// ===== Отрисовка =====
function buildBoard() {
  boardEl.innerHTML = '';
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      if (col === 2 || col === 5) cell.classList.add('block-r');
      if (row === 2 || row === 5) cell.classList.add('block-b');
      cell.setAttribute('role', 'gridcell');
      cell.dataset.row = row;
      cell.dataset.col = col;

      const notesEl = document.createElement('div');
      notesEl.className = 'notes';
      for (let i = 1; i <= 9; i++) notesEl.appendChild(document.createElement('span'));
      const valueEl = document.createElement('span');
      valueEl.className = 'value';

      cell.appendChild(notesEl);
      cell.appendChild(valueEl);
      cell.addEventListener('click', () => {
        selected = { row, col };
        update();
      });
      boardEl.appendChild(cell);
    }
  }
}

function update() {
  const cells = boardEl.children;
  const selVal = selected ? puzzle[selected.row][selected.col] : 0;

  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const cell = cells[row * 9 + col];
      const value = puzzle[row][col];

      cell.querySelector('.value').textContent = value === 0 ? '' : value;

      const spans = cell.querySelectorAll('.notes span');
      spans.forEach((s, i) => {
        s.textContent = (value === 0 && notes[row][col].has(i + 1)) ? (i + 1) : '';
      });

      cell.classList.toggle('fixed', fixed[row][col]);
      cell.classList.toggle('selected', !!selected && selected.row === row && selected.col === col);
      cell.classList.toggle('same', value !== 0 && value === selVal &&
        !(selected && selected.row === row && selected.col === col));
      cell.classList.toggle('error', errors.has(row * 9 + col));
    }
  }
  updateNumpad();
}

function updateNumpad() {
  numpadEl.querySelectorAll('button').forEach(btn => {
    const n = Number(btn.dataset.num);
    let count = 0;
    for (let r = 0; r < 9; r++)
      for (let c = 0; c < 9; c++)
        if (puzzle[r][c] === n) count++;
    btn.querySelector('small').textContent = Math.max(0, 9 - count);
    btn.classList.toggle('done', count >= 9);
  });
}

// ===== Ввод =====
function input(n) {
  if (gameWon) return;
  if (!selected) return;
  const { row, col } = selected;
  if (fixed[row][col]) return;

  pushUndo();

  if (noteMode) {
    if (puzzle[row][col] !== 0) return; // в режиме заметок не трогаем заполненные
    const set = notes[row][col];
    set.has(n) ? set.delete(n) : set.add(n);
  } else if (puzzle[row][col] === n) {
    puzzle[row][col] = 0;
  } else {
    puzzle[row][col] = n;
    notes[row][col].clear();
    // очистка заметок n в строке/столбце/квадрате
    const br = Math.floor(row / 3) * 3;
    const bc = Math.floor(col / 3) * 3;
    for (let i = 0; i < 9; i++) {
      notes[row][i].delete(n);
      notes[i][col].delete(n);
    }
    for (let r = br; r < br + 3; r++)
      for (let c = bc; c < bc + 3; c++)
        notes[r][c].delete(n);
  }

  errors = findErrors(puzzle, fixed);
  update();
  saveProgress();
  checkWin();
}

function erase() {
  if (gameWon) return;
  if (!selected) return;
  const { row, col } = selected;
  if (fixed[row][col]) return;

  pushUndo();

  if (noteMode) {
    notes[row][col].clear();
  } else if (puzzle[row][col] !== 0) {
    puzzle[row][col] = 0;
  } else {
    notes[row][col].clear();
  }
  errors = findErrors(puzzle, fixed);
  update();
  saveProgress();
}

// ===== Автозаметки =====
function autoNotes() {
  if (gameWon) return;
  pushUndo();
  const isErr = (r, c) => errors.has(r * 9 + c);
  const computed = computeAutoNotes(puzzle, fixed, isErr);
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++)
      notes[row][col] = computed[row][col];
  update();
  saveProgress();
}

// ===== Проверка ошибок по решению =====
function checkSolution() {
  if (!solution) return;
  let wrong = 0;
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++)
      if (!fixed[r][c] && puzzle[r][c] !== 0 && puzzle[r][c] !== solution[r][c]) wrong++;
  if (wrong === 0) {
    messageEl.textContent = '✔️ Ошибок нет!';
  } else {
    messageEl.textContent = `❌ Неверных цифр: ${wrong}`;
    // подсветить неверные
    const cells = boardEl.children;
    for (let r = 0; r < 9; r++)
      for (let c = 0; c < 9; c++)
        if (!fixed[r][c] && puzzle[r][c] !== 0 && puzzle[r][c] !== solution[r][c])
          cells[r * 9 + c].classList.add('error');
  }
}

// ===== Победа =====
function checkWin() {
  if (gameWon) return;
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++)
      if (puzzle[r][c] !== solution[r][c]) return;
  gameWon = true;
  stopTimer();
  messageEl.textContent = '🎉 Победа! Головоломка решена!';
  selected = null;
  update();
  clearState();
}

// ===== Сохранение прогресса =====
function serializeNotes() {
  return notes.map(row => row.map(s => [...s]));
}

function deserializeNotes(raw) {
  return raw.map(row => row.map(arr => new Set(arr)));
}

let saveTimer = null;
function saveProgress() {
  if (gameWon) return;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveState({
      puzzle, solution, fixed,
      notes: serializeNotes(),
      currentLevel,
      elapsed,
      selected,
      noteMode,
      gameWon
    });
  }, 300);
}

function saveProgressNow() {
  if (gameWon) return;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  saveState({
    puzzle, solution, fixed,
    notes: serializeNotes(),
    currentLevel,
    elapsed,
    selected,
    noteMode,
    gameWon
  });
}

function restoreProgress() {
  const s = loadState();
  if (!s || !s.puzzle || !s.solution) return false;
  puzzle = s.puzzle;
  solution = s.solution;
  fixed = s.fixed;
  notes = deserializeNotes(s.notes);
  currentLevel = s.currentLevel || 'medium';
  elapsed = s.elapsed || 0;
  selected = s.selected || null;
  noteMode = !!s.noteMode;
  gameWon = !!s.gameWon;
  errors = findErrors(puzzle, fixed);
  renderTimer();
  if (noteMode) document.getElementById('noteBtn').classList.add('active');
  else document.getElementById('noteBtn').classList.remove('active');
  if (!gameWon) startTimer();
  return true;
}

// ===== Новая игра =====
function newGame(level) {
  currentLevel = level;
  stopTimer();
  resetTimer();
  gameWon = false;
  undoStack = [];
  updateUndoBtn();
  messageEl.textContent = '';
  selected = null;
  noteMode = false;
  document.getElementById('noteBtn').classList.remove('active');

  loadingEl.hidden = false;

  // даём браузеру отрисовать спиннер
  setTimeout(() => {
    try {
      solution = Array.from({ length: 9 }, () => Array(9).fill(0));
      generateSolution(solution);
      puzzle = makePuzzle(solution, LEVELS[level].holes);
      fixed = puzzle.map(row => row.map(v => v !== 0));
      notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));
      errors = findErrors(puzzle, fixed);

      // если пазл получился с меньшим числом дырок — не страшно
      update();
      startTimer();
      saveProgressNow();
    } catch (e) {
      console.error(e);
      messageEl.textContent = 'Ошибка генерации. Попробуйте ещё раз.';
    } finally {
      loadingEl.hidden = true;
    }
  }, 20);
}

// ===== UI: меню и настройки =====
function openMenu() { menuEl.classList.add('open'); }
function closeMenu() { menuEl.classList.remove('open'); }

document.getElementById('menuBtn').addEventListener('click', () => {
  menuEl.classList.toggle('open');
});

document.querySelectorAll('#levels button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#levels button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    newGame(btn.dataset.level);
    closeMenu();
  });
});

document.getElementById('autoNotesBtn').addEventListener('click', () => {
  autoNotes();
  closeMenu();
});

document.getElementById('checkBtn').addEventListener('click', () => {
  checkSolution();
  closeMenu();
});

document.getElementById('newGameBtn').addEventListener('click', () => {
  newGame(currentLevel);
  closeMenu();
});

document.getElementById('resetProgressBtn').addEventListener('click', () => {
  if (confirm('Сбросить сохранённый прогресс и начать заново?')) {
    clearState();
    newGame(currentLevel);
    closeMenu();
  }
});

// ===== Тёмная тема =====
function applyTheme(theme) {
  if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
}

darkToggle.addEventListener('change', () => {
  const theme = darkToggle.checked ? 'dark' : 'light';
  applyTheme(theme);
  saveSettings({ theme });
});

// ===== Обновления =====
let pendingWorker = null;

document.getElementById('checkUpdateBtn').addEventListener('click', async () => {
  const res = await checkForUpdates();
  if (res.status === 'update-found') {
    pendingWorker = res.worker;
    if (confirm('Доступно обновление. Перезагрузить сейчас?')) {
      applyUpdate();
    }
  } else if (res.status === 'up-to-date') {
    alert('У вас последняя версия.');
  } else if (res.status === 'offline') {
    alert('Нет соединения — проверка невозможна.');
  } else {
    alert('Service Worker не зарегистрирован.');
  }
  closeMenu();
});

// ===== Numpad =====
for (let n = 1; n <= 9; n++) {
  const btn = document.createElement('button');
  btn.dataset.num = n;
  btn.innerHTML = `${n}<small>9</small>`;
  btn.addEventListener('click', () => input(n));
  numpadEl.appendChild(btn);
}

// ===== Клавиатура =====
document.addEventListener('keydown', (e) => {
  if (e.key >= '1' && e.key <= '9') { input(Number(e.key)); e.preventDefault(); }
  else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { erase(); e.preventDefault(); }
  else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { undo(); e.preventDefault(); }
  else if (e.key === 'n' || e.key === 'N') {
    noteMode = !noteMode;
    document.getElementById('noteBtn').classList.toggle('active', noteMode);
  }
});

// ===== Кнопки инструментов =====
const noteBtn = document.getElementById('noteBtn');
noteBtn.addEventListener('click', () => {
  noteMode = !noteMode;
  noteBtn.classList.toggle('active', noteMode);
});

document.getElementById('eraseBtn').addEventListener('click', erase);
document.getElementById('undoBtn').addEventListener('click', undo);

// ===== События жизненного цикла =====
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopTimer();
    saveProgressNow();
  } else {
    if (!gameWon) startTimer();
  }
});

window.addEventListener('pagehide', saveProgressNow);
window.addEventListener('beforeunload', saveProgressNow);

// ===== Индикатор онлайна =====
window.addEventListener('online', () => {
  if (pendingWorker) updateBadge.hidden = false;
});
window.addEventListener('offline', () => {
  // можно показать тост
});

// ===== Инициализация =====
initSW({
  onUpdateAvailable: (w) => {
    pendingWorker = w;
    updateBadge.hidden = false;
  },
  onOfflineReady: () => {
    // опционально: показать тост "Готово к оффлайну"
  }
});

function init() {
  const settings = loadSettings();
  if (settings.theme) {
    darkToggle.checked = settings.theme === 'dark';
    applyTheme(settings.theme);
  }

  buildBoard();
  renderTimer();

  if (!restoreProgress()) {
    // нет сохранения — новая игра
    newGame(currentLevel);
  } else {
    update();
    updateUndoBtn();
  }
}

init();
