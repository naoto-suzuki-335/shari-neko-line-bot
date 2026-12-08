"use strict";

const side = 6;
const stages = [
  {
    layout: ["..CCC.", ".CCCC.", "CCCCCC", "CCXCCC", "CCXCCC", "CCCCCC"],
    turnLimit: 6,
    prompt: "ねこを全員、箱へ。",
  },
  {
    layout: [".....C", "X....C", ".CC.CC", "CXCCXC", "C.CCXC", "CXCCCC"],
    turnLimit: 4,
    prompt: "座布団の向こうに、ねこを取り残さないように。",
  },
  {
    layout: [".C....", ".C.CC.", ".CCCC.", ".CCCXC", "CXCX.C", "CCXCCC"],
    turnLimit: 4,
    prompt: "箱に入れたあと、上のねこが落ちてきます。",
  },
  {
    layout: [".C..C.", "...CC.", ".CCCC.", ".CCCXC", "CXCX.C", "CCXCCC"],
    turnLimit: 4,
    prompt: "箱に入れる順番で、次につながるねこが変わります。",
  },
].map(stage => {
  const tiles = stage.layout.join("").split("");
  return { ...stage, tiles, target: tiles.filter(tile => tile === "C").length };
});
const catImage = number => `../hide-and-seek/assets/${number}.png`;

const intro = document.querySelector("[data-intro]");
const introVideo = document.querySelector("[data-intro-video]");
const game = document.querySelector("[data-game]");
const start = document.querySelector("[data-start]");
const board = document.querySelector("[data-board]");
const stageButtons = document.querySelectorAll("[data-stage]");
const send = document.querySelector("[data-send]");
const clear = document.querySelector("[data-clear]");
const restart = document.querySelector("[data-restart]");
const box = document.querySelector("[data-box]");
const packing = box.closest(".packing");
const boxCat = document.querySelector("[data-box-cat]");
const count = document.querySelector("[data-count]");
const moves = document.querySelector("[data-moves]");
const status = document.querySelector("[data-status]");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const narrowScreen = window.matchMedia("(max-width: 580px)");

let stage = stages[0];
let tiles, path, packed, turns, phase, round, drag;
const cells = stages[0].tiles.map((_, index) => {
  const cell = document.createElement("button");
  cell.type = "button";
  cell.className = "cell";
  cell.dataset.cell = index;
  const face = document.createElement("img");
  face.alt = "";
  face.src = catImage("001");
  face.draggable = false;
  cell.append(face);
  board.append(cell);
  return { cell, face };
});

function render() {
  for (const [index, { cell, face }] of cells.entries()) {
    const tile = tiles[index];
    const selected = path.includes(index);
    const label = tile === "C" ? "ねこ" : tile === "X" ? "座布団" : "空きマス";
    cell.classList.toggle("is-cushion", tile === "X");
    cell.classList.toggle("is-empty", tile === ".");
    cell.setAttribute("aria-label", `${Math.floor(index / side) + 1}行${index % side + 1}列、${label}`);
    cell.setAttribute("aria-pressed", String(selected));
    cell.disabled = tile !== "C";
    cell.setAttribute("aria-disabled", String(tile !== "C" || phase !== "play"));
    face.hidden = tile !== "C";
    const src = catImage(selected ? "005" : "001");
    if (face.getAttribute("src") !== src) face.src = src;
  }
  send.disabled = phase !== "play" || path.length < 3;
  clear.disabled = phase !== "play" || path.length === 0;
  count.textContent = `${packed} / ${stage.target}匹`;
  moves.textContent = `あと ${stage.turnLimit - turns} 手`;
}

function reset() {
  round = (round || 0) + 1;
  tiles = stage.tiles.slice();
  path = [];
  packed = 0;
  turns = 0;
  phase = "play";
  drag = null;
  box.classList.remove("is-closed", "is-peeking");
  status.textContent = stage.prompt;
  render();
}

function adjacent(a, b) {
  return Math.abs(Math.floor(a / side) - Math.floor(b / side)) +
    Math.abs(a % side - b % side) === 1;
}

function select(index) {
  if (phase !== "play" || tiles[index] !== "C") return;
  const last = path.at(-1);
  if (path.length > 1 && index === path.at(-2)) {
    path.pop();
  } else if (path.includes(index)) {
    return;
  } else if (last === undefined || adjacent(last, index)) {
    path.push(index);
  } else {
    return;
  }
  render();
}

function settle() {
  for (let column = 0; column < side; column++) {
    let destination = side - 1;
    for (let row = side - 1; row >= 0; row--) {
      const index = row * side + column;
      if (tiles[index] === "X") {
        destination = row - 1;
      } else if (tiles[index] === "C") {
        tiles[index] = ".";
        tiles[destination * side + column] = "C";
        destination--;
      }
    }
  }
}

async function flyToBox(indexes) {
  if (reducedMotion.matches || typeof box.animate !== "function") return;
  const end = box.getBoundingClientRect();
  const animations = indexes.map((index, position) => {
    const start = cells[index].cell.getBoundingClientRect();
    const flying = document.createElement("img");
    flying.className = "flying-cat";
    flying.alt = "";
    flying.src = catImage(position === indexes.length - 1 && indexes.length >= 5 ? "008" : "005");
    flying.style.left = `${start.left}px`;
    flying.style.top = `${start.top}px`;
    flying.style.width = `${start.width}px`;
    flying.style.height = `${start.height}px`;
    document.body.append(flying);
    const x = end.left + end.width / 2 - start.left - start.width / 2;
    const y = end.top + end.height / 2 - start.top - start.height / 2;
    const animation = flying.animate([
      { transform: "scale(1)", opacity: 1 },
      { transform: `translate(${x}px, ${y}px) scale(.45)`, opacity: .9, offset: .84 },
      { transform: `translate(${x}px, ${y + 12}px) scale(.25)`, opacity: 0 },
    ], { duration: 330, delay: Math.min(position * 32, 200), easing: "ease-in-out", fill: "both" });
    return animation.finished.catch(() => {}).finally(() => flying.remove());
  });
  await Promise.all(animations);
}

function hasPlayableChain() {
  return tiles.some((tile, index) => tile === "C" &&
    tiles.filter((neighbor, other) => neighbor === "C" && adjacent(index, other)).length >= 2);
}

async function pack() {
  if (phase !== "play" || path.length < 3) return;
  const currentRound = round;
  const returningFocus = send === document.activeElement;
  const indexes = path;
  const flight = flyToBox(indexes);
  phase = "packing";
  path = [];
  indexes.forEach(index => { tiles[index] = "."; });
  render();
  await flight;
  if (round !== currentRound) return;

  packed += indexes.length;
  turns++;
  settle();
  if (packed === stage.target) {
    phase = "done";
    box.classList.add("is-closed");
    status.textContent = "全員、入りました。";
    render();
    if (returningFocus) restart.focus();
    const pause = reducedMotion.matches ? 100 : 620;
    window.setTimeout(() => {
      if (round !== currentRound) return;
      boxCat.src = catImage("008");
      box.classList.add("is-peeking");
      status.textContent = "ここで寝ます。";
      if (narrowScreen.matches) {
        const viewport = window.visualViewport;
        const visibleBottom = viewport
          ? viewport.offsetTop + viewport.height
          : window.innerHeight;
        const hiddenHeight = packing.getBoundingClientRect().bottom - visibleBottom;
        if (hiddenHeight > 0) {
          window.scrollBy({ top: Math.ceil(hiddenHeight), behavior: reducedMotion.matches ? "instant" : "smooth" });
        }
      }
    }, pause);
    return;
  }
  const outOfTurns = turns === stage.turnLimit;
  if (outOfTurns || !hasPlayableChain()) {
    phase = "done";
    status.textContent = outOfTurns
      ? "手数を使い切りました。"
      : "つながるねこが３匹いなくなりました。";
  } else {
    phase = "play";
    status.textContent = `${indexes.length}匹、入りました。`;
  }
  render();
  if (returningFocus) {
    const next = cells.find((_, index) => tiles[index] === "C");
    (phase === "play" && next ? next.cell : restart).focus();
  }
}

function cellAt(target) {
  const cell = target?.closest("[data-cell]");
  return cell && board.contains(cell) ? Number(cell.dataset.cell) : -1;
}

board.addEventListener("pointerdown", event => {
  if (phase !== "play" || drag || event.button !== 0) return;
  const index = cellAt(event.target);
  if (tiles[index] !== "C") return;
  drag = { id: event.pointerId, start: index, moved: false, previous: path.slice() };
  board.setPointerCapture(event.pointerId);
  select(index);
});
board.addEventListener("pointermove", event => {
  if (drag?.id !== event.pointerId) return;
  const index = cellAt(document.elementFromPoint(event.clientX, event.clientY));
  if (index === -1 || (!drag.moved && index === drag.start)) return;
  drag.moved = true;
  select(index);
});
board.addEventListener("pointerup", event => {
  if (drag?.id !== event.pointerId) return;
  const shouldPack = drag.moved;
  drag = null;
  if (shouldPack) pack();
});
board.addEventListener("pointercancel", event => {
  if (drag?.id !== event.pointerId) return;
  path = drag.previous;
  drag = null;
  render();
});
board.addEventListener("click", event => {
  if (event.detail === 0) select(cellAt(event.target));
});
clear.addEventListener("click", () => { path = []; render(); });
send.addEventListener("click", pack);
stageButtons.forEach((button, index) => {
  button.addEventListener("click", () => {
    if (stage === stages[index]) return;
    stage = stages[index];
    stageButtons.forEach(other => other.setAttribute("aria-pressed", String(other === button)));
    reset();
  });
});
restart.addEventListener("click", reset);
start.addEventListener("click", () => {
  introVideo.pause();
  intro.hidden = true;
  game.hidden = false;
  document.querySelector("#how").focus();
});
reset();
if (!reducedMotion.matches) {
  introVideo.play().catch(() => {});
}
