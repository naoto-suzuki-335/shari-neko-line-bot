(() => {
  "use strict";

  const catImages = {
    "お茶": "assets/02_happy.png",
    "梅干し": "assets/06_sweat.png",
    "のり": "assets/05_sleepy.png",
    "たくあん": "assets/04_surprised.png",
    "鮭": "assets/07_grumpy.png",
    "ごま": "assets/03_sad.png",
    "昆布": "assets/08_onigiri.png",
    "おかか": "assets/01_basic.png"
  };
  const cats = Object.keys(catImages);

  const stages = [
    {
      name: "練習",
      rows: 1,
      columns: 4,
      clues: [
        ["last", "たくあん"],
        ["right", "梅干し", "お茶"],
        ["left", "のり", "お茶"]
      ]
    },
    {
      name: "第1問",
      rows: 2,
      columns: 3,
      clues: [
        ["top", "お茶"],
        ["across", "梅干し", "お茶"],
        ["right", "のり", "お茶"],
        ["immediateLeft", "たくあん", "梅干し"],
        ["across", "鮭", "たくあん"]
      ]
    },
    {
      name: "第2問",
      rows: 2,
      columns: 3,
      clues: [
        ["top", "ごま"],
        ["sameRow", "梅干し", "ごま"],
        ["diagonal", "梅干し", "鮭"],
        ["left", "たくあん", "梅干し"],
        ["across", "のり", "ごま"],
        ["notAdjacent", "たくあん", "ごま"]
      ]
    },
    {
      name: "最終問題",
      rows: 2,
      columns: 4,
      clues: [
        ["top", "おかか"],
        ["notAdjacent", "たくあん", "おかか"],
        ["sameRow", "のり", "昆布"],
        ["diagonal", "お茶", "おかか"],
        ["left", "鮭", "のり"],
        ["across", "鮭", "おかか"],
        ["diagonal", "お茶", "ごま"],
        ["adjacent", "お茶", "のり"]
      ]
    }
  ];

  const templates = {
    last: () => "右はし",
    top: () => "上の列",
    across: (cat) => `${cat}の向かい`,
    right: (cat) => `${cat}のすぐ右`,
    immediateLeft: (cat) => `${cat}のすぐ左`,
    left: (cat) => `${cat}より左`,
    sameRow: (cat) => `${cat}と同じ列`,
    diagonal: (cat) => `${cat}の斜め向かい`,
    notAdjacent: (cat) => `${cat}のとなりではない`,
    adjacent: (cat) => `${cat}のとなり`
  };

  const matches = {
    last: (a, b, columns) => a === columns - 1,
    top: (a, b, columns) => a < columns,
    across: (a, b, columns) => a !== b && a % columns === b % columns,
    right: (a, b, columns) => matches.sameRow(a, b, columns) && a === b + 1,
    immediateLeft: (a, b, columns) => matches.right(b, a, columns),
    left: (a, b, columns) => matches.sameRow(a, b, columns) && a < b,
    sameRow: (a, b, columns) => Math.floor(a / columns) === Math.floor(b / columns),
    diagonal: (a, b, columns) => !matches.sameRow(a, b, columns) && Math.abs(a % columns - b % columns) === 1,
    notAdjacent: (a, b, columns) => !matches.adjacent(a, b, columns),
    adjacent: (a, b, columns) => matches.sameRow(a, b, columns) && Math.abs(a - b) === 1
  };

  function solves(stage, seats) {
    return seats.every(Boolean) && stage.clues.every(([kind, first, second]) =>
      matches[kind](seats.indexOf(first), seats.indexOf(second), stage.columns)
    );
  }

  const byId = (id) => document.getElementById(id);
  const stageNav = byId("stages");
  const wideLayout = window.matchMedia("(min-width: 720px)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cluePanel = byId("clue-panel");
  const clueList = byId("clues");
  const board = byId("board");
  const pool = byId("pool");
  const check = byId("check");
  const next = byId("next");
  const status = byId("status");

  let stageIndex;
  let seats;
  let selected;
  let solved;
  let tutorialRevealed;
  let seatButtons;
  let catButtons;

  function makeButton(className, onclick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.addEventListener("click", onclick);
    return button;
  }

  function makeCatButton(className, onclick) {
    const button = makeButton(className, onclick);
    const image = document.createElement("img");
    image.alt = "";
    const label = document.createElement("span");
    button.append(image, label);
    return { button, image, label };
  }

  const stageButtons = stages.map((stage, index) => {
    const button = makeButton("", () => {
      startStage(index);
      scrollToClues();
    });
    button.textContent = stage.name;
    stageNav.append(button);
    return button;
  });

  function scrollToClues() {
    if (wideLayout.matches) return;
    cluePanel.focus({ preventScroll: true });
    const offset = cluePanel.getBoundingClientRect().top - 8;
    if (Math.abs(offset) <= 1) return;
    window.scrollBy({ top: offset, behavior: reducedMotion.matches ? "instant" : "smooth" });
  }

  function startStage(index) {
    stageIndex = index;
    const stage = stages[index];
    seats = Array(stage.rows * stage.columns).fill("");
    selected = "";
    solved = false;
    tutorialRevealed = index !== 0;
    board.classList.remove("solved");
    board.style.setProperty("--columns", stage.columns);
    board.replaceChildren();
    pool.replaceChildren();
    seatButtons = [];
    catButtons = cats.slice(0, seats.length).map((cat) => {
      const item = makeCatButton("cat", () => selectCat(cat));
      item.image.src = catImages[cat];
      item.label.textContent = cat;
      pool.append(item.button);
      return { ...item, cat };
    });
    for (let row = 0; row < stage.rows; row += 1) {
      const rowElement = document.createElement("div");
      rowElement.className = "row";
      const rowLabel = document.createElement("p");
      rowLabel.className = "row-label";
      rowLabel.textContent = stage.rows === 1 ? "左から右へ" : ["上の列", "下の列"][row];
      const grid = document.createElement("div");
      grid.className = "seats";
      for (let column = 0; column < stage.columns; column += 1) {
        const index = row * stage.columns + column;
        const item = makeCatButton("seat", () => selectSeat(index));
        item.button.style.setProperty("--delay", `${index * 75}ms`);
        grid.append(item.button);
        seatButtons.push({ ...item, position: `${rowLabel.textContent}、左から${column + 1}番目` });
      }
      rowElement.append(rowLabel, grid);
      board.append(rowElement);
    }
    stageButtons.forEach((button, i) => button.setAttribute("aria-pressed", i === index));
    renderClues();
    status.textContent = index === 0 ? "まず、たくあんのねこを案内しましょう。" : "";
    render();
  }

  function renderClues() {
    const clues = stages[stageIndex].clues;
    clueList.replaceChildren(...clues.slice(0, tutorialRevealed ? clues.length : 1).map(([kind, first, second]) => {
      const item = document.createElement("li");
      item.textContent = `${first}のねこは、${templates[kind](second)}。`;
      return item;
    }));
  }

  function render() {
    seatButtons.forEach(({ button, image, label, position }, i) => {
      const cat = seats[i];
      image.hidden = !cat;
      if (cat) image.src = catImages[cat];
      else image.removeAttribute("src");
      label.textContent = cat || "空席";
      button.disabled = solved;
      button.setAttribute("aria-label", `${position}、${label.textContent}`);
      button.setAttribute("aria-pressed", Boolean(cat && cat === selected));
    });
    catButtons.forEach(({ button, cat }) => {
      button.hidden = seats.includes(cat);
      button.setAttribute("aria-pressed", cat === selected);
    });
    check.disabled = solved || !seats.every(Boolean);
    next.hidden = !solved || stageIndex === stages.length - 1;
  }

  function selectCat(cat) {
    selected = selected === cat ? "" : cat;
    status.textContent = selected ? `${selected}のねこを選びました。` : "";
    render();
  }

  function selectSeat(index) {
    const occupant = seats[index];
    if (!selected || selected === occupant) {
      if (occupant) selectCat(occupant);
      else status.textContent = "先に、ねこを選んでください。";
      return;
    }
    const previousSeat = seats.indexOf(selected);
    if (previousSeat !== -1) seats[previousSeat] = occupant;
    seats[index] = selected;
    selected = "";
    status.textContent = "";
    if (!tutorialRevealed && seats.at(-1) === "たくあん") {
      tutorialRevealed = true;
      renderClues();
      status.textContent = "置けました。残りのヒントを見てみましょう。";
    }
    render();
  }

  check.addEventListener("click", () => {
    if (check.disabled) return;
    if (!solves(stages[stageIndex], seats)) {
      status.textContent = "まだ合わないヒントがあります。席を見直してみましょう。";
      return;
    }
    selected = "";
    solved = true;
    board.classList.add("solved");
    status.textContent = stageIndex === stages.length - 1 ? "全員、ぴったりです。お茶にしましょう。" : "ぴったりです。";
    render();
    if (!next.hidden) next.focus();
    else byId("reset").focus();
  });
  byId("reset").addEventListener("click", () => startStage(stageIndex));
  next.addEventListener("click", () => {
    if (next.hidden) return;
    startStage(stageIndex + 1);
    if (wideLayout.matches) stageButtons[stageIndex].focus();
    scrollToClues();
  });

  startStage(0);
})();
