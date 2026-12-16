// ===== Генерация и проверка судоку =====

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isValid(grid, row, col, n) {
  for (let i = 0; i < 9; i++) {
    if (grid[row][i] === n || grid[i][col] === n) return false;
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++)
    for (let c = bc; c < bc + 3; c++)
      if (grid[r][c] === n) return false;
  return true;
}

export function generateSolution(grid) {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (grid[row][col] === 0) {
        for (const n of shuffle([1,2,3,4,5,6,7,8,9])) {
          if (isValid(grid, row, col, n)) {
            grid[row][col] = n;
            if (generateSolution(grid)) return true;
            grid[row][col] = 0;
          }
        }
        return false;
      }
    }
  }
  return true;
}

export function countSolutions(grid, limit = 2) {
  const g = grid.map(r => [...r]);
  function solve() {
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        if (g[row][col] === 0) {
          let count = 0;
          for (let n = 1; n <= 9; n++) {
            if (isValid(g, row, col, n)) {
              g[row][col] = n;
              count += solve();
              g[row][col] = 0;
              if (count >= limit) return count;
            }
          }
          return count;
        }
      }
    }
    return 1;
  }
  return solve();
}

export function makePuzzle(solution, holes) {
  const grid = solution.map(r => [...r]);
  const positions = shuffle([...Array(81).keys()]);
  let removed = 0;
  for (const pos of positions) {
    if (removed >= holes) break;
    const r = Math.floor(pos / 9), c = pos % 9;
    const backup = grid[r][c];
    grid[r][c] = 0;
    if (countSolutions(grid) > 1) grid[r][c] = backup;
    else removed++;
  }
  return grid;
}

// Автозаметки: считаем от fixed-клеток + корректных пользовательских вводов.
// Клетки с ошибками (конфликты) игнорируются, чтобы не распространять ошибку.
export function computeAutoNotes(puzzle, fixed, isErrorFn) {
  const notes = Array.from({ length: 9 }, () =>
    Array.from({ length: 9 }, () => new Set())
  );
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (puzzle[row][col] !== 0) continue;
      if (isErrorFn && isErrorFn(row, col)) continue;
      for (let n = 1; n <= 9; n++) {
        if (isValid(puzzle, row, col, n)) notes[row][col].add(n);
      }
    }
  }
  return notes;
}

// Проверка ошибок: возвращает Set индексов клеток с конфликтами
export function findErrors(puzzle, fixed) {
  const errors = new Set();
  const mark = (r, c) => {
    if (!fixed[r][c]) errors.add(r * 9 + c);
  };
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const n = puzzle[row][col];
      if (n === 0) continue;
      for (let i = 0; i < 9; i++) {
        if (i !== col && puzzle[row][i] === n) mark(row, col);
        if (i !== row && puzzle[i][col] === n) mark(row, col);
      }
      const br = Math.floor(row / 3) * 3;
      const bc = Math.floor(col / 3) * 3;
      for (let r = br; r < br + 3; r++)
        for (let c = bc; c < bc + 3; c++)
          if ((r !== row || c !== col) && puzzle[r][c] === n) mark(row, col);
    }
  }
  return errors;
}
