/* Один бой: две сетки 4×4, обмены, заряд рядов и общий такт. */

(function () {
  "use strict";

  var SIZE = 4;
  var COLORS = 3;
  var SWAPS_PER_TURN = 3;
  var CHARGE_TURNS = 2;
  var MAX_HP = 28;
  var ROW_DAMAGE = 5;
  var COMBO_BONUS = 4;
  var BLOCK_DAMAGE = 2;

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

  var state = null;
  var selected = null;
  var busy = false;

  function randColor() {
    return Math.floor(Math.random() * COLORS);
  }

  /* Сетка без готового ряда из трёх, чтобы бой начинался с чистого поля. */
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
    while (findChargedRows(grid).length && guard < 80) {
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

  /* Ряд заряжен, если в нём не меньше трёх юнитов одного цвета. */
  function rowChargeColor(grid, row) {
    var counts = [0, 0, 0];
    var c;
    var color;
    for (c = 0; c < SIZE; c++) {
      color = grid[row][c];
      if (color === null || color === undefined) {
        continue;
      }
      counts[color] += 1;
    }
    for (color = 0; color < COLORS; color++) {
      if (counts[color] >= 3) {
        return color;
      }
    }
    return null;
  }

  function findChargedRows(grid) {
    var rows = [];
    var r;
    var color;
    for (r = 0; r < SIZE; r++) {
      color = rowChargeColor(grid, r);
      if (color !== null) {
        rows.push({ row: r, color: color });
      }
    }
    return rows;
  }

  /* Колонка удара — первая колонка, где в заряженном ряду стоит цвет ряда. */
  function strikeColumn(grid, row, color) {
    var c;
    for (c = 0; c < SIZE; c++) {
      if (grid[row][c] === color) {
        return c;
      }
    }
    return 0;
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

  /* Заряжающийся ряд того же цвета держит удар, если пересекает колонку. */
  function findBlock(grid, charges, col, color) {
    var i;
    var charge;
    for (i = 0; i < charges.length; i++) {
      charge = charges[i];
      if (charge.timer > 0 && charge.color === color && grid[charge.row][col] === color) {
        return charge;
      }
    }
    return null;
  }

  function syncCharges(side) {
    var found = findChargedRows(side.grid);
    var next = [];
    var i;
    var j;
    var prev;
    var kept;
    for (i = 0; i < found.length; i++) {
      kept = null;
      for (j = 0; j < side.charges.length; j++) {
        prev = side.charges[j];
        if (prev.row === found[i].row && prev.color === found[i].color && prev.timer > 0) {
          kept = prev;
          break;
        }
      }
      if (kept) {
        next.push(kept);
      } else {
        next.push({ row: found[i].row, color: found[i].color, timer: CHARGE_TURNS });
      }
    }
    side.charges = next;
  }

  function neighbors(a, b) {
    var dr = Math.abs(a.r - b.r);
    var dc = Math.abs(a.c - b.c);
    return dr + dc === 1;
  }

  function swapCells(grid, a, b) {
    var tmp = grid[a.r][a.c];
    grid[a.r][a.c] = grid[b.r][b.c];
    grid[b.r][b.c] = tmp;
  }

  /* Пустые клетки падают вниз своей сетки, сверху приходят новые юниты. */
  function collapseAndFill(grid) {
    var c;
    var r;
    var stack;
    for (c = 0; c < SIZE; c++) {
      stack = [];
      for (r = SIZE - 1; r >= 0; r--) {
        if (grid[r][c] !== null) {
          stack.push(grid[r][c]);
        }
      }
      for (r = SIZE - 1; r >= 0; r--) {
        if (stack.length) {
          grid[r][c] = stack.shift();
        } else {
          grid[r][c] = randColor();
        }
      }
    }
  }

  function clearChargeUnits(grid, charge) {
    var c;
    for (c = 0; c < SIZE; c++) {
      if (grid[charge.row][c] === charge.color) {
        grid[charge.row][c] = null;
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
   * Ряды с нулём бьют одним тактом.
   * Урон суммируется, за каждый лишний ряд добавляется бонус.
   * Блок снижает урон своего ряда до удара в сумму.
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
      col = strikeColumn(attacker.grid, charge.row, charge.color);
      block = null;
      damage = ROW_DAMAGE;
      if (columnEmpty(defender.grid, col)) {
        emptyAny = true;
      } else {
        block = findBlock(defender.grid, defender.charges, col, charge.color);
        if (block) {
          damage = BLOCK_DAMAGE;
          blockedAny = true;
        }
      }
      total += damage;
      shots.push({
        row: charge.row,
        color: charge.color,
        col: col,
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
    defender.hp = Math.max(0, defender.hp - volley.total);
    for (i = 0; i < volley.shots.length; i++) {
      shot = volley.shots[i];
      clearChargeUnits(attacker.grid, { row: shot.row, color: shot.color });
      if (shot.blocked && shot.blockRow !== null) {
        clearChargeUnits(defender.grid, { row: shot.blockRow, color: shot.color });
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

  function chargeAt(side, row) {
    var i;
    for (i = 0; i < side.charges.length; i++) {
      if (side.charges[i].row === row) {
        return side.charges[i];
      }
    }
    return null;
  }

  function renderTimers(el, side) {
    var html = "";
    var r;
    var charge;
    for (r = 0; r < SIZE; r++) {
      charge = chargeAt(side, r);
      if (charge) {
        html += '<div class="timer on' + (charge.timer <= 0 ? " zero" : "") + '">' + charge.timer + "</div>";
      } else {
        html += '<div class="timer"></div>';
      }
    }
    el.innerHTML = html;
  }

  function renderBoard(el, side, interactive) {
    var html = "";
    var r;
    var c;
    var color;
    var charge;
    var classes;
    for (r = 0; r < SIZE; r++) {
      for (c = 0; c < SIZE; c++) {
        color = side.grid[r][c];
        charge = chargeAt(side, r);
        classes = ["cell"];
        if (color === null) {
          classes.push("empty");
        } else {
          classes.push("unit", "c" + color);
        }
        if (charge && color === charge.color) {
          classes.push("charged");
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
          '" aria-label="клетка ' +
          (r + 1) +
          "-" +
          (c + 1) +
          '"></button>';
      }
    }
    el.innerHTML = html;
  }

  function render() {
    renderBoard(enemyBoardEl, state.enemy, false);
    renderBoard(playerBoardEl, state.player, true);
    renderTimers(enemyTimersEl, state.enemy);
    renderTimers(playerTimersEl, state.player);
    swapsEl.textContent = String(state.swapsLeft);
    renderHp();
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
      setBanner("Общий такт: " + volley.count + " ряда, урон " + volley.total, "combo");
    } else {
      setBanner(who + " бьёт рядом, урон " + volley.total, "");
    }
    for (i = 0; i < volley.shots.length; i++) {
      shot = volley.shots[i];
      markCells(attackerEl, shot.row, null, "firing");
      markCells(defenderEl, null, shot.col, shot.empty ? "empty-hit" : "column-hit");
      if (shot.blocked) {
        markCells(defenderEl, shot.blockRow, null, "blocking");
      }
    }
    await wait(700);
    if (volley.blockedAny) {
      setBanner("Блок: ряд держит удар, урон " + volley.total, "block");
      await wait(650);
    } else if (volley.emptyAny) {
      setBanner("Пустая колонка: урон " + volley.total + " по здоровью", "hurt");
      await wait(650);
    }
  }

  /* Враг за три обмена собирает ряды и старается закрыть колонку своим цветом. */
  function enemyChooseSwap(grid) {
    var best = null;
    var bestScore = -1;
    var r1;
    var c1;
    var r2;
    var c2;
    var a;
    var b;
    var score;
    var dirs = [
      [0, 1],
      [1, 0]
    ];
    var d;
    for (r1 = 0; r1 < SIZE; r1++) {
      for (c1 = 0; c1 < SIZE; c1++) {
        for (d = 0; d < dirs.length; d++) {
          r2 = r1 + dirs[d][0];
          c2 = c1 + dirs[d][1];
          if (r2 >= SIZE || c2 >= SIZE) {
            continue;
          }
          a = { r: r1, c: c1 };
          b = { r: r2, c: c2 };
          swapCells(grid, a, b);
          score = findChargedRows(grid).length * 10;
          score += rowChargeColor(grid, 0) !== null ? 1 : 0;
          swapCells(grid, a, b);
          if (score > bestScore) {
            bestScore = score;
            best = { a: a, b: b, score: score };
          }
        }
      }
    }
    if (best && best.score > 0) {
      return best;
    }
    return {
      a: { r: 1, c: 1 },
      b: { r: 1, c: 2 },
      score: 0
    };
  }

  async function enemyAct() {
    var i;
    var choice;
    var before;
    setBanner("Ход врага", "");
    hintEl.textContent = "Враг перестраивает ряды.";
    for (i = 0; i < SWAPS_PER_TURN; i++) {
      before = findChargedRows(state.enemy.grid).length;
      choice = enemyChooseSwap(state.enemy.grid);
      if (choice.score <= before * 10 && i > 0 && before > 0) {
        break;
      }
      swapCells(state.enemy.grid, choice.a, choice.b);
      syncCharges(state.enemy);
      render();
      markCells(enemyBoardEl, choice.a.r, choice.a.c, "selected");
      markCells(enemyBoardEl, choice.b.r, choice.b.c, "selected");
      await wait(320);
    }
    syncCharges(state.enemy);
    render();
  }

  async function endPlayerTurn() {
    var playerVolley;
    var enemyVolley;
    busy = true;
    selected = null;
    hintEl.textContent = "Счётчики рядов уменьшаются.";
    tickCharges(state.player);
    tickCharges(state.enemy);
    render();
    await wait(420);

    /* Оба такта считаются по одной доске, до снятия юнитов. */
    playerVolley = resolveVolley(state.player, state.enemy);
    enemyVolley = resolveVolley(state.enemy, state.player);

    if (playerVolley) {
      await playVolley(playerVolley, playerBoardEl, enemyBoardEl, "Ваш ряд");
    }
    if (enemyVolley) {
      await playVolley(enemyVolley, enemyBoardEl, playerBoardEl, "Враг");
    }
    if (playerVolley) {
      applyVolley(state.player, state.enemy, playerVolley);
    }
    if (enemyVolley) {
      applyVolley(state.enemy, state.player, enemyVolley);
    }
    if (playerVolley || enemyVolley) {
      collapseAndFill(state.player.grid);
      collapseAndFill(state.enemy.grid);
      syncCharges(state.player);
      syncCharges(state.enemy);
      render();
      await wait(280);
    }
    if (battleOver()) {
      finishBattle();
      return;
    }

    if (!playerVolley && !enemyVolley) {
      setBanner("Ряды ещё держат заряд", "");
    }

    await enemyAct();
    state.swapsLeft = SWAPS_PER_TURN;
    busy = false;
    hintEl.textContent = "Тап по двум соседним своим юнитам меняет их местами. Три обмена — ход.";
    setBanner("Соберите ряд из трёх", "");
    render();
  }

  function finishBattle() {
    busy = true;
    render();
    if (state.enemy.hp <= 0) {
      setBanner("Враг повержен", "combo");
      showEnd(true);
    } else {
      setBanner("Строй пал", "hurt");
      showEnd(false);
    }
  }

  function onPlayerTap(event) {
    var btn = event.target.closest(".cell");
    var pos;
    if (!btn || busy || battleOver()) {
      return;
    }
    pos = {
      r: Number(btn.getAttribute("data-r")),
      c: Number(btn.getAttribute("data-c"))
    };
    if (!selected) {
      selected = pos;
      render();
      return;
    }
    if (selected.r === pos.r && selected.c === pos.c) {
      selected = null;
      render();
      return;
    }
    if (!neighbors(selected, pos)) {
      selected = pos;
      render();
      return;
    }
    swapCells(state.player.grid, selected, pos);
    selected = null;
    state.swapsLeft -= 1;
    syncCharges(state.player);
    render();
    if (chargeAt(state.player, 0) || state.player.charges.length) {
      setBanner("Ряд заряжен: число — ходы до удара", "");
    }
    if (state.swapsLeft <= 0) {
      endPlayerTurn();
    }
  }

  function startBattle() {
    state = {
      player: { grid: makeGrid(), charges: [], hp: MAX_HP },
      enemy: { grid: makeGrid(), charges: [], hp: MAX_HP },
      swapsLeft: SWAPS_PER_TURN
    };
    selected = null;
    busy = false;
    overlayEl.classList.add("hidden");
    setBanner("Соберите ряд из трёх", "");
    hintEl.textContent = "Тап по двум соседним своим юнитам меняет их местами. Три обмена — ход.";
    render();
  }

  playerBoardEl.addEventListener("click", onPlayerTap);
  restartBtn.addEventListener("click", startBattle);
  startBattle();
})();
