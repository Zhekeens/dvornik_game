const COLS = 16;
const ROWS = 12;
const CELL = 48;
const MOVE_SPEED = 210;
const TURN_SPEED = 2.4;
const LEVELS = [
  { yard: "Двор у общежития", rank: "Стажёр", goal: 0.4, seconds: 110, dog: 50, pause: 1.8 },
  { yard: "Двор у школы", rank: "Дворник двора", goal: 0.5, seconds: 110, dog: 75, pause: 1.3 },
  { yard: "Жилой квартал", rank: "Старший смены", goal: 0.6, seconds: 100, dog: 95, pause: 1.0 },
  { yard: "Центральный участок", rank: "Бригадир", goal: 0.7, seconds: 100, dog: 115, pause: 0.75 },
  { yard: "Парадные дворы Москвы", rank: "Лучший дворник Москвы", goal: 0.8, seconds: 90, dog: 135, pause: 0.55 }
];
const FOV = Math.PI / 2.4;
const WIDTH = 384;
const HEIGHT = 288;
const HORIZON = 124;
const CAM_HEIGHT = 34;

const CITY_ANGLE = -Math.PI / 2;
const SUN_ANGLE = -Math.PI / 2 + 0.5;
const CITY_TOWERS = [
  { da: -0.52, w: 0.16, h: 50, kind: "slab" },
  { da: -0.38, w: 0.12, h: 96, kind: "twist" },
  { da: -0.26, w: 0.09, h: 72, kind: "slab" },
  { da: -0.16, w: 0.12, h: 108, kind: "spire" },
  { da: -0.05, w: 0.1, h: 82, kind: "slab" },
  { da: 0.07, w: 0.13, h: 104, kind: "mercury" },
  { da: 0.2, w: 0.14, h: 112, kind: "oko" },
  { da: 0.33, w: 0.11, h: 98, kind: "crown" },
  { da: 0.44, w: 0.1, h: 84, kind: "crown" },
  { da: 0.56, w: 0.15, h: 46, kind: "slab" }
];
const CLOUDS = [
  { angle: -2.2, y: 40, scale: 1.05 },
  { angle: -1.7, y: 22, scale: 0.7 },
  { angle: -1.25, y: 54, scale: 0.88 },
  { angle: -0.62, y: 28, scale: 0.64 }
];

const canvas = document.getElementById("yard");
const ctx = canvas.getContext("2d");
const bufferCanvas = document.createElement("canvas");
bufferCanvas.width = WIDTH;
bufferCanvas.height = HEIGHT;
const bufferCtx = bufferCanvas.getContext("2d", { willReadFrequently: true });
const frameBuffer = bufferCtx.createImageData(WIDTH, HEIGHT);
const pixels = frameBuffer.data;
const focal = WIDTH / 2 / Math.tan(FOV / 2);
let viewScaleX = 1;
let viewScaleY = 1;

const hud = document.getElementById("hud");
const startScreen = document.getElementById("start");
const endScreen = document.getElementById("end");
const progressLabel = document.getElementById("progress");
const timerLabel = document.getElementById("timer");
const saltLabel = document.getElementById("salt");
const barFill = document.getElementById("bar-fill");
const endTitle = document.getElementById("end-title");
const endText = document.getElementById("end-text");
const endKicker = document.getElementById("end-kicker");
const endGrade = document.getElementById("end-grade");
const endStars = document.getElementById("end-stars");
const endYard = document.getElementById("end-yard");
const endPercent = document.getElementById("end-percent");
const endFill = document.getElementById("end-fill");
const endMark = document.getElementById("end-mark");
const endGoalNote = document.getElementById("end-goal-note");
const endGoal = document.getElementById("end-goal");
const endTime = document.getElementById("end-time");
const endSalt = document.getElementById("end-salt");
const endRank = document.getElementById("end-rank");
const endTrack = document.getElementById("end-track");
const timeStat = document.querySelector(".stat-time");
const goalLabel = document.getElementById("goal");
const nextButton = document.getElementById("next");
const againButton = document.getElementById("again");
const menuButton = document.getElementById("to-menu");
const careerList = document.getElementById("career");
const music = document.getElementById("music");

const SAVE_KEY = "dvornik-moscow-progress";
let levelIndex = 0;
let unlocked = 0;
let cleared = -1;

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
    unlocked = Number.isInteger(saved.unlocked) ? saved.unlocked : 0;
    cleared = Number.isInteger(saved.cleared) ? saved.cleared : -1;
  } catch (error) {
    unlocked = 0;
    cleared = -1;
  }
  unlocked = Math.min(Math.max(unlocked, 0), LEVELS.length - 1);
  cleared = Math.min(Math.max(cleared, -1), LEVELS.length - 1);
}

function saveProgress() {
  localStorage.setItem(SAVE_KEY, JSON.stringify({ unlocked, cleared }));
}

function level() {
  return LEVELS[levelIndex];
}

const keys = new Set();
const obstacles = new Set([
  "2,2", "3,2", "11,2", "12,2", "13,2",
  "2,8", "2,9", "7,5", "8,5", "8,6",
  "13,8", "13,9", "5,10", "6,10"
]);
const saltSpawns = [
  { col: 1, row: 1 },
  { col: 14, row: 3 },
  { col: 6, row: 7 },
  { col: 9, row: 9 }
];
const props = [
  { col: 5, row: 1, kind: "lamp" },
  { col: 10, row: 1, kind: "lamp" },
  { col: 0, row: 6, kind: "lamp" },
  { col: 8, row: 10, kind: "bench" },
  { col: 4, row: 3, kind: "bench" },
  { col: 12, row: 6, kind: "bench" },
  { col: 1, row: 10, kind: "snowman" },
  { col: 15, row: 1, kind: "bin" },
  { col: 9, row: 3, kind: "bin" }
];

let snow = [];
let salt = [];
let flakes = [];
let cleanable = 0;
let player;
let dog;
let timeLeft;
let saltCount = 0;
let running = false;
let lastTime = null;
let clock = 0;
let audioCtx = null;
let lastSweep = 0;
const sprites = [];

const propCells = new Set(props.map((prop) => `${prop.col},${prop.row}`));

function isObstacle(col, row) {
  return obstacles.has(`${col},${row}`);
}

function isSolid(col, row) {
  return isObstacle(col, row) || propCells.has(`${col},${row}`);
}

function resetMap() {
  snow = [];
  salt = [];
  cleanable = 0;
  for (let row = 0; row < ROWS; row += 1) {
    snow[row] = [];
    salt[row] = [];
    for (let col = 0; col < COLS; col += 1) {
      const blocked = isObstacle(col, row);
      snow[row][col] = !blocked;
      salt[row][col] = false;
      if (!blocked) cleanable += 1;
    }
  }
  saltSpawns.forEach(({ col, row }) => {
    salt[row][col] = true;
  });
}

function cleanedRatio() {
  let count = 0;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (!isObstacle(col, row) && !snow[row][col]) count += 1;
    }
  }
  return count / cleanable;
}

function cellAt(x, y) {
  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return null;
  return { col, row };
}

function blockedAt(x, y, radius) {
  const points = [
    [x - radius, y - radius],
    [x + radius, y - radius],
    [x - radius, y + radius],
    [x + radius, y + radius]
  ];
  return points.some(([px, py]) => {
    if (px < 0 || py < 0 || px >= COLS * CELL || py >= ROWS * CELL) return true;
    const cell = cellAt(px, py);
    return !cell || isSolid(cell.col, cell.row);
  });
}

function setSnow(col, row, makeSnow) {
  if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return false;
  if (isObstacle(col, row) || snow[row][col] === makeSnow) return false;
  snow[row][col] = makeSnow;
  return true;
}

function paintArea(x, y, makeSnow) {
  const origin = cellAt(x, y);
  if (!origin) return false;
  let changed = false;
  for (let row = origin.row - 1; row <= origin.row + 1; row += 1) {
    for (let col = origin.col - 1; col <= origin.col + 1; col += 1) {
      if (setSnow(col, row, makeSnow)) changed = true;
    }
  }
  return changed;
}

function makeFlakes() {
  flakes = Array.from({ length: 72 }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT,
    r: Math.random() < 0.18 ? 2.2 + Math.random() * 1.6 : 0.7 + Math.random() * 1.2,
    speed: 18 + Math.random() * 52,
    drift: Math.random() * Math.PI * 2,
    a: 0.35 + Math.random() * 0.6
  }));
}

function spawnActors() {
  player = { x: CELL * 4.5, y: CELL * 6.5, angle: -Math.PI / 2, radius: 12, moving: false };
  dog = {
    x: CELL * 12.5,
    y: CELL * 3.5,
    radius: 12,
    tx: CELL * 12.5,
    ty: CELL * 3.5,
    wait: 0.4
  };
  timeLeft = level().seconds;
  saltCount = 0;
}

function pickDogTarget() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const col = 1 + Math.floor(Math.random() * (COLS - 2));
    const row = 1 + Math.floor(Math.random() * (ROWS - 2));
    if (!isObstacle(col, row)) {
      dog.tx = col * CELL + CELL / 2;
      dog.ty = row * CELL + CELL / 2;
      return;
    }
  }
}

function unlockAudio() {
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function tone(freq, duration, type, volume) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function playSweep() {
  if (!audioCtx || clock - lastSweep < 0.18) return;
  lastSweep = clock;
  tone(480 + Math.random() * 70, 0.07, "triangle", 0.03);
}

function playPickup() {
  tone(660, 0.08, "square", 0.04);
  tone(880, 0.12, "square", 0.03);
}

function playEnd(won) {
  if (won) {
    tone(523, 0.12, "triangle", 0.05);
    setTimeout(() => tone(659, 0.12, "triangle", 0.05), 120);
    setTimeout(() => tone(784, 0.2, "triangle", 0.05), 240);
  } else {
    tone(220, 0.25, "sawtooth", 0.03);
  }
}

function renderCareer() {
  careerList.innerHTML = LEVELS.map((item, index) => {
    const locked = index > unlocked;
    const done = index <= cleared;
    const state = locked ? "закрыт" : done ? "пройден" : "открыт";
    return `<button class="level-btn ${done ? "done" : ""} ${!locked && !done ? "open" : ""}" type="button" data-level="${index}" ${locked ? "disabled" : ""}>
      <span class="num">${index + 1}</span>
      <b>${item.rank}</b>
      <small>${item.yard} · убрать ${Math.round(item.goal * 100)}% · ${item.seconds} сек</small>
      <em>${state}</em>
    </button>`;
  }).join("");
}

function showMenu() {
  running = false;
  endScreen.classList.add("hidden");
  endScreen.classList.remove("win", "lose");
  startScreen.classList.remove("hidden");
  hud.classList.add("hidden");
  renderCareer();
}

function ensureMusic() {
  music.volume = 0.35;
  const pending = music.play();
  if (pending) pending.catch(() => {});
}

function startGame() {
  unlockAudio();
  ensureMusic();
  resetMap();
  spawnActors();
  running = true;
  lastTime = null;
  startScreen.classList.add("hidden");
  endScreen.classList.add("hidden");
  endScreen.classList.remove("win", "lose");
  hud.classList.remove("hidden");
  updateHud();
}

function bagsLabel(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} мешок`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} мешка`;
  return `${count} мешков`;
}

function renderEndTrack() {
  endTrack.innerHTML = LEVELS.map((item, index) => {
    const classes = [
      index <= cleared ? "done" : "",
      index === levelIndex ? "now" : "",
      index > unlocked ? "locked" : ""
    ].filter(Boolean).join(" ");
    return `<li class="${classes}"><b>${index + 1}</b><small>${item.rank}</small></li>`;
  }).join("");
}

function finishGame(won) {
  running = false;
  const percent = Math.round(cleanedRatio() * 100);
  const current = level();
  const goal = Math.round(current.goal * 100);
  const last = levelIndex === LEVELS.length - 1;
  const left = Math.max(0, Math.ceil(timeLeft));
  if (won) {
    cleared = Math.max(cleared, levelIndex);
    unlocked = Math.max(unlocked, Math.min(levelIndex + 1, LEVELS.length - 1));
    saveProgress();
  }
  const margin = percent - goal;
  let stars = 0;
  if (won) {
    stars = 1;
    if (margin >= 8 || left >= 25) stars = 2;
    if (margin >= 12 && left >= 12) stars = 3;
  }
  const grades = ["Не сдано", "Смена сдана", "Двор в порядке", "Чисто, как в Сити"];
  endStars.dataset.score = String(stars);
  endGrade.textContent = grades[stars];
  endKicker.textContent = won ? (last ? "Карьера завершена" : "Смена сдана") : "Смена не сдана";
  endTitle.textContent = won ? (last ? "Лучший дворник Москвы" : current.rank) : "Время вышло";
  endYard.textContent = current.yard;
  endPercent.textContent = `${percent}%`;
  endFill.style.width = `${Math.min(percent, 100)}%`;
  endMark.style.left = `${goal}%`;
  endGoalNote.textContent = won
    ? `цель ${goal}% · сверх плана ${Math.max(0, margin)}%`
    : `цель ${goal}% · не хватило ${Math.max(0, goal - percent)}%`;
  endGoal.textContent = `${goal}%`;
  endTime.textContent = won ? `осталось ${left} сек` : "вышло";
  endSalt.textContent = bagsLabel(saltCount);
  endRank.textContent = current.rank;
  if (won && last) {
    endText.textContent = "Парадные дворы Москвы убраны. Звание лучшего дворника Москвы остаётся за вами: любой двор можно пройти снова и побить оценку.";
  } else if (won) {
    const next = LEVELS[levelIndex + 1];
    endText.textContent = `Следующая смена — «${next.yard}». Там нужно убрать ${Math.round(next.goal * 100)}% и успеть за ${next.seconds} сек. Звание на кону: ${next.rank}.`;
  } else {
    endText.textContent = `До нормы звания «${current.rank}» не хватило убранного снега. На дворе четыре мешка соли, каждый добавляет 15 секунд.`;
  }
  nextButton.classList.toggle("hidden", !(won && !last));
  againButton.textContent = won ? "Ещё раз этот двор" : "Попробовать снова";
  endScreen.classList.remove("win", "lose");
  endScreen.classList.add(won ? "win" : "lose");
  endScreen.classList.remove("hidden");
  renderEndTrack();
  renderCareer();
  playEnd(won);
}

function updateHud() {
  const percent = Math.round(cleanedRatio() * 100);
  progressLabel.textContent = `${percent}%`;
  barFill.style.width = `${Math.min(percent / (level().goal * 100), 1) * 100}%`;
  timerLabel.textContent = String(Math.ceil(Math.max(timeLeft, 0)));
  saltLabel.textContent = String(saltCount);
  goalLabel.textContent = `${level().rank} · ${Math.round(level().goal * 100)}%`;
  timeStat.classList.toggle("warn", timeLeft <= 15);
}

function tryMove(nx, ny) {
  if (!blockedAt(nx, player.y, player.radius)) player.x = nx;
  if (!blockedAt(player.x, ny, player.radius)) player.y = ny;
}

function takeSalt() {
  const cell = cellAt(player.x, player.y);
  if (!cell || !salt[cell.row][cell.col]) return;
  salt[cell.row][cell.col] = false;
  saltCount += 1;
  timeLeft += 15;
  playPickup();
}

function update(dt) {
  clock += dt;
  let turn = 0;
  let throttle = 0;
  if (keys.has("arrowleft") || keys.has("a") || keys.has("ф")) turn -= 1;
  if (keys.has("arrowright") || keys.has("d") || keys.has("в")) turn += 1;
  if (keys.has("arrowup") || keys.has("w") || keys.has("ц")) throttle += 1;
  if (keys.has("arrowdown") || keys.has("s") || keys.has("ы")) throttle -= 1;
  player.angle += turn * TURN_SPEED * dt;
  player.moving = throttle !== 0;
  if (player.moving) {
    const cos = Math.cos(player.angle);
    const sin = Math.sin(player.angle);
    tryMove(player.x + cos * MOVE_SPEED * throttle * dt, player.y + sin * MOVE_SPEED * throttle * dt);
  }
  if (paintArea(player.x, player.y, false)) playSweep();
  const aheadX = player.x + Math.cos(player.angle) * 36;
  const aheadY = player.y + Math.sin(player.angle) * 36;
  paintArea(aheadX, aheadY, false);
  takeSalt();

  const toX = dog.tx - dog.x;
  const toY = dog.ty - dog.y;
  if (Math.hypot(toX, toY) < 10) {
    dog.wait -= dt;
    if (dog.wait <= 0) {
      pickDogTarget();
      dog.wait = level().pause;
    }
  } else {
    const step = level().dog * dt;
    const dist = Math.hypot(toX, toY);
    const nx = dog.x + (toX / dist) * step;
    const ny = dog.y + (toY / dist) * step;
    if (!blockedAt(nx, dog.y, dog.radius)) dog.x = nx;
    if (!blockedAt(dog.x, ny, dog.radius)) dog.y = ny;
    const under = cellAt(dog.x, dog.y);
    if (under) setSnow(under.col, under.row, true);
  }

  flakes.forEach((flake) => {
    flake.y += flake.speed * dt;
    flake.x += Math.sin(clock + flake.drift) * 16 * dt;
    if (flake.y > HEIGHT) {
      flake.y = -4;
      flake.x = Math.random() * WIDTH;
    }
  });

  timeLeft -= dt;
  updateHud();
  if (cleanedRatio() >= level().goal) finishGame(true);
  else if (timeLeft <= 0) finishGame(false);
}

function putPixel(x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const index = (y * WIDTH + x) * 4;
  pixels[index] = r;
  pixels[index + 1] = g;
  pixels[index + 2] = b;
  pixels[index + 3] = 255;
}

function groundColor(x, y, depth) {
  const cell = cellAt(x, y);
  const gx = x | 0;
  const gy = y | 0;
  let r;
  let g;
  let b;
  if (!cell) {
    r = 150;
    g = 168;
    b = 180;
  } else if (isObstacle(cell.col, cell.row)) {
    const n = (gx + gy * 3) & 3;
    r = 78 + n * 3;
    g = 104 + n * 2;
    b = 68;
  } else if (snow[cell.row][cell.col]) {
    const ridge = (gx & 15) < 2 ? -10 : 0;
    const speckle = ((gx * 13 + gy * 7) % 5) - 2;
    const spark = (gx * 17 + gy * 13) % 53 === 0 ? 18 : 0;
    const light = (((cell.col + cell.row) & 1) === 0 ? 232 : 222) + speckle + ridge + spark;
    r = light;
    g = light + 5;
    b = light + 12;
  } else {
    const joint = gx % 18 < 1 || gy % 18 < 1;
    const speckle = ((gx * 3 + gy * 5) % 5) - 2;
    const light = (((cell.col + cell.row) & 1) === 0 ? 118 : 106) + speckle;
    if (joint) {
      r = light - 18;
      g = light + 4;
      b = light - 16;
    } else {
      r = light + 6;
      g = light + 38;
      b = light + 8;
    }
  }
  const fog = Math.min(depth / 560, 0.62);
  return [
    r + (216 - r) * fog,
    g + (226 - g) * fog,
    b + (232 - b) * fog
  ];
}

function drawWorld() {
  const cos = Math.cos(player.angle);
  const sin = Math.sin(player.angle);
  const rx = -sin;
  const ry = cos;

  for (let y = 0; y < HORIZON; y += 1) {
    const fade = y / (HORIZON - 1);
    const curve = fade * fade;
    const r = 86 + curve * 140;
    const g = 124 + curve * 104;
    const b = 170 + curve * 64;
    for (let x = 0; x < WIDTH; x += 1) putPixel(x, y, r, g, b);
  }

  for (let y = HORIZON; y < HEIGHT; y += 1) {
    const depth = (CAM_HEIGHT * focal) / (y - HORIZON + 1);
    const half = depth * Math.tan(FOV / 2);
    let worldX = player.x + cos * depth - rx * half;
    let worldY = player.y + sin * depth - ry * half;
    const stepX = (rx * half * 2) / WIDTH;
    const stepY = (ry * half * 2) / WIDTH;
    for (let x = 0; x < WIDTH; x += 1) {
      const [r, g, b] = groundColor(worldX, worldY, depth);
      putPixel(x, y, r, g, b);
      worldX += stepX;
      worldY += stepY;
    }
  }
  bufferCtx.putImageData(frameBuffer, 0, 0);
}

function project(x, y) {
  const dx = x - player.x;
  const dy = y - player.y;
  const cos = Math.cos(player.angle);
  const sin = Math.sin(player.angle);
  const depth = dx * cos + dy * sin;
  const side = -dx * sin + dy * cos;
  return { depth, side };
}

function queueSprite(x, y, draw, scale) {
  const view = project(x, y);
  if (view.depth < 18 || view.depth > 640) return;
  const screenX = WIDTH / 2 + (view.side / view.depth) * focal;
  const size = (scale * focal) / view.depth;
  const foot = HORIZON + (CAM_HEIGHT * focal) / view.depth;
  sprites.push({ depth: view.depth, screenX, size, foot, draw });
}

function drawShadow(screenX, foot, width) {
  ctx.fillStyle = "rgba(40, 55, 70, 0.28)";
  ctx.beginPath();
  ctx.ellipse(screenX, foot, width, width * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawTree() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    drawShadow(screenX, foot, size * 0.38);
    ctx.fillStyle = "#5a3b28";
    ctx.fillRect(screenX - size * 0.055, foot - size * 0.46, size * 0.11, size * 0.46);
    ctx.fillStyle = "#3d291c";
    ctx.fillRect(screenX - size * 0.055, foot - size * 0.46, size * 0.03, size * 0.46);
    const tiers = [
      [0.32, 0.5, 0.32, "#1b6238"],
      [0.56, 0.4, 0.3, "#227445"],
      [0.8, 0.3, 0.28, "#2c8a52"],
      [1.02, 0.18, 0.24, "#34945c"]
    ];
    tiers.forEach(([base, half, rise, color]) => {
      const y = foot - size * base;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(screenX, y - size * rise);
      ctx.lineTo(screenX + size * half, y);
      ctx.lineTo(screenX - size * half, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#f4fbff";
      ctx.beginPath();
      ctx.moveTo(screenX, y - size * rise);
      ctx.lineTo(screenX + size * half * 0.62, y - size * rise * 0.42);
      ctx.lineTo(screenX + size * half * 0.16, y - size * rise * 0.18);
      ctx.lineTo(screenX - size * half * 0.48, y - size * rise * 0.46);
      ctx.closePath();
      ctx.fill();
    });
  };
}

function drawSaltSprite() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    drawShadow(screenX, foot, size * 0.32);
    ctx.fillStyle = "#f7f4ee";
    ctx.beginPath();
    ctx.moveTo(screenX - size * 0.22, foot - size * 0.08);
    ctx.quadraticCurveTo(screenX - size * 0.34, foot - size * 0.4, screenX, foot - size * 0.62);
    ctx.quadraticCurveTo(screenX + size * 0.34, foot - size * 0.4, screenX + size * 0.22, foot - size * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#e7d7a2";
    ctx.fillRect(screenX - size * 0.16, foot - size * 0.4, size * 0.32, size * 0.16);
    ctx.fillStyle = "#8d6a32";
    ctx.font = `700 ${Math.max(8, size * 0.22)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("соль", screenX, foot - size * 0.28);
    ctx.strokeStyle = "#c4b08a";
    ctx.lineWidth = Math.max(1, size * 0.04);
    ctx.beginPath();
    ctx.moveTo(screenX - size * 0.08, foot - size * 0.58);
    ctx.lineTo(screenX, foot - size * 0.48);
    ctx.lineTo(screenX + size * 0.08, foot - size * 0.58);
    ctx.stroke();
  };
}

function drawDogSprite() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    const bob = Math.abs(Math.sin(clock * 10)) * size * 0.03;
    drawShadow(screenX, foot, size * 0.42);
    const leg = (x, phase) => {
      const lift = Math.max(0, Math.sin(clock * 10 + phase)) * size * 0.06;
      ctx.fillStyle = "#8d5a32";
      ctx.fillRect(screenX + size * x, foot - size * 0.16 - lift - bob, size * 0.07, size * 0.16 + lift);
    };
    leg(-0.28, 0);
    leg(-0.12, Math.PI);
    leg(0.12, Math.PI);
    leg(0.26, 0);
    ctx.fillStyle = "#c47b4a";
    ctx.beginPath();
    ctx.ellipse(screenX, foot - size * 0.32 - bob, size * 0.38, size * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0d2b4";
    ctx.beginPath();
    ctx.ellipse(screenX + size * 0.06, foot - size * 0.28 - bob, size * 0.16, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d08958";
    ctx.beginPath();
    ctx.ellipse(screenX + size * 0.32, foot - size * 0.48 - bob, size * 0.16, size * 0.13, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#a86434";
    ctx.beginPath();
    ctx.ellipse(screenX + size * 0.22, foot - size * 0.58 - bob, size * 0.07, size * 0.11, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b241f";
    ctx.beginPath();
    ctx.arc(screenX + size * 0.38, foot - size * 0.52 - bob, Math.max(1, size * 0.025), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f6efe6";
    ctx.beginPath();
    ctx.ellipse(screenX + size * 0.46, foot - size * 0.46 - bob, size * 0.07, size * 0.045, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b241f";
    ctx.beginPath();
    ctx.arc(screenX + size * 0.5, foot - size * 0.46 - bob, Math.max(1, size * 0.018), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c42323";
    ctx.fillRect(screenX + size * 0.18, foot - size * 0.36 - bob, size * 0.12, size * 0.045);
    const wag = Math.sin(clock * 10) * size * 0.14;
    ctx.strokeStyle = "#a86434";
    ctx.lineWidth = Math.max(1.5, size * 0.045);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(screenX - size * 0.34, foot - size * 0.36 - bob);
    ctx.quadraticCurveTo(screenX - size * 0.48, foot - size * 0.42 - bob, screenX - size * 0.5, foot - size * 0.54 - bob + wag);
    ctx.stroke();
  };
}

function drawLamp() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    drawShadow(screenX, foot, size * 0.18);
    ctx.fillStyle = "#2f3b46";
    ctx.fillRect(screenX - size * 0.04, foot - size * 1.02, size * 0.08, size * 1.02);
    ctx.fillStyle = "#4a5966";
    ctx.fillRect(screenX - size * 0.16, foot - size * 1.08, size * 0.32, size * 0.05);
    ctx.fillStyle = "rgba(243, 210, 130, 0.38)";
    ctx.beginPath();
    ctx.arc(screenX, foot - size * 0.96, size * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f6e2a8";
    ctx.beginPath();
    ctx.moveTo(screenX - size * 0.12, foot - size * 0.86);
    ctx.lineTo(screenX - size * 0.08, foot - size * 1.04);
    ctx.lineTo(screenX + size * 0.08, foot - size * 1.04);
    ctx.lineTo(screenX + size * 0.12, foot - size * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff6d4";
    ctx.fillRect(screenX - size * 0.03, foot - size * 1.0, size * 0.035, size * 0.12);
    ctx.fillStyle = "#f7fbff";
    ctx.fillRect(screenX - size * 0.18, foot - size * 1.12, size * 0.36, size * 0.045);
  };
}

function drawBench() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    drawShadow(screenX, foot, size * 0.5);
    ctx.fillStyle = "#3e4c59";
    ctx.fillRect(screenX - size * 0.42, foot - size * 0.18, size * 0.07, size * 0.18);
    ctx.fillRect(screenX + size * 0.35, foot - size * 0.18, size * 0.07, size * 0.18);
    ctx.fillStyle = "#6d4b32";
    for (let slat = 0; slat < 4; slat += 1) {
      ctx.fillRect(screenX - size * 0.48, foot - size * (0.28 + slat * 0.055), size * 0.96, size * 0.032);
    }
    ctx.fillStyle = "#8d5a32";
    ctx.fillRect(screenX - size * 0.46, foot - size * 0.56, size * 0.08, size * 0.28);
    ctx.fillRect(screenX + size * 0.38, foot - size * 0.56, size * 0.08, size * 0.28);
    ctx.fillStyle = "#a56b3d";
    ctx.fillRect(screenX - size * 0.44, foot - size * 0.56, size * 0.88, size * 0.06);
    ctx.fillStyle = "#f7fbff";
    ctx.fillRect(screenX - size * 0.42, foot - size * 0.32, size * 0.84, size * 0.04);
  };
}

function drawSnowman() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    drawShadow(screenX, foot, size * 0.32);
    ctx.fillStyle = "#f7fbff";
    ctx.beginPath();
    ctx.arc(screenX, foot - size * 0.22, size * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(screenX, foot - size * 0.56, size * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e7eef5";
    ctx.beginPath();
    ctx.arc(screenX - size * 0.06, foot - size * 0.64, size * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b241f";
    ctx.beginPath();
    ctx.arc(screenX - size * 0.05, foot - size * 0.6, size * 0.018, 0, Math.PI * 2);
    ctx.arc(screenX + size * 0.045, foot - size * 0.6, size * 0.018, 0, Math.PI * 2);
    ctx.arc(screenX, foot - size * 0.18, size * 0.016, 0, Math.PI * 2);
    ctx.arc(screenX, foot - size * 0.3, size * 0.016, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e07a3d";
    ctx.beginPath();
    ctx.moveTo(screenX, foot - size * 0.56);
    ctx.lineTo(screenX + size * 0.14, foot - size * 0.52);
    ctx.lineTo(screenX, foot - size * 0.48);
    ctx.fill();
    ctx.strokeStyle = "#6d4b32";
    ctx.lineWidth = Math.max(1.5, size * 0.03);
    ctx.beginPath();
    ctx.moveTo(screenX - size * 0.12, foot - size * 0.46);
    ctx.lineTo(screenX - size * 0.32, foot - size * 0.58);
    ctx.moveTo(screenX + size * 0.12, foot - size * 0.46);
    ctx.lineTo(screenX + size * 0.3, foot - size * 0.38);
    ctx.stroke();
    ctx.fillStyle = "#c42323";
    ctx.fillRect(screenX - size * 0.12, foot - size * 0.48, size * 0.24, size * 0.055);
    ctx.fillRect(screenX - size * 0.025, foot - size * 0.54, size * 0.05, size * 0.12);
    ctx.fillStyle = "#2b241f";
    ctx.fillRect(screenX - size * 0.11, foot - size * 0.84, size * 0.22, size * 0.06);
    ctx.fillRect(screenX - size * 0.07, foot - size * 0.78, size * 0.14, size * 0.08);
    ctx.fillStyle = "#f7fbff";
    ctx.fillRect(screenX - size * 0.12, foot - size * 0.86, size * 0.24, size * 0.025);
  };
}

function drawBin() {
  return (sprite) => {
    const { screenX, size, foot } = sprite;
    drawShadow(screenX, foot, size * 0.28);
    ctx.fillStyle = "#2f6a48";
    ctx.fillRect(screenX - size * 0.24, foot - size * 0.58, size * 0.48, size * 0.58);
    ctx.fillStyle = "#3f8a5e";
    ctx.fillRect(screenX - size * 0.18, foot - size * 0.5, size * 0.07, size * 0.4);
    ctx.fillStyle = "#24543a";
    ctx.fillRect(screenX - size * 0.28, foot - size * 0.66, size * 0.56, size * 0.1);
    ctx.fillStyle = "#f7fbff";
    ctx.beginPath();
    ctx.ellipse(screenX, foot - size * 0.66, size * 0.18, size * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1e3f2d";
    ctx.lineWidth = Math.max(1, size * 0.03);
    ctx.beginPath();
    ctx.arc(screenX, foot - size * 0.62, size * 0.1, Math.PI, 0);
    ctx.stroke();
  };
}

const propDraw = {
  lamp: drawLamp,
  bench: drawBench,
  snowman: drawSnowman,
  bin: drawBin
};

function drawSprites() {
  sprites.length = 0;
  obstacles.forEach((key) => {
    const [col, row] = key.split(",").map(Number);
    queueSprite(col * CELL + CELL / 2, row * CELL + CELL / 2, drawTree(), 98);
  });
  props.forEach((prop) => {
    queueSprite(prop.col * CELL + CELL / 2, prop.row * CELL + CELL / 2, propDraw[prop.kind](), prop.kind === "bench" ? 52 : 58);
  });
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (salt[row][col]) queueSprite(col * CELL + CELL / 2, row * CELL + CELL / 2, drawSaltSprite(), 36);
    }
  }
  queueSprite(dog.x, dog.y, drawDogSprite(), 48);
  sprites.sort((a, b) => b.depth - a.depth);
  sprites.forEach((sprite) => sprite.draw(sprite));
}

function wrapAngle(angle) {
  const turn = Math.PI * 2;
  let value = (angle + Math.PI) % turn;
  if (value < 0) value += turn;
  return value - Math.PI;
}

function angleToScreen(angle, margin) {
  const delta = wrapAngle(angle - player.angle);
  if (Math.abs(delta) > FOV / 2 + margin) return null;
  return WIDTH / 2 + (Math.tan(delta) / Math.tan(FOV / 2)) * (WIDTH / 2);
}

function fitCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const nextW = Math.max(WIDTH, Math.round((rect.width || WIDTH) * dpr));
  const nextH = Math.max(HEIGHT, Math.round((rect.height || HEIGHT) * dpr));
  if (canvas.width !== nextW || canvas.height !== nextH) {
    canvas.width = nextW;
    canvas.height = nextH;
  }
  viewScaleX = canvas.width / WIDTH;
  viewScaleY = canvas.height / HEIGHT;
}

function drawSun() {
  const x = angleToScreen(SUN_ANGLE, 0.3);
  if (x == null) return;
  const y = 34;
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 40);
  glow.addColorStop(0, "rgba(255, 244, 210, 0.95)");
  glow.addColorStop(0.4, "rgba(255, 214, 140, 0.38)");
  glow.addColorStop(1, "rgba(255, 214, 140, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff6d2";
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, Math.PI * 2);
  ctx.fill();
}

function drawClouds() {
  CLOUDS.forEach((cloud) => {
    const x = angleToScreen(cloud.angle, 0.5);
    if (x == null) return;
    const s = cloud.scale;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.ellipse(x, cloud.y, 26 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 16 * s, cloud.y + 3 * s, 18 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 14 * s, cloud.y + 4 * s, 14 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(198, 214, 226, 0.4)";
    ctx.beginPath();
    ctx.ellipse(x + 2 * s, cloud.y + 6 * s, 20 * s, 4.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawWindows(left, top, w, h) {
  if (w < 8 || h < 14) return;
  const cols = Math.max(2, Math.min(6, Math.floor(w / 6)));
  const rows = Math.max(3, Math.min(16, Math.floor(h / 7)));
  const gapX = w / cols;
  const gapY = h / rows;
  const phase = Math.floor(clock * 0.7);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const seed = row * 5 + col * 3;
      const lit = seed % 7 === 1 || (seed + phase) % 19 === 0;
      ctx.fillStyle = lit ? "rgba(255, 214, 150, 0.92)" : "rgba(232, 244, 252, 0.2)";
      ctx.fillRect(
        left + col * gapX + gapX * 0.24,
        top + row * gapY + gapY * 0.24,
        Math.max(1, gapX * 0.48),
        Math.max(1, gapY * 0.46)
      );
    }
  }
}

function towerSpan(angularWidth, delta) {
  const half = angularWidth / 2;
  if (Math.abs(delta) + half > 1.15) return angularWidth / Math.tan(FOV / 2) * (WIDTH / 2);
  return Math.abs(Math.tan(delta + half) - Math.tan(delta - half)) / Math.tan(FOV / 2) * (WIDTH / 2);
}

function drawTower(cx, base, w, h, kind) {
  const left = cx - w / 2;
  const roof = base - h;
  const body = ctx.createLinearGradient(left, roof, left + w, base);
  if (kind === "mercury") {
    body.addColorStop(0, "#f0d7a4");
    body.addColorStop(0.45, "#d2a15a");
    body.addColorStop(1, "#8d6840");
  } else if (kind === "oko") {
    body.addColorStop(0, "#d7e9f6");
    body.addColorStop(0.4, "#7ea4c2");
    body.addColorStop(1, "#4d7392");
  } else {
    body.addColorStop(0, "#d5e4f0");
    body.addColorStop(0.45, "#7f9db6");
    body.addColorStop(1, "#56748c");
  }
  ctx.fillStyle = body;
  ctx.fillRect(left, roof, w, h);
  ctx.fillStyle = kind === "mercury" ? "rgba(90, 58, 24, 0.3)" : "rgba(24, 44, 62, 0.28)";
  ctx.fillRect(left + w * 0.72, roof, w * 0.28, h);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(left + w * 0.12, roof, Math.max(2, w * 0.12), h);

  let cap = roof;
  if (kind === "crown") {
    ctx.fillStyle = "#e7f1f8";
    ctx.fillRect(left + w * 0.16, roof - h * 0.08, w * 0.68, h * 0.08);
    ctx.fillRect(left + w * 0.32, roof - h * 0.16, w * 0.36, h * 0.08);
    ctx.fillStyle = "#8eacc2";
    ctx.fillRect(left + w * 0.42, roof - h * 0.22, w * 0.16, h * 0.06);
    cap = roof - h * 0.22;
  } else if (kind === "spire") {
    ctx.fillStyle = "#eef5fb";
    ctx.beginPath();
    ctx.moveTo(cx, roof - h * 0.2);
    ctx.lineTo(cx + Math.max(2, w * 0.09), roof + 1);
    ctx.lineTo(cx - Math.max(2, w * 0.09), roof + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 1.2, roof - h * 0.32, 2.4, h * 0.14);
    cap = roof;
  } else if (kind === "twist") {
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.fillRect(left - w * 0.18, roof + h * 0.2, w * 1.32, Math.max(3, h * 0.07));
    ctx.fillRect(left + w * 0.04, roof + h * 0.48, w * 1.02, Math.max(3, h * 0.065));
    ctx.fillRect(left - w * 0.1, roof + h * 0.74, w * 1.18, Math.max(3, h * 0.065));
  }

  drawWindows(left + 1, roof + 3, w - 2, h - 6);
  ctx.fillStyle = "#f7fbff";
  ctx.fillRect(left - 1, cap - 2, w + 2, 3);
}

function drawMoscowCity() {
  const towers = CITY_TOWERS.map((tower) => ({
    ...tower,
    delta: wrapAngle(CITY_ANGLE + tower.da - player.angle)
  }))
    .filter((tower) => Math.abs(tower.delta) < FOV / 2 + 0.18)
    .sort((a, b) => a.h - b.h);

  towers.forEach((tower) => {
    const x = WIDTH / 2 + (Math.tan(tower.delta) / Math.tan(FOV / 2)) * (WIDTH / 2);
    const w = Math.max(10, towerSpan(tower.w, tower.delta));
    drawTower(x, HORIZON + 3, w, tower.h, tower.kind);
  });

  const haze = ctx.createLinearGradient(0, HORIZON - 16, 0, HORIZON + 10);
  haze.addColorStop(0, "rgba(214, 226, 234, 0)");
  haze.addColorStop(1, "rgba(214, 226, 234, 0.4)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, HORIZON - 16, WIDTH, 26);
}

function drawPlunger() {
  const swing = player.moving ? Math.sin(clock * 12) * 0.35 : 0;
  ctx.save();
  ctx.translate(WIDTH * 0.68, HEIGHT + 10);
  ctx.rotate(-0.85 + swing);
  ctx.fillStyle = "#a56b3d";
  ctx.fillRect(-5, -138, 10, 150);
  ctx.fillStyle = "#8d5a32";
  ctx.beginPath();
  ctx.ellipse(0, -136, 8, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c42323";
  ctx.beginPath();
  ctx.moveTo(-10, -134);
  ctx.bezierCurveTo(-34, -142, -36, -168, -4, -174);
  ctx.quadraticCurveTo(0, -178, 4, -174);
  ctx.bezierCurveTo(36, -168, 34, -142, 10, -134);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#9e1c1c";
  ctx.beginPath();
  ctx.ellipse(0, -168, 30, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
  ctx.beginPath();
  ctx.ellipse(-8, -158, 8, 4, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlakes() {
  flakes.forEach((flake) => {
    ctx.fillStyle = `rgba(255,255,255,${flake.a})`;
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawCrosshair() {
  ctx.strokeStyle = "rgba(36, 58, 78, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2 - 8, HORIZON);
  ctx.lineTo(WIDTH / 2 + 8, HORIZON);
  ctx.moveTo(WIDTH / 2, HORIZON - 8);
  ctx.lineTo(WIDTH / 2, HORIZON + 8);
  ctx.stroke();
}

function drawMinimapSkyline(x, y, width) {
  const bars = [
    [6, "#8eafc6"],
    [10, "#6d94b0"],
    [13, "#b9d0e0"],
    [8, "#6a90ac"],
    [17, "#d7b56a"],
    [15, "#7eabcd"],
    [12, "#d5e4f0"],
    [14, "#6f98b4"],
    [9, "#8eb4cc"],
    [6, "#7fa6c0"]
  ];
  const gap = width / bars.length;
  ctx.strokeStyle = "rgba(90, 116, 136, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 18);
  ctx.lineTo(x + width, y + 18);
  ctx.stroke();
  bars.forEach(([height, color], index) => {
    const barW = Math.max(3, gap * 0.62);
    const barX = x + index * gap + (gap - barW) / 2;
    ctx.fillStyle = color;
    ctx.fillRect(barX, y + 18 - height, barW, height);
    if (index === 4) {
      ctx.fillStyle = "#f4e2b8";
      ctx.fillRect(barX + barW / 2 - 0.6, y + 18 - height - 4, 1.2, 4);
    }
  });
}

function drawMinimap() {
  const scale = 4;
  const mapW = COLS * scale;
  const mapH = ROWS * scale;
  const head = 36;
  const x = WIDTH - mapW - 18;
  const y = 8;
  ctx.fillStyle = "rgba(248, 251, 255, 0.9)";
  ctx.fillRect(x, y, mapW + 12, head + mapH + 8);
  ctx.fillStyle = "#3e5870";
  ctx.font = "700 8px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("Москва-Сити", x + 6, y + 3);
  drawMinimapSkyline(x + 6, y + 12, mapW);
  const gridX = x + 6;
  const gridY = y + head;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      if (isObstacle(col, row)) ctx.fillStyle = "#1f6b3a";
      else if (snow[row][col]) ctx.fillStyle = "#d5e4ee";
      else ctx.fillStyle = "#6f9a55";
      ctx.fillRect(gridX + col * scale, gridY + row * scale, scale, scale);
    }
  }
  ctx.fillStyle = "#245c9a";
  ctx.beginPath();
  ctx.arc(gridX + player.x / CELL * scale, gridY + player.y / CELL * scale, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.textBaseline = "alphabetic";
}

function drawVignette() {
  const glow = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.58, WIDTH * 0.18, WIDTH / 2, HEIGHT * 0.55, WIDTH * 0.72);
  glow.addColorStop(0, "rgba(0,0,0,0)");
  glow.addColorStop(1, "rgba(16, 28, 42, 0.28)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function draw() {
  if (!player) return;
  fitCanvas();
  drawWorld();
  ctx.setTransform(viewScaleX, 0, 0, viewScaleY, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bufferCanvas, 0, 0);
  ctx.imageSmoothingEnabled = true;
  drawSun();
  drawClouds();
  drawMoscowCity();
  drawSprites();
  drawFlakes();
  drawVignette();
  drawCrosshair();
  drawPlunger();
  if (running) drawMinimap();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function frame(timestamp) {
  if (lastTime == null) lastTime = timestamp;
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  if (running) update(dt);
  else clock += dt;
  if (snow.length) draw();
  requestAnimationFrame(frame);
}

function nextPlayableLevel() {
  const next = Math.min(cleared + 1, LEVELS.length - 1);
  return Math.min(Math.max(next, 0), unlocked);
}

document.getElementById("play").addEventListener("click", () => {
  levelIndex = nextPlayableLevel();
  startGame();
});

careerList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-level]");
  if (!button || button.disabled) return;
  levelIndex = Number(button.dataset.level);
  startGame();
});
nextButton.addEventListener("click", () => {
  levelIndex = Math.min(levelIndex + 1, LEVELS.length - 1);
  startGame();
});
againButton.addEventListener("click", startGame);
menuButton.addEventListener("click", showMenu);
loadProgress();
renderCareer();

window.addEventListener("keydown", (event) => {
  keys.add(event.key.toLowerCase());
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) event.preventDefault();
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});

resetMap();
spawnActors();
makeFlakes();
draw();
requestAnimationFrame(frame);
