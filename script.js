const ROWS = 7;
const COLS = 7;
const BET_STEPS = [20, 50, 100, 200, 500];
const CANDIES = ["red", "blue", "green", "orange", "yellow", "purple"];
const MULTIPLIER_VALUES = [5, 10, 20, 30, 50, 100];
const WIN_TIERS = [
  { ratio: 30, label: "SUPER WIN" },
  { ratio: 20, label: "MEGA WIN" },
  { ratio: 10, label: "BIG WIN" },
  { ratio: 5, label: "GOOD WIN" },
];

const boardEl = document.getElementById("board");
const slotsEl = document.getElementById("slots");
const slotProgressEl = document.getElementById("slotProgress");
const balanceEl = document.getElementById("balance");
const betEl = document.getElementById("bet");
const statusTextEl = document.getElementById("statusText");
const fastButton = document.getElementById("fastButton");
const soundToggle = document.getElementById("soundToggle");
const soundMenuButton = document.getElementById("soundMenuButton");
const menuButton = document.getElementById("menuButton");
const closeMenu = document.getElementById("closeMenu");
const menuPanel = document.getElementById("menuPanel");
const newBoardButton = document.getElementById("newBoardButton");
const modeButton = document.getElementById("modeButton");
const winOverlay = document.getElementById("winOverlay");
const winLabelEl = document.getElementById("winLabel");
const winMultiplierEl = document.getElementById("winMultiplier");
const winAmountEl = document.getElementById("winAmount");

const state = {
  board: [],
  selected: null,
  clearing: new Set(),
  invalid: null,
  slotFlash: Array(COLS).fill(null),
  filledSlots: new Set(),
  balance: 2732,
  betIndex: 2,
  currentWin: 0,
  lastWin: 0,
  resolving: false,
  fast: false,
  sound: true,
  mode: "normal",
  audioContext: null,
  pointer: null,
  ignoreClick: false,
};

function formatMoney(value) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function currentBet() {
  return BET_STEPS[state.betIndex];
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function resolveDelay(slow, quick) {
  return state.fast ? quick : slow;
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function randomCandy(exclude = []) {
  const pool = CANDIES.filter((type) => !exclude.includes(type));
  const tile = { kind: "candy", type: randomItem(pool.length ? pool : CANDIES) };
  return tile;
}

function weightedMultiplier() {
  const pool =
    state.mode === "high"
      ? [5, 10, 20, 20, 30, 30, 50, 100]
      : [5, 5, 10, 10, 20, 20, 30, 50, 100];
  return { kind: "multiplier", value: randomItem(pool) };
}

function multiplierTierClass(value) {
  if (value >= 200) return "tier-ultimate";
  if (value >= 100) return "tier-legend";
  if (value >= 50) return "tier-mega";
  if (value >= 30) return "tier-hot";
  if (value >= 20) return "tier-plus";
  if (value >= 10) return "tier-blue";
  return "tier-low";
}

function cloneTile(tile) {
  return tile ? { ...tile } : null;
}

function cloneBoard(board) {
  return board.map((row) => row.map(cloneTile));
}

function makeCandyBoard() {
  const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const exclude = [];
      if (col >= 2 && board[row][col - 1]?.type === board[row][col - 2]?.type) {
        exclude.push(board[row][col - 1].type);
      }
      if (row >= 2 && board[row - 1][col]?.type === board[row - 2][col]?.type) {
        exclude.push(board[row - 1][col].type);
      }
      board[row][col] = randomCandy(exclude);
    }
  }

  return board;
}

function addMultipliers(board) {
  const count = state.mode === "high" ? 7 : 6;
  const placed = new Set();

  while (placed.size < count) {
    const row = Math.floor(Math.random() * (ROWS - 2));
    const col = Math.floor(Math.random() * COLS);
    const key = `${row},${col}`;
    if (placed.has(key)) continue;
    placed.add(key);
    board[row][col] = weightedMultiplier();
  }
}

function buildBoard() {
  let board;
  let attempts = 0;

  do {
    board = makeCandyBoard();
    addMultipliers(board);
    attempts += 1;
  } while ((!hasLegalMove(board) || findMatches(board).cells.size > 0) && attempts < 120);

  if (!hasLegalMove(board) || findMatches(board).cells.size > 0) {
    forcePlayablePattern(board);
  }

  return board;
}

function forcePlayablePattern(board) {
  const pattern = [
    ["red", "blue", "red"],
    ["green", "red", "green"],
    ["blue", "green", "blue"],
  ];

  for (let row = 0; row < pattern.length; row += 1) {
    for (let col = 0; col < pattern[row].length; col += 1) {
      board[row][col] = { kind: "candy", type: pattern[row][col] };
    }
  }
}

function startNewBoard(keepScore = false) {
  state.board = buildBoard();
  state.selected = null;
  state.clearing = new Set();
  state.invalid = null;
  state.slotFlash = Array(COLS).fill(null);
  state.filledSlots = new Set();
  state.resolving = false;
  if (!keepScore) {
    state.currentWin = 0;
    state.lastWin = 0;
  }
  setStatus(state.mode === "high" ? "High Roller 盤面已刷新" : "一般盤面已刷新");
  render();
}

function tileLabel(tile) {
  if (!tile) return "空格";
  if (tile.kind === "multiplier") return `x${tile.value} 倍數糖`;
  if (tile.special === "striped") return `${tile.type} 條紋糖`;
  if (tile.special === "sparkle") return `${tile.type} 彩光糖`;
  return `${tile.type} 糖果`;
}

function renderBoard() {
  boardEl.innerHTML = "";

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const tile = state.board[row][col];
      const button = document.createElement("button");
      const key = `${row},${col}`;

      button.type = "button";
      button.className = "tile";
      button.dataset.row = row;
      button.dataset.col = col;
      button.disabled = state.resolving;
      button.setAttribute("aria-label", tileLabel(tile));

      if (state.selected?.row === row && state.selected?.col === col) {
        button.classList.add("selected");
      }
  if (state.clearing.has(key)) {
        button.classList.add("clearing");
      }
      if (tile?._fall) {
        button.classList.add("falling");
        button.style.setProperty("--fall-y", `-${tile._fall * 118}%`);
      }
      if (tile?._merged) {
        button.classList.add("merged");
      }
      if (state.invalid === key) {
        button.classList.add("invalid");
      }

      if (tile?.kind === "candy") {
        button.classList.add("candy", `candy-${tile.type}`);
        if (tile.special) button.classList.add("special-candy", `special-${tile.special}`);
        button.innerHTML = state.clearing.has(key)
          ? '<span class="candy-shape"></span><span class="special-mark"></span><span class="clear-burst"></span><span class="clear-sparks"></span>'
          : '<span class="candy-shape"></span><span class="special-mark"></span>';
      } else if (tile?.kind === "multiplier") {
        button.classList.add("multiplier", `value-${tile.value}`, multiplierTierClass(tile.value));
        button.innerHTML = `<span class="multiplier-core">x${tile.value}</span><span class="multiplier-gem"></span>`;
      }

      boardEl.appendChild(button);
    }
  }
}

function renderSlots() {
  slotsEl.innerHTML = "";

  for (let col = 0; col < COLS; col += 1) {
    const slot = document.createElement("div");
    const value = state.slotFlash[col];
    slot.className = "slot";
    if (value) slot.classList.add("flash");
    if (state.filledSlots.has(col)) slot.classList.add("filled");
    slot.innerHTML = value ? `<strong>x${value}</strong>` : "<strong></strong>";
    slotsEl.appendChild(slot);
  }
}

function renderHud() {
  slotProgressEl.textContent = `${state.filledSlots.size}/7`;
  balanceEl.textContent = formatMoney(state.balance);
  betEl.textContent = currentBet().toLocaleString("en-US");
  fastButton.setAttribute("aria-pressed", String(state.fast));
  soundToggle.textContent = state.sound ? "♪" : "×";
  soundMenuButton.textContent = state.sound ? "音效開啟" : "音效關閉";
  modeButton.textContent = state.mode === "high" ? "High Roller" : "一般模式";
}

function render() {
  renderBoard();
  renderSlots();
  renderHud();
}

function highestMultiplier() {
  let high = 0;
  for (const row of state.board) {
    for (const tile of row) {
      if (tile?.kind === "multiplier") high = Math.max(high, tile.value);
    }
  }
  return high;
}

function setStatus(text) {
  statusTextEl.textContent = text;
}

function isAdjacent(a, b) {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}

function swap(board, a, b) {
  const next = board[a.row][a.col];
  board[a.row][a.col] = board[b.row][b.col];
  board[b.row][b.col] = next;
}

function findMatches(board) {
  const cells = new Set();
  const runs = [];

  for (let row = 0; row < ROWS; row += 1) {
    let col = 0;
    while (col < COLS) {
      const tile = board[row][col];
      if (!tile || tile.kind !== "candy") {
        col += 1;
        continue;
      }

      let end = col + 1;
      while (end < COLS && board[row][end]?.kind === "candy" && board[row][end].type === tile.type) {
        end += 1;
      }

      const length = end - col;
      if (length >= 3) {
        const runCells = [];
        for (let x = col; x < end; x += 1) {
          const key = `${row},${x}`;
          cells.add(key);
          runCells.push({ row, col: x });
        }
        runs.push({ length, cells: runCells, orientation: "row" });
      }
      col = end;
    }
  }

  for (let col = 0; col < COLS; col += 1) {
    let row = 0;
    while (row < ROWS) {
      const tile = board[row][col];
      if (!tile || tile.kind !== "candy") {
        row += 1;
        continue;
      }

      let end = row + 1;
      while (end < ROWS && board[end][col]?.kind === "candy" && board[end][col].type === tile.type) {
        end += 1;
      }

      const length = end - row;
      if (length >= 3) {
        const runCells = [];
        for (let y = row; y < end; y += 1) {
          const key = `${y},${col}`;
          cells.add(key);
          runCells.push({ row: y, col });
        }
        runs.push({ length, cells: runCells, orientation: "col" });
      }
      row = end;
    }
  }

  return { cells, runs };
}

function scoreRuns(runs) {
  return runs.reduce((score, run) => {
    const scale = run.length === 3 ? 0.2 : run.length === 4 ? 0.5 : run.length === 5 ? 1 : 2;
    return score + currentBet() * scale;
  }, 0);
}

function hasLegalMove(board) {
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const here = { row, col };
      const checks = [
        { row, col: col + 1 },
        { row: row + 1, col },
      ];

      for (const there of checks) {
        if (there.row >= ROWS || there.col >= COLS) continue;
        const test = cloneBoard(board);
        swap(test, here, there);
        if (findMatches(test).cells.size > 0) return true;
      }
    }
  }
  return false;
}

function collectMultipliers() {
  const collected = [];
  let changed = true;
  let mergedThisCollection = false;

  while (changed) {
    collapseColumns();
    const merged = mergeAdjacentMultipliers();
    if (merged) mergedThisCollection = true;
    collapseColumns();
    changed = false;
    for (let col = 0; col < COLS; col += 1) {
      const bottom = state.board[ROWS - 1][col];
      if (bottom?.kind === "multiplier") {
        collected.push({ col, value: bottom.value });
        state.board[ROWS - 1][col] = null;
        changed = true;
      }
    }
  }

  if (mergedThisCollection) {
    setStatus("倍數球合併");
    playSound("collect");
  }

  return collected;
}

function mergeAdjacentMultipliers() {
  let mergedAny = false;
  let changed = true;

  while (changed) {
    changed = false;
    for (let col = 0; col < COLS; col += 1) {
      for (let row = ROWS - 1; row > 0; row -= 1) {
        const lower = state.board[row][col];
        const upper = state.board[row - 1][col];
        if (lower?.kind !== "multiplier" || upper?.kind !== "multiplier") continue;

        lower.value += upper.value;
        lower._merged = true;
        lower._fall = Math.max(lower._fall || 0, 1);
        state.board[row - 1][col] = null;
        changed = true;
        mergedAny = true;
        break;
      }
      if (changed) break;
    }
    if (changed) collapseColumns();
  }

  return mergedAny;
}

function collapseColumns() {
  for (let col = 0; col < COLS; col += 1) {
    let write = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row -= 1) {
      const tile = state.board[row][col];
      if (!tile) continue;
      if (write !== row) tile._fall = write - row;
      state.board[write][col] = tile;
      if (write !== row) state.board[row][col] = null;
      write -= 1;
    }

    for (let row = write; row >= 0; row -= 1) {
      state.board[row][col] = null;
    }
  }
}

function fillEmptyCells() {
  for (let col = 0; col < COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      if (!state.board[row][col]) {
        const tile = randomCandy();
        tile._fall = row + 1;
        state.board[row][col] = tile;
      }
    }
  }
}

function clearFallMarks() {
  for (const row of state.board) {
    for (const tile of row) {
      if (tile?._fall) delete tile._fall;
      if (tile?._merged) delete tile._merged;
    }
  }
}

function addWin(amount) {
  if (amount <= 0) return;
  state.currentWin += amount;
  state.balance += amount;
}

function pointFromTile(tile) {
  return {
    row: Number(tile.dataset.row),
    col: Number(tile.dataset.col),
  };
}

function pointFromSwipe(start, dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return null;

  const next = { row: start.row, col: start.col };
  if (Math.abs(dx) > Math.abs(dy)) {
    next.col += dx > 0 ? 1 : -1;
  } else {
    next.row += dy > 0 ? 1 : -1;
  }

  if (next.row < 0 || next.row >= ROWS || next.col < 0 || next.col >= COLS) return null;
  return next;
}

function tileSelector(point) {
  return `.tile[data-row="${point.row}"][data-col="${point.col}"]`;
}

function clearDragVisuals() {
  boardEl.querySelectorAll(".dragging, .drag-target").forEach((tile) => {
    tile.classList.remove("dragging", "drag-target");
    tile.style.removeProperty("--drag-x");
    tile.style.removeProperty("--drag-y");
  });
}

function updateDragVisual(event) {
  if (!state.pointer) return;

  const source = boardEl.querySelector(tileSelector(state.pointer));
  if (!source) return;

  const rect = source.getBoundingClientRect();
  const maxMove = rect.width + 5;
  let dx = event.clientX - state.pointer.x;
  let dy = event.clientY - state.pointer.y;

  if (Math.abs(dx) > Math.abs(dy)) {
    dx = Math.max(-maxMove, Math.min(maxMove, dx));
    dy = 0;
  } else {
    dy = Math.max(-maxMove, Math.min(maxMove, dy));
    dx = 0;
  }

  source.classList.add("dragging");
  source.style.setProperty("--drag-x", `${dx}px`);
  source.style.setProperty("--drag-y", `${dy}px`);

  boardEl.querySelectorAll(".drag-target").forEach((tile) => tile.classList.remove("drag-target"));
  const targetPoint = pointFromSwipe(state.pointer, dx, dy);
  if (targetPoint) {
    boardEl.querySelector(tileSelector(targetPoint))?.classList.add("drag-target");
  }
}

async function attemptSwap(from, to) {
  if (state.resolving) return;
  if (!hasLegalMove(state.board)) {
    await ensureLegalMove();
    return;
  }
  if (state.balance < currentBet()) {
    setStatus("餘額不足");
    playSound("error");
    return;
  }

  if (!isAdjacent(from, to)) return;

  state.selected = null;
  swap(state.board, from, to);
  const matches = findMatches(state.board);

  if (matches.cells.size === 0) {
    swap(state.board, from, to);
    state.invalid = `${to.row},${to.col}`;
    render();
    setStatus("沒有消除");
    playSound("error");
    await wait(260);
    state.invalid = null;
    render();
    return;
  }

  state.balance -= currentBet();
  state.currentWin = 0;
  state.slotFlash = Array(COLS).fill(null);
  playSound("move");
  await resolveMove(matches);
}

async function handleTileClick(row, col) {
  if (state.resolving) return;
  if (!hasLegalMove(state.board)) {
    await ensureLegalMove();
    return;
  }

  const point = { row, col };
  if (!state.selected) {
    state.selected = point;
    render();
    return;
  }

  if (state.selected.row === row && state.selected.col === col) {
    state.selected = null;
    render();
    return;
  }

  if (!isAdjacent(state.selected, point)) {
    state.selected = point;
    render();
    return;
  }

  await attemptSwap(state.selected, point);
}

async function resolveMove(initialMatches) {
  state.resolving = true;
  let matches = initialMatches;
  let cascades = 0;
  render();

  while (matches.cells.size > 0) {
    const clearScore = scoreRuns(matches.runs);
    addWin(clearScore);
    state.clearing = matches.cells;
    setStatus(cascades === 0 ? "消除派彩" : `連鎖 ${cascades + 1}`);
    render();
    playSound(cascades === 0 ? "match" : "cascade");
    await wait(resolveDelay(330, 120));

    for (const key of matches.cells) {
      const [row, col] = key.split(",").map(Number);
      if (state.board[row][col]?.kind === "candy") {
        state.board[row][col] = null;
      }
    }
    state.clearing = new Set();

    const collected = collectMultipliers();
    if (collected.length > 0) {
      state.slotFlash = Array(COLS).fill(null);
      for (const item of collected) {
        state.slotFlash[item.col] = item.value;
        state.filledSlots.add(item.col);
        addWin(currentBet() * item.value);
      }
      setStatus(collected.map((item) => `第${item.col + 1}槽 x${item.value}`).join("  "));
      render();
      spawnParticles(collected.length * 10);
      playSound("collect");
      await wait(resolveDelay(520, 170));
    }

    collapseColumns();
    fillEmptyCells();
    render();
    await wait(resolveDelay(430, 170));
    clearFallMarks();

    matches = findMatches(state.board);
    cascades += 1;
  }

  state.lastWin = state.currentWin;
  await maybeFullDropBonus();
  const showedWinCard = await maybeShowWinCard();
  state.slotFlash = Array(COLS).fill(null);
  state.resolving = false;
  render();
  await ensureLegalMove();
  setStatus(showedWinCard ? "大獎入帳" : "繼續追高倍糖果");
}

async function maybeShowWinCard() {
  const ratio = state.currentWin / currentBet();
  const tier = WIN_TIERS.find((item) => ratio >= item.ratio);
  if (!tier) return false;

  winLabelEl.textContent = tier.label;
  winMultiplierEl.textContent = `${Math.floor(ratio)}x`;
  winAmountEl.textContent = formatMoney(state.currentWin);
  winOverlay.classList.remove("hidden");
  spawnParticles(28);
  playSound("win");
  await wait(resolveDelay(1080, 620));
  winOverlay.classList.add("hidden");
  return true;
}

async function maybeFullDropBonus() {
  if (state.filledSlots.size < COLS) return;

  const bonus = currentBet() * 10;
  addWin(bonus);
  setStatus("FULL DROP BONUS");
  render();
  spawnParticles(30);
  playSound("win");
  await wait(resolveDelay(800, 480));
  state.board = buildBoard();
  state.filledSlots = new Set();
}

async function ensureLegalMove() {
  if (hasLegalMove(state.board)) return;
  const wasResolving = state.resolving;
  state.resolving = true;
  setStatus("無可走步，自動洗牌");
  render();
  await wait(resolveDelay(700, 280));
  reshuffleBoard();
  state.resolving = wasResolving;
  render();
}

function reshuffleBoard() {
  const multipliers = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const tile = state.board[row][col];
      if (tile?.kind === "multiplier") multipliers.push({ col, value: tile.value });
    }
  }

  let attempts = 0;
  do {
    state.board = makeCandyBoard();
    for (const item of multipliers) {
      let row = Math.floor(Math.random() * (ROWS - 2));
      let guard = 0;
      while (state.board[row][item.col]?.kind === "multiplier" && guard < 20) {
        row = Math.floor(Math.random() * (ROWS - 2));
        guard += 1;
      }
      state.board[row][item.col] = { kind: "multiplier", value: item.value };
    }
    attempts += 1;
  } while ((!hasLegalMove(state.board) || findMatches(state.board).cells.size > 0) && attempts < 80);

  if (!hasLegalMove(state.board) || findMatches(state.board).cells.size > 0) {
    forcePlayablePattern(state.board);
  }

  setStatus("盤面已洗牌");
}

function spawnParticles(count) {
  const colors = ["#ffdf5f", "#ff58c8", "#35c8ff", "#83ff58", "#ff8138", "#ffffff"];
  const host = document.querySelector(".play-area");

  for (let i = 0; i < count; i += 1) {
    const particle = document.createElement("span");
    particle.className = "particle";
    particle.style.setProperty("--x", `${35 + Math.random() * 30}%`);
    particle.style.setProperty("--y", `${44 + Math.random() * 26}%`);
    particle.style.setProperty("--dx", `${Math.random() * 220 - 110}px`);
    particle.style.setProperty("--dy", `${Math.random() * -190 - 40}px`);
    particle.style.setProperty("--r", `${Math.random() * 180}deg`);
    particle.style.setProperty("--color", randomItem(colors));
    host.appendChild(particle);
    window.setTimeout(() => particle.remove(), 950);
  }
}

function playSound(kind) {
  if (!state.sound) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  if (!state.audioContext) state.audioContext = new AudioContext();

  const context = state.audioContext;
  const osc = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;
  const settings = {
    move: [360, 0.04],
    match: [620, 0.08],
    cascade: [760, 0.07],
    collect: [980, 0.12],
    win: [1280, 0.2],
    error: [150, 0.08],
  }[kind] || [440, 0.06];

  osc.type = kind === "error" ? "sawtooth" : "triangle";
  osc.frequency.setValueAtTime(settings[0], now);
  if (kind === "win") osc.frequency.exponentialRampToValueAtTime(520, now + settings[1]);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + settings[1]);
  osc.connect(gain);
  gain.connect(context.destination);
  osc.start(now);
  osc.stop(now + settings[1] + 0.02);
}

boardEl.addEventListener("pointerdown", (event) => {
  const tile = event.target.closest(".tile");
  if (!tile || state.resolving) return;

  state.pointer = {
    ...pointFromTile(tile),
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
  };

  clearDragVisuals();
  event.preventDefault();
  tile.setPointerCapture?.(event.pointerId);
});

boardEl.addEventListener("pointermove", (event) => {
  if (!state.pointer || state.pointer.id !== event.pointerId) return;
  event.preventDefault();
  updateDragVisual(event);
});

boardEl.addEventListener("pointerup", async (event) => {
  if (!state.pointer || state.pointer.id !== event.pointerId) return;

  const start = state.pointer;
  const next = pointFromSwipe(start, event.clientX - start.x, event.clientY - start.y);
  state.pointer = null;
  clearDragVisuals();

  state.ignoreClick = true;
  window.setTimeout(() => {
    state.ignoreClick = false;
  }, 350);

  if (!next) {
    await handleTileClick(start.row, start.col);
    return;
  }

  await attemptSwap(start, next);
});

boardEl.addEventListener("pointercancel", () => {
  state.pointer = null;
  clearDragVisuals();
});

boardEl.addEventListener("click", (event) => {
  if (state.ignoreClick) return;
  const tile = event.target.closest(".tile");
  if (!tile) return;
  handleTileClick(Number(tile.dataset.row), Number(tile.dataset.col));
});

document.getElementById("betDown").addEventListener("click", () => {
  if (state.resolving) return;
  state.betIndex = Math.max(0, state.betIndex - 1);
  render();
});

document.getElementById("betUp").addEventListener("click", () => {
  if (state.resolving) return;
  state.betIndex = Math.min(BET_STEPS.length - 1, state.betIndex + 1);
  render();
});

fastButton.addEventListener("click", () => {
  state.fast = !state.fast;
  render();
});

function toggleSound() {
  state.sound = !state.sound;
  render();
}

soundToggle.addEventListener("click", toggleSound);
soundMenuButton.addEventListener("click", toggleSound);

menuButton.addEventListener("click", () => {
  menuPanel.classList.toggle("hidden");
});

closeMenu.addEventListener("click", () => {
  menuPanel.classList.add("hidden");
});

newBoardButton.addEventListener("click", () => {
  menuPanel.classList.add("hidden");
  startNewBoard(true);
});

modeButton.addEventListener("click", () => {
  if (state.resolving) return;
  state.mode = state.mode === "normal" ? "high" : "normal";
  menuPanel.classList.add("hidden");
  startNewBoard(true);
});

startNewBoard();
