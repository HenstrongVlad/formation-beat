/* Один бой: колонны бьют напротив, ход как в строю — хвост, удаление, три шага. */

(function () {
  "use strict";

  var SIZE = 4;
  var COLORS = 3;
  var STEPS_PER_TURN = 3;
  var CHARGE_TURNS = 2;
  var MAX_HP = 28;
  var ROW_DAMAGE = 5;
  var COMBO_BONUS = 4;
  var BLOCK_DAMAGE = 2;
  var LONG_PRESS_MS = 480;

  var tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  var nameEl = document.getElementById("player-name");
  var user = tg && tg.initDataUnsafe ? tg.initDataUnsafe.user : null;
  var playerName = "Гость";
  if (user) {
    playerName = user.first_name || user.username || "Гость";
  }
  nameEl.textContent = playerName;

  var enemyBoardEl = document.getElementById("enemy-board");
  var playerBoardEl = document.getElementById("player-board");
  var enemyTimersEl = document.getElementById("enemy-timers");
  var playerTimersEl = document.getElementById("player-timers");
  var swapsEl = document.getElementById("swaps-left");
  var hintEl = document.getElementById("hint");
  var bannerEl = document.getElementById("beat-banner");
  var enemyHpFill = document.getElementById("enemy-hp-fill");
  var playerHpFill = document.getElementById("player-hp-fill");
  var enemyHpText = document.getElementById("enemy-hp-text");
  var playerHpText = document.getElementById("player-hp-text");
  var overlayEl = document.getElementById("end-overlay");
  var endTitleEl = document.getElementById("end-title");
  var endTextEl = document.getElementById("end-text");
  var restartBtn = document.getElementById("restart-btn");
  var deleteBtn = document.getElementById("delete-btn");
  var endTurnBtn = document.getElementById("end-turn-btn");

  var state = null;
  var selected = null;
  var busy = false;
  var pressTimer = null;
  var pressDelete = false;
  var HINT_PLAYER =
    "Хвост колонны — в другую колонну. Среднюю фигуру: удержите или «Удалить». Правая кнопка тоже удаляет.";

  function randColor() {
    return Math.floor(Math.random() * COLORS);
  }

  function backRow(sideName) {
    return sideName === "player" ? SIZE - 1 : 0;
  }

  /* Сетка без готовой колонны и стены, чтобы бой начинался с чистого поля. */
  function makeGrid() {
    var grid = [];
    var r;
    var c;
    for (r = 0; r < SIZE; r++) {
      grid[r] = [];
      for (c = 0; c < SIZE; c++) {
        grid[r][c] = randColor();
      }
    }
    var guard = 0;
    while ((findAttackColumns(grid).length || findWalls(grid).length) && guard < 80) {
      for (r = 0; r < SIZE; r++) {
        for (c = 0; c < SIZE; c++) {
          grid[r][c] = randColor();
        }
      }
      guard += 1;
    }
    return grid;
  }

  function cloneGrid(grid) {
    return grid.map(function (row) {
      return row.slice();
    });
  }

  /* Колонна заряжена, если подряд стоят не меньше трёх юнитов одного цвета. */
  function columnCharge(grid, col) {
    var best = null;
    var r = 0;
    var start;
    var color;
    var len;
    while (r < SIZE) {
      color = grid[r][col];
      if (color === null || color === undefined) {
        r += 1;
        continue;
      }
      start = r;
      len = 1;
      r += 1;
      while (r < SIZE && grid[r][col] === color) {
        len += 1;
        r += 1;
      }
      if (len >= 3 && (!best || len > best.rows.length)) {
        best = { col: col, color: color, rows: [] };
        for (start = r - len; start < r; start++) {
          best.rows.push(start);
        }
      }
    }
    return best;
  }

  function findAttackColumns(grid) {
    var cols = [];
    var c;
    var charge;
    for (c = 0; c < SIZE; c++) {
      charge = columnCharge(grid, c);
      if (charge) {
        cols.push(charge);
      }
    }
    return cols;
  }

  /* Стена: в ряду подряд не меньше трёх юнитов одного цвета. */
  function rowWalls(grid, row) {
    var walls = [];
    var c = 0;
    var start;
    var color;
    var len;
    var cols;
    var i;
    while (c < SIZE) {
      color = grid[row][c];
      if (color === null || color === undefined) {
        c += 1;
        continue;
      }
      start = c;
      len = 1;
      c += 1;
      while (c < SIZE && grid[row][c] === color) {
        len += 1;
        c += 1;
      }
      if (len >= 3) {
        cols = [];
        for (i = start; i < start + len; i++) {
          cols.push(i);
        }
        walls.push({ row: row, color: color, cols: cols });
      }
    }
    return walls;
  }

  function findWalls(grid) {
    var walls = [];
    var r;
    for (r = 0; r < SIZE; r++) {
      walls = walls.concat(rowWalls(grid, r));
    }
    return walls;
  }

  function formationKeys(grid) {
    var keys = [];
    var attacks = findAttackColumns(grid);
    var walls = findWalls(grid);
    var i;
    for (i = 0; i < attacks.length; i++) {
      keys.push("a:" + attacks[i].col + ":" + attacks[i].color);
    }
    for (i = 0; i < walls.length; i++) {
      keys.push("w:" + walls[i].row + ":" + walls[i].color + ":" + walls[i].cols.join(","));
    }
    return keys;
  }

  function newFormationCount(beforeKeys, afterKeys) {
    var seen = {};
    var i;
    var added = 0;
    for (i = 0; i < beforeKeys.length; i++) {
      seen[beforeKeys[i]] = true;
    }
    for (i = 0; i < afterKeys.length; i++) {
      if (!seen[afterKeys[i]]) {
        added += 1;
      }
    }
    return added;
  }

  function columnEmpty(grid, col) {
    var r;
    for (r = 0; r < SIZE; r++) {
      if (grid[r][col] !== null) {
        return false;
      }
    }
    return true;
  }

  /* Стена того же цвета держит удар, если закрывает колонну напротив. */
  function findBlock(grid, col, color) {
    var walls = findWalls(grid);
    var i;
    var wall;
    var j;
    for (i = 0; i < walls.length; i++) {
      wall = walls[i];
      if (wall.color !== color) {
        continue;
      }
      for (j = 0; j < wall.cols.length; j++) {
        if (wall.cols[j] === col) {
          return wall;
        }
      }
    }
    return null;
  }

  function syncCharges(side) {
    var found = findAttackColumns(side.grid);
    var next = [];
    var i;
    var j;
    var prev;
    var kept;
    for (i = 0; i < found.length; i++) {
      kept = null;
      for (j = 0; j < side.charges.length; j++) {
        prev = side.charges[j];
        if (prev.col === found[i].col && prev.color === found[i].color && prev.timer > 0) {
          kept = prev;
          kept.rows = found[i].rows;
          break;
        }
      }
      if (kept) {
        next.push(kept);
      } else {
        next.push({
          col: found[i].col,
          color: found[i].color,
          rows: found[i].rows,
          timer: CHARGE_TURNS
        });
      }
    }
    side.charges = next;
  }

  function lockedCell(side, r, c) {
    var i;
    var charge;
    var k;
    for (i = 0; i < side.charges.length; i++) {
      charge = side.charges[i];
      if (charge.col !== c) {
        continue;
      }
      for (k = 0; k < charge.rows.length; k++) {
        if (charge.rows[k] === r) {
          return true;
        }
      }
    }
    return false;
  }

  function isTail(sideName, side, r, c) {
    return r === backRow(sideName) && side.grid[r][c] !== null && !lockedCell(side, r, c);
  }

  function isMiddle(sideName, r) {
    return r !== backRow(sideName);
  }

  /* Пустые клетки стягиваются к фронту, с хвоста приходят новые юниты. */
  function collapseAndFill(grid, sideName) {
    var c;
    var r;
    var stack;
    var front;
    var step;
    var write;
    for (c = 0; c < SIZE; c++) {
      stack = [];
      front = sideName === "player" ? 0 : SIZE - 1;
      step = sideName === "player" ? 1 : -1;
      for (r = front; r >= 0 && r < SIZE; r += step) {
        if (grid[r][c] !== null) {
          stack.push(grid[r][c]);
        }
      }
      write = front;
      for (r = 0; r < SIZE; r++) {
        if (stack.length) {
          grid[write][c] = stack.shift();
        } else {
          grid[write][c] = randColor();
        }
        write += step;
      }
    }
  }

  function clearChargeUnits(grid, charge) {
    var i;
    for (i = 0; i < charge.rows.length; i++) {
      if (grid[charge.rows[i]][charge.col] === charge.color) {
        grid[charge.rows[i]][charge.col] = null;
      }
    }
  }

  function tickCharges(side) {
    var i;
    for (i = 0; i < side.charges.length; i++) {
      side.charges[i].timer -= 1;
    }
  }

  function firingCharges(side) {
    return side.charges.filter(function (charge) {
      return charge.timer <= 0;
    });
  }

  /*
   * Колонна бьёт в ту же колонну напротив.
   * Урон суммируется, за каждую лишнюю колонну добавляется бонус.
   * Стена снижает урон своей колонны до удара в сумму.
   */
  function resolveVolley(attacker, defender) {
    var firing = firingCharges(attacker);
    var shots = [];
    var i;
    var charge;
    var col;
    var block;
    var damage;
    var total = 0;
    var blockedAny = false;
    var emptyAny = false;

    if (!firing.length) {
      return null;
    }

    for (i = 0; i < firing.length; i++) {
      charge = firing[i];
      col = charge.col;
      block = null;
      damage = ROW_DAMAGE;
      if (columnEmpty(defender.grid, col)) {
        emptyAny = true;
      } else {
        block = findBlock(defender.grid, col, charge.color);
        if (block) {
          damage = BLOCK_DAMAGE;
          blockedAny = true;
        }
      }
      total += damage;
      shots.push({
        col: col,
        color: charge.color,
        rows: charge.rows.slice(),
        damage: damage,
        blocked: !!block,
        blockRow: block ? block.row : null,
        empty: columnEmpty(defender.grid, col)
      });
    }

    if (firing.length > 1) {
      total += COMBO_BONUS * (firing.length - 1);
    }

    return {
      shots: shots,
      total: total,
      combo: firing.length > 1,
      count: firing.length,
      blockedAny: blockedAny,
      emptyAny: emptyAny
    };
  }

  function applyVolley(attacker, defender, volley) {
    var i;
    var shot;
    var w;
    defender.hp = Math.max(0, defender.hp - volley.total);
    for (i = 0; i < volley.shots.length; i++) {
      shot = volley.shots[i];
      clearChargeUnits(attacker.grid, { col: shot.col, color: shot.color, rows: shot.rows });
      if (shot.blocked && shot.blockRow !== null) {
        for (w = 0; w < SIZE; w++) {
          if (defender.grid[shot.blockRow][w] === shot.color) {
            defender.grid[shot.blockRow][w] = null;
          }
        }
      }
    }
  }

  function setBanner(text, kind) {
    bannerEl.textContent = text;
    bannerEl.className = "beat-banner" + (kind ? " " + kind : "");
  }

  function renderHp() {
    enemyHpText.textContent = String(state.enemy.hp);
    playerHpText.textContent = String(state.player.hp);
    enemyHpFill.style.width = (state.enemy.hp / MAX_HP) * 100 + "%";
    playerHpFill.style.width = (state.player.hp / MAX_HP) * 100 + "%";
  }

  function chargeAt(side, col) {
    var i;
    for (i = 0; i < side.charges.length; i++) {
      if (side.charges[i].col === col) {
        return side.charges[i];
      }
    }
    return null;
  }

  function wallCovers(grid, r, c) {
    var walls = rowWalls(grid, r);
    var i;
    var j;
    for (i = 0; i < walls.length; i++) {
      for (j = 0; j < walls[i].cols.length; j++) {
        if (walls[i].cols[j] === c) {
          return true;
        }
      }
    }
    return false;
  }

  function renderTimers(el, side) {
    var html = "";
    var c;
    var charge;
    for (c = 0; c < SIZE; c++) {
      charge = chargeAt(side, c);
      if (charge) {
        html += '<div class="timer on' + (charge.timer <= 0 ? " zero" : "") + '">' + charge.timer + "</div>";
      } else {
        html += '<div class="timer"></div>';
      }
    }
    el.innerHTML = html;
  }

  function renderBoard(el, side, sideName, interactive) {
    var html = "";
    var r;
    var c;
    var color;
    var charge;
    var classes;
    for (r = 0; r < SIZE; r++) {
      for (c = 0; c < SIZE; c++) {
        color = side.grid[r][c];
        charge = chargeAt(side, c);
        classes = ["cell"];
        if (color === null) {
          classes.push("empty");
        } else {
          classes.push("unit", "c" + color);
        }
        if (charge && charge.rows.indexOf(r) !== -1 && color === charge.color) {
          classes.push("charged");
        }
        if (wallCovers(side.grid, r, c)) {
          classes.push("wall");
        }
        if (interactive && isTail(sideName, side, r, c)) {
          classes.push("tail");
        }
        if (interactive && selected && selected.r === r && selected.c === c) {
          classes.push("selected");
        }
        html +=
          '<button type="button" class="' +
          classes.join(" ") +
          '" data-r="' +
          r +
          '" data-c="' +
          c +
          '" data-color="' +
          (color === null ? "" : color) +
          '" aria-label="клетка ' +
          (r + 1) +
          "-" +
          (c + 1) +
          '"></button>';
      }
    }
    el.innerHTML = html;
  }

  function canDeleteSelected() {
    if (!selected || !state || state.turn !== "player" || busy || battleOver()) {
      return false;
    }
    if (state.player.grid[selected.r][selected.c] === null) {
      return false;
    }
    if (lockedCell(state.player, selected.r, selected.c)) {
      return false;
    }
    return isMiddle("player", selected.r);
  }

  function renderActions() {
    var playerTurn = state && state.turn === "player" && !busy && !battleOver();
    endTurnBtn.disabled = !playerTurn;
    if (canDeleteSelected()) {
      deleteBtn.hidden = false;
      deleteBtn.disabled = state.stepsLeft <= 0;
    } else {
      deleteBtn.hidden = true;
      deleteBtn.disabled = true;
    }
  }

  function render() {
    renderBoard(enemyBoardEl, state.enemy, "enemy", false);
    renderBoard(playerBoardEl, state.player, "player", state.turn === "player" && !busy);
    renderTimers(enemyTimersEl, state.enemy);
    renderTimers(playerTimersEl, state.player);
    swapsEl.textContent = String(state.turn === "enemy" ? state.enemySteps : state.stepsLeft);
    renderHp();
    renderActions();
  }

  function markCells(boardEl, row, col, className) {
    var nodes = boardEl.querySelectorAll(".cell");
    var i;
    var node;
    var r;
    var c;
    for (i = 0; i < nodes.length; i++) {
      node = nodes[i];
      r = Number(node.getAttribute("data-r"));
      c = Number(node.getAttribute("data-c"));
      if ((row === null || r === row) && (col === null || c === col)) {
        node.classList.add(className);
      }
    }
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function showEnd(won) {
    overlayEl.classList.remove("hidden");
    if (won) {
      endTitleEl.textContent = "Победа";
      endTextEl.textContent = playerName + ", строй врага разбит.";
    } else {
      endTitleEl.textContent = "Поражение";
      endTextEl.textContent = playerName + ", здоровье строя закончилось.";
    }
  }

  function battleOver() {
    return state.player.hp <= 0 || state.enemy.hp <= 0;
  }

  async function playVolley(volley, attackerEl, defenderEl, who) {
    var i;
    var shot;
    render();
    if (volley.combo) {
      setBanner("Общий такт: " + volley.count + " колонны, урон " + volley.total, "combo");
    } else {
      setBanner(who + " бьёт напротив, урон " + volley.total, "");
    }
    for (i = 0; i < volley.shots.length; i++) {
      shot = volley.shots[i];
      markCells(attackerEl, null, shot.col, "firing");
      markCells(defenderEl, null, shot.col, shot.empty ? "empty-hit" : "column-hit");
      if (shot.blocked) {
        markCells(defenderEl, shot.blockRow, null, "blocking");
      }
    }
    await wait(700);
    if (volley.blockedAny) {
      setBanner("Блок: стена держит удар, урон " + volley.total, "block");
      await wait(650);
    } else if (volley.emptyAny) {
      setBanner("Пустая колонка: урон " + volley.total + " по здоровью", "hurt");
      await wait(650);
    }
  }

  async function resolveSideVolley(sideName) {
    var attacker = sideName === "player" ? state.player : state.enemy;
    var defender = sideName === "player" ? state.enemy : state.player;
    var attackerEl = sideName === "player" ? playerBoardEl : enemyBoardEl;
    var defenderEl = sideName === "player" ? enemyBoardEl : playerBoardEl;
    var volley;
    tickCharges(attacker);
    render();
    await wait(280);
    volley = resolveVolley(attacker, defender);
    if (!volley) {
      return;
    }
    await playVolley(volley, attackerEl, defenderEl, sideName === "player" ? "Ваш строй" : "Враг");
    applyVolley(attacker, defender, volley);
    collapseAndFill(attacker.grid, sideName);
    collapseAndFill(defender.grid, sideName === "player" ? "enemy" : "player");
    syncCharges(state.player);
    syncCharges(state.enemy);
    render();
    await wait(240);
  }

  function finishBattle() {
    busy = true;
    selected = null;
    render();
    if (state.enemy.hp <= 0) {
      setBanner("Враг повержен", "combo");
      showEnd(true);
    } else {
      setBanner("Строй пал", "hurt");
      showEnd(false);
    }
  }

  function afterPlayerAction() {
    syncCharges(state.player);
    render();
    if (state.player.charges.length) {
      setBanner("Колонна заряжена: число — ходы до удара", "");
    }
    if (state.stepsLeft <= 0) {
      hintEl.textContent = "Шаги кончились. Подтвердите конец хода.";
      setBanner("Подтвердите конец хода", "");
    } else {
      hintEl.textContent = HINT_PLAYER;
    }
  }

  function swapTails(side, sideName, colA, colB) {
    var row = backRow(sideName);
    var tmp = side.grid[row][colA];
    side.grid[row][colA] = side.grid[row][colB];
    side.grid[row][colB] = tmp;
  }

  function deleteUnit(side, sideName, r, c) {
    var before = formationKeys(side.grid);
    var formed;
    side.grid[r][c] = null;
    collapseAndFill(side.grid, sideName);
    formed = newFormationCount(before, formationKeys(side.grid));
    return formed;
  }

  function playerCanAct() {
    return state && state.turn === "player" && !busy && !battleOver() && state.stepsLeft > 0;
  }

  function tryMoveTail(col) {
    if (!selected || selected.c === col) {
      return false;
    }
    if (!isTail("player", state.player, backRow("player"), col)) {
      hintEl.textContent = "Переставлять можно только хвост колонны.";
      return false;
    }
    swapTails(state.player, "player", selected.c, col);
    selected = null;
    state.stepsLeft -= 1;
    afterPlayerAction();
    return true;
  }

  function tryDeleteAt(r, c) {
    var formed;
    if (!playerCanAct()) {
      return false;
    }
    if (!isMiddle("player", r)) {
      hintEl.textContent = "Удалять можно среднюю фигуру, не хвост колонны.";
      selected = null;
      render();
      return false;
    }
    if (lockedCell(state.player, r, c) || state.player.grid[r][c] === null) {
      hintEl.textContent = "Заряженный строй удалить нельзя.";
      return false;
    }
    formed = deleteUnit(state.player, "player", r, c);
    selected = null;
    if (formed > 0) {
      afterPlayerAction();
      setBanner("Строй собран: шаг сохранён", "combo");
      hintEl.textContent = "Удаление собрало строй, шаг не потрачен. " + HINT_PLAYER;
    } else {
      state.stepsLeft -= 1;
      afterPlayerAction();
    }
    return true;
  }

  /* Враг за три шага двигает хвосты и удаляет середину, если так собирается строй. */
  function enemyBestAction() {
    var best = null;
    var bestScore = 0;
    var c1;
    var c2;
    var r;
    var grid = state.enemy.grid;
    var before = formationKeys(grid).length;
    var score;
    var copy;
    for (c1 = 0; c1 < SIZE; c1++) {
      if (!isTail("enemy", state.enemy, backRow("enemy"), c1)) {
        continue;
      }
      for (c2 = c1 + 1; c2 < SIZE; c2++) {
        if (!isTail("enemy", state.enemy, backRow("enemy"), c2)) {
          continue;
        }
        swapTails(state.enemy, "enemy", c1, c2);
        score = formationKeys(grid).length - before;
        swapTails(state.enemy, "enemy", c1, c2);
        if (score > bestScore) {
          bestScore = score;
          best = { type: "move", a: c1, b: c2, score: score };
        }
      }
    }
    for (r = 0; r < SIZE; r++) {
      if (!isMiddle("enemy", r)) {
        continue;
      }
      for (c1 = 0; c1 < SIZE; c1++) {
        if (grid[r][c1] === null || lockedCell(state.enemy, r, c1)) {
          continue;
        }
        copy = cloneGrid(grid);
        copy[r][c1] = null;
        collapseAndFill(copy, "enemy");
        score = formationKeys(copy).length - before;
        if (score > bestScore) {
          bestScore = score;
          best = { type: "delete", r: r, c: c1, score: score };
        }
      }
    }
    return best;
  }

  async function enemyAct() {
    var i;
    var action;
    var formed;
    var fallbackA;
    var fallbackB;
    setBanner("Ход врага", "");
    hintEl.textContent = "Враг перестраивает колонны.";
    state.enemySteps = STEPS_PER_TURN;
    render();
    for (i = 0; i < STEPS_PER_TURN; i++) {
      action = enemyBestAction();
      if (!action) {
        fallbackA = 0;
        fallbackB = 1;
        if (
          isTail("enemy", state.enemy, 0, fallbackA) &&
          isTail("enemy", state.enemy, 0, fallbackB)
        ) {
          action = { type: "move", a: fallbackA, b: fallbackB, score: 0 };
        } else {
          break;
        }
      }
      if (action.type === "move") {
        swapTails(state.enemy, "enemy", action.a, action.b);
        state.enemySteps -= 1;
      } else {
        formed = deleteUnit(state.enemy, "enemy", action.r, action.c);
        if (formed <= 0) {
          state.enemySteps -= 1;
        }
      }
      syncCharges(state.enemy);
      render();
      await wait(320);
    }
    syncCharges(state.enemy);
    render();
  }

  async function beginSideTurn(sideName) {
    busy = true;
    selected = null;
    state.turn = sideName;
    hintEl.textContent = "Счётчики колонн уменьшаются.";
    await resolveSideVolley(sideName);
    if (battleOver()) {
      finishBattle();
      return;
    }
    if (sideName === "enemy") {
      await enemyAct();
      if (battleOver()) {
        finishBattle();
        return;
      }
      await beginSideTurn("player");
      return;
    }
    state.stepsLeft = STEPS_PER_TURN;
    busy = false;
    hintEl.textContent = HINT_PLAYER;
    setBanner("Соберите колонну из трёх", "");
    render();
  }

  async function confirmEndTurn() {
    if (!state || state.turn !== "player" || busy || battleOver()) {
      return;
    }
    selected = null;
    await beginSideTurn("enemy");
  }

  function onPlayerTap(event) {
    var btn = event.target.closest(".cell");
    var pos;
    if (pressDelete) {
      pressDelete = false;
      return;
    }
    if (!btn || busy || battleOver() || state.turn !== "player") {
      return;
    }
    pos = {
      r: Number(btn.getAttribute("data-r")),
      c: Number(btn.getAttribute("data-c"))
    };
    if (state.stepsLeft <= 0) {
      hintEl.textContent = "Шаги кончились. Подтвердите конец хода.";
      return;
    }
    if (selected && selected.mode === "move" && isTail("player", state.player, pos.r, pos.c)) {
      if (selected.c === pos.c) {
        selected = null;
        render();
        return;
      }
      tryMoveTail(pos.c);
      return;
    }
    if (isTail("player", state.player, pos.r, pos.c)) {
      selected = { r: pos.r, c: pos.c, mode: "move" };
      hintEl.textContent = "Хвост выбран. Нажмите хвост другой колонны.";
      render();
      return;
    }
    if (isMiddle("player", pos.r)) {
      selected = { r: pos.r, c: pos.c, mode: "delete" };
      hintEl.textContent = "Средняя фигура выбрана. Удалите кнопкой, удержанием или правой кнопкой.";
      render();
      return;
    }
    hintEl.textContent = "Переставлять можно только хвост колонны.";
    selected = null;
    render();
  }

  function cellFromEvent(event) {
    var btn = event.target.closest(".cell");
    if (!btn) {
      return null;
    }
    return {
      r: Number(btn.getAttribute("data-r")),
      c: Number(btn.getAttribute("data-c"))
    };
  }

  function onPlayerContext(event) {
    var pos = cellFromEvent(event);
    event.preventDefault();
    if (!pos) {
      return;
    }
    tryDeleteAt(pos.r, pos.c);
  }

  function clearPress() {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  }

  function onPointerDown(event) {
    var pos;
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    pos = cellFromEvent(event);
    if (!pos || !playerCanAct()) {
      return;
    }
    clearPress();
    pressTimer = setTimeout(function () {
      pressTimer = null;
      pressDelete = true;
      tryDeleteAt(pos.r, pos.c);
    }, LONG_PRESS_MS);
  }

  function onPointerUp() {
    clearPress();
  }

  function startBattle() {
    state = {
      player: { grid: makeGrid(), charges: [], hp: MAX_HP },
      enemy: { grid: makeGrid(), charges: [], hp: MAX_HP },
      stepsLeft: STEPS_PER_TURN,
      enemySteps: STEPS_PER_TURN,
      turn: "player"
    };
    selected = null;
    busy = false;
    overlayEl.classList.add("hidden");
    setBanner("Соберите колонну из трёх", "");
    hintEl.textContent = HINT_PLAYER;
    render();
  }

  playerBoardEl.addEventListener("click", onPlayerTap);
  playerBoardEl.addEventListener("contextmenu", onPlayerContext);
  playerBoardEl.addEventListener("pointerdown", onPointerDown);
  playerBoardEl.addEventListener("pointerup", onPointerUp);
  playerBoardEl.addEventListener("pointercancel", onPointerUp);
  deleteBtn.addEventListener("click", function () {
    if (selected) {
      tryDeleteAt(selected.r, selected.c);
    }
  });
  endTurnBtn.addEventListener("click", function () {
    confirmEndTurn();
  });
  restartBtn.addEventListener("click", startBattle);
  startBattle();
})();
