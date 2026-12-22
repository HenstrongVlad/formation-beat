/* Бой на поле 8×10: колонны, стены, слияние строев и крупные модели. */

(function () {
  "use strict";

  var COLS = 8;
  var ROWS = 10;
  var COLORS = 3;
  var STEPS_PER_TURN = 3;
  var MAX_HP = 48;
  var LONG_PRESS_MS = 480;
  var FUSION = 1.5;

  /* Цвет — отдельный персонаж: урон и HP обычной модели. */
  var CORE = [
    { name: "Страж", dmg: 4, hp: 6, charge: 2 },
    { name: "Лучник", dmg: 5, hp: 4, charge: 2 },
    { name: "Маг", dmg: 7, hp: 3, charge: 2 }
  ];
  var ELITE_BONUS = { dmg: 4, hp: 6, charge: 2 };
  var CHAMP_BONUS = { dmg: 8, hp: 12, charge: 3 };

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
  var summonBtn = document.getElementById("summon-btn");
  var summonLeftEl = document.getElementById("summon-left");
  var endTurnBtn = document.getElementById("end-turn-btn");

  var state = null;
  var selected = null;
  var busy = false;
  var pressTimer = null;
  var pressDelete = false;
  var nextId = 1;
  var HINT_PLAYER =
    "Хвост колонны — на другую колонну или пустую клетку. Среднюю фигуру: удержите или «Удалить». Призыв ставит модель со счётчика.";

  function statsOf(kind, color) {
    var base = CORE[color];
    if (kind === "elite") {
      return { dmg: base.dmg + ELITE_BONUS.dmg, hp: base.hp + ELITE_BONUS.hp, charge: ELITE_BONUS.charge };
    }
    if (kind === "champ") {
      return { dmg: base.dmg + CHAMP_BONUS.dmg, hp: base.hp + CHAMP_BONUS.hp, charge: CHAMP_BONUS.charge };
    }
    return { dmg: base.dmg, hp: base.hp, charge: base.charge };
  }

  function makeUnit(kind, color) {
    var spec = statsOf(kind, color);
    return {
      id: nextId++,
      kind: kind,
      color: color,
      hp: spec.hp,
      maxHp: spec.hp,
      dmg: spec.dmg,
      r: 0,
      c: 0
    };
  }

  function unitSize(unit) {
    if (unit.kind === "champ") {
      return { h: 2, w: 2 };
    }
    if (unit.kind === "elite") {
      return { h: 2, w: 1 };
    }
    if (unit.kind === "fused") {
      return { h: 1, w: 3 };
    }
    return { h: 1, w: 1 };
  }

  function randColor() {
    return Math.floor(Math.random() * COLORS);
  }

  function emptyGrid() {
    var grid = [];
    var r;
    var c;
    for (r = 0; r < ROWS; r++) {
      grid[r] = [];
      for (c = 0; c < COLS; c++) {
        grid[r][c] = null;
      }
    }
    return grid;
  }

  function cellsOf(unit) {
    var size = unitSize(unit);
    var cells = [];
    var dr;
    var dc;
    for (dr = 0; dr < size.h; dr++) {
      for (dc = 0; dc < size.w; dc++) {
        cells.push({ r: unit.r + dr, c: unit.c + dc });
      }
    }
    return cells;
  }

  function inBounds(r, c) {
    return r >= 0 && c >= 0 && r < ROWS && c < COLS;
  }

  function canPlace(side, unit, r, c, ignoreId) {
    var size = unitSize(unit);
    var dr;
    var dc;
    var cell;
    for (dr = 0; dr < size.h; dr++) {
      for (dc = 0; dc < size.w; dc++) {
        if (!inBounds(r + dr, c + dc)) {
          return false;
        }
        if (wallAt(side, r + dr, c + dc)) {
          return false;
        }
        cell = side.grid[r + dr][c + dc];
        if (cell && cell.id !== ignoreId) {
          return false;
        }
      }
    }
    return true;
  }

  function writeUnit(side, unit) {
    var cells = cellsOf(unit);
    var i;
    for (i = 0; i < cells.length; i++) {
      side.grid[cells[i].r][cells[i].c] = unit;
    }
  }

  function clearUnit(side, unit) {
    var cells = cellsOf(unit);
    var i;
    for (i = 0; i < cells.length; i++) {
      if (side.grid[cells[i].r][cells[i].c] === unit) {
        side.grid[cells[i].r][cells[i].c] = null;
      }
    }
  }

  function rebuildGrid(side) {
    var i;
    side.grid = emptyGrid();
    for (i = 0; i < side.units.length; i++) {
      writeUnit(side, side.units[i]);
    }
  }

  function wallAt(side, r, c) {
    var i;
    var wall;
    for (i = 0; i < side.walls.length; i++) {
      wall = side.walls[i];
      if (wall.row === r && wall.col === c && wall.hp > 0) {
        return wall;
      }
    }
    return null;
  }

  function frontRow(sideName) {
    return sideName === "player" ? 0 : ROWS - 1;
  }

  function backRow(sideName) {
    return sideName === "player" ? ROWS - 1 : 0;
  }

  function towardFront(sideName) {
    return sideName === "player" ? -1 : 1;
  }

  function behindStep(sideName) {
    return sideName === "player" ? 1 : -1;
  }

  /* Фигуры стягиваются к фронту, стены держат свои клетки. */
  function settle(side, sideName) {
    var moved = true;
    var guard = 0;
    var i;
    var unit;
    var step = towardFront(sideName);
    while (moved && guard < 80) {
      moved = false;
      guard += 1;
      side.units.sort(function (a, b) {
        return sideName === "player" ? a.r - b.r : b.r - a.r;
      });
      for (i = 0; i < side.units.length; i++) {
        unit = side.units[i];
        clearUnit(side, unit);
        if (canPlace(side, unit, unit.r + step, unit.c, unit.id)) {
          unit.r += step;
          moved = true;
        }
        writeUnit(side, unit);
      }
    }
  }

  function horizontalRuns(side) {
    var runs = [];
    var r;
    var c;
    var unit;
    var color;
    var start;
    var cols;
    for (r = 0; r < ROWS; r++) {
      c = 0;
      while (c < COLS) {
        unit = side.grid[r][c];
        if (!unit || unit.kind !== "core" || wallAt(side, r, c)) {
          c += 1;
          continue;
        }
        color = unit.color;
        start = c;
        cols = [];
        while (c < COLS && side.grid[r][c] && side.grid[r][c].kind === "core" && side.grid[r][c].color === color) {
          cols.push(c);
          c += 1;
        }
        if (cols.length >= 3) {
          runs.push({ row: r, color: color, cols: cols });
        }
        start = start;
      }
    }
    return runs;
  }

  function wallCell(side, row, col) {
    var i;
    for (i = 0; i < side.walls.length; i++) {
      if (side.walls[i].row === row && side.walls[i].col === col) {
        return side.walls[i];
      }
    }
    return null;
  }

  /* Если две стены попали в одну клетку, HP этой клетки складывается. */
  function mergeWallCells(side) {
    var i;
    var wall;
    var prev;
    var next = [];
    for (i = 0; i < side.walls.length; i++) {
      wall = side.walls[i];
      prev = wallCell({ walls: next }, wall.row, wall.col);
      if (prev) {
        prev.hp += wall.hp;
        prev.maxHp += wall.maxHp;
      } else {
        next.push(wall);
      }
    }
    side.walls = next;
  }

  /* Горизонтальный ряд уходит во фронт. Каждая модель становится отдельной клеткой стены со своим HP. */
  function raiseWalls(side, sideName) {
    var formed = 0;
    var guard = 0;
    var runs;
    var i;
    var run;
    var ids;
    var c;
    var unit;
    var row = frontRow(sideName);
    while (guard < 12) {
      guard += 1;
      runs = horizontalRuns(side);
      if (!runs.length) {
        break;
      }
      for (i = 0; i < runs.length; i++) {
        run = runs[i];
        ids = {};
        for (c = 0; c < run.cols.length; c++) {
          unit = side.grid[run.row][run.cols[c]];
          if (unit && !ids[unit.id]) {
            ids[unit.id] = true;
            side.walls.push({
              row: row,
              col: run.cols[c],
              color: run.color,
              hp: unit.hp,
              maxHp: unit.hp
            });
          }
        }
        side.units = side.units.filter(function (item) {
          return !ids[item.id];
        });
        formed += 1;
      }
      mergeWallCells(side);
      rebuildGrid(side);
      settle(side, sideName);
    }
    mergeWallCells(side);
    return formed;
  }

  function coreAt(side, r, c, color) {
    var unit = inBounds(r, c) ? side.grid[r][c] : null;
    return unit && unit.kind === "core" && unit.color === color ? unit : null;
  }

  function findCharges(side, sideName) {
    var found = [];
    var i;
    var unit;
    var step = behindStep(sideName);
    var back1;
    var back2;
    var ok;
    var dr;
    var dc;
    var cols;
    var c;
    var r;
    var len;
    var rows;
    var seen = {};
    var ids;

    for (i = 0; i < side.units.length; i++) {
      unit = side.units[i];
      if (unit.kind === "champ") {
        ok = true;
        for (dr = 0; dr < 2; dr++) {
          for (dc = 0; dc < 2; dc++) {
            if (!coreAt(side, unit.r + (unit.r <= ROWS / 2 ? 2 : -2) + dr, unit.c + dc, unit.color)) {
              /* behind depends on side, computed below */
            }
          }
        }
        back1 = sideName === "player" ? unit.r + 2 : unit.r - 2;
        ok = true;
        ids = [unit.id];
        for (dr = 0; dr < 2; dr++) {
          for (dc = 0; dc < 2; dc++) {
            if (!coreAt(side, back1 + dr, unit.c + dc, unit.color)) {
              ok = false;
            } else {
              ids.push(side.grid[back1 + dr][unit.c + dc].id);
            }
          }
        }
        if (ok) {
          cols = [unit.c, unit.c + 1];
          found.push({
            key: "champ:" + unit.id,
            kind: "champ",
            color: unit.color,
            cols: cols,
            unitIds: ids,
            rows: champRows(side, unit, sideName),
            charge: statsOf("champ", unit.color).charge
          });
        }
      }
      if (unit.kind === "elite") {
        if (sideName === "player") {
          back1 = unit.r + 2;
          back2 = unit.r + 3;
        } else {
          back1 = unit.r - 1;
          back2 = unit.r - 2;
        }
        if (coreAt(side, back1, unit.c, unit.color) && coreAt(side, back2, unit.c, unit.color)) {
          found.push({
            key: "elite:" + unit.id,
            kind: "elite",
            color: unit.color,
            cols: [unit.c],
            unitIds: [unit.id, side.grid[back1][unit.c].id, side.grid[back2][unit.c].id],
            rows: [unit.r, unit.r + 1, back1, back2],
            charge: statsOf("elite", unit.color).charge
          });
        }
      }
    }

    for (i = 0; i < side.units.length; i++) {
      unit = side.units[i];
      if (unit.kind === "fused") {
        found.push({
          key: "fused:" + unit.id,
          kind: "fused",
          color: unit.color,
          cols: [unit.originCol],
          unitIds: [unit.id],
          rows: [unit.r],
          charge: statsOf("core", unit.color).charge,
          fused: true,
          dmg: unit.dmg,
          hp: unit.hp
        });
      }
    }

    for (c = 0; c < COLS; c++) {
      r = 0;
      while (r < ROWS) {
        unit = side.grid[r][c];
        if (!unit || unit.kind !== "core") {
          r += 1;
          continue;
        }
        len = 1;
        while (
          r + len < ROWS &&
          side.grid[r + len][c] &&
          side.grid[r + len][c].kind === "core" &&
          side.grid[r + len][c].color === unit.color
        ) {
          len += 1;
        }
        while (len >= 3) {
          rows = [r, r + 1, r + 2];
          found.push({
            key: "core:" + c + ":" + r + ":" + unit.color,
            kind: "core",
            color: unit.color,
            cols: [c],
            unitIds: rows.map(function (row) {
              return side.grid[row][c].id;
            }),
            rows: rows,
            charge: statsOf("core", unit.color).charge
          });
          r += 3;
          len -= 3;
        }
        r += len;
        continue;
      }
    }
    return found;
  }

  function champRows(side, unit, sideName) {
    var rows = [unit.r, unit.r + 1];
    var back = sideName === "player" ? unit.r + 2 : unit.r - 2;
    rows.push(back, back + 1);
    return rows;
  }

  function formationPower(side, charge) {
    var hp = 0;
    var dmg = 0;
    var i;
    var unit;
    if (charge.kind === "fused") {
      for (i = 0; i < side.units.length; i++) {
        unit = side.units[i];
        if (charge.unitIds.indexOf(unit.id) !== -1) {
          return { hp: unit.hp, dmg: unit.dmg };
        }
      }
    }
    for (i = 0; i < side.units.length; i++) {
      unit = side.units[i];
      if (charge.unitIds.indexOf(unit.id) !== -1) {
        hp += unit.maxHp;
        dmg += unit.dmg;
      }
    }
    if (charge.fused) {
      hp = Math.round(hp * FUSION);
      dmg = Math.round(dmg * FUSION);
    }
    return { hp: hp, dmg: dmg };
  }

  function rangesTouch(a, b) {
    var aMin = Math.min.apply(null, a);
    var aMax = Math.max.apply(null, a);
    var bMin = Math.min.apply(null, b);
    var bMax = Math.max.apply(null, b);
    return aMax + 1 === bMin || bMax + 1 === aMin;
  }

  function fuseCharges(list) {
    var changed = true;
    var i;
    var j;
    var a;
    var b;
    var merged;
    while (changed) {
      changed = false;
      for (i = 0; i < list.length; i++) {
        for (j = i + 1; j < list.length; j++) {
          a = list[i];
          b = list[j];
          if (a.kind !== b.kind || a.color !== b.color) {
            continue;
          }
          if (a.cols.join(",") !== b.cols.join(",")) {
            continue;
          }
          if (!rangesTouch(a.rows, b.rows)) {
            continue;
          }
          merged = {
            key: a.key + "+" + b.key,
            kind: a.kind,
            color: a.color,
            cols: a.cols.slice(),
            unitIds: a.unitIds.concat(b.unitIds),
            rows: a.rows.concat(b.rows),
            charge: Math.min(a.charge, b.charge),
            fused: true,
            timer: a.timer,
            dmg: a.dmg,
            hp: a.hp
          };
          list.splice(j, 1);
          list.splice(i, 1, merged);
          changed = true;
          break;
        }
        if (changed) {
          break;
        }
      }
    }
    return list;
  }

  function syncCharges(side, sideName) {
    var found = fuseCharges(findCharges(side, sideName));
    var next = [];
    var i;
    var j;
    var prev;
    var kept;
    var power;
    var unit;
    for (i = 0; i < found.length; i++) {
      kept = null;
      for (j = 0; j < side.charges.length; j++) {
        prev = side.charges[j];
        if (prev.kind === found[i].kind && prev.color === found[i].color && prev.cols.join(",") === found[i].cols.join(",") && prev.timer > 0) {
          kept = prev;
          break;
        }
      }
      power = formationPower(side, found[i]);
      if (kept) {
        kept.rows = found[i].rows;
        kept.unitIds = found[i].unitIds;
        kept.fused = !!found[i].fused;
        kept.dmg = power.dmg;
        kept.hp = power.hp;
        next.push(kept);
      } else {
        unit = null;
        if (found[i].kind === "fused") {
          for (j = 0; j < side.units.length; j++) {
            if (side.units[j].id === found[i].unitIds[0]) {
              unit = side.units[j];
            }
          }
        }
        next.push({
          key: found[i].key,
          kind: found[i].kind,
          color: found[i].color,
          cols: found[i].cols,
          unitIds: found[i].unitIds,
          rows: found[i].rows,
          fused: !!found[i].fused,
          timer: unit && unit.timer ? unit.timer : found[i].charge,
          dmg: power.dmg,
          hp: power.hp
        });
      }
    }
    side.charges = next;
  }

  function fusedAnchor(col) {
    if (col <= 0) {
      return 0;
    }
    if (col >= COLS - 2) {
      return COLS - 3;
    }
    return col - 1;
  }

  function rowFree(side, row, col) {
    var dc;
    for (dc = 0; dc < 3; dc++) {
      if (wallAt(side, row, col + dc) || side.grid[row][col + dc]) {
        return false;
      }
    }
    return true;
  }

  /* Два строя по 3, стоящие друг за другом, становятся одним рядом из 3 клеток. */
  function collapseFusions(side, sideName) {
    var changed = false;
    var i;
    var charge;
    var ids;
    var unit;
    var fused;
    var anchor;
    var row;
    var timer;
    var guard;
    for (i = 0; i < side.charges.length; i++) {
      charge = side.charges[i];
      if (!charge.fused || charge.kind !== "core") {
        continue;
      }
      ids = {};
      charge.unitIds.forEach(function (id) {
        ids[id] = true;
      });
      side.units = side.units.filter(function (item) {
        return !ids[item.id];
      });
      rebuildGrid(side);
      settle(side, sideName);
      anchor = fusedAnchor(charge.cols[0]);
      row = frontRow(sideName);
      guard = 0;
      while (guard < ROWS && row >= 0 && row < ROWS && !rowFree(side, row, anchor)) {
        row += sideName === "player" ? 1 : -1;
        guard += 1;
      }
      fused = makeUnit("core", charge.color);
      fused.kind = "fused";
      fused.dmg = charge.dmg;
      fused.hp = charge.hp;
      fused.maxHp = charge.hp;
      fused.originCol = charge.cols[0];
      fused.timer = charge.timer;
      fused.r = row;
      fused.c = anchor;
      side.units.push(fused);
      writeUnit(side, fused);
      timer = charge.timer;
      changed = true;
      charge.timer = timer;
    }
    return changed;
  }

  /* Во время хода фигуры сами на поле не появляются: только стягивание, стены и слияние. */
  function resolveBoard(side, sideName) {
    rebuildGrid(side);
    settle(side, sideName);
    raiseWalls(side, sideName);
    syncCharges(side, sideName);
    if (collapseFusions(side, sideName)) {
      settle(side, sideName);
      raiseWalls(side, sideName);
      syncCharges(side, sideName);
    }
  }

  function freeCells(side) {
    var cells = [];
    var r;
    var c;
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        if (!side.grid[r][c] && !wallAt(side, r, c)) {
          cells.push({ r: r, c: c });
        }
      }
    }
    return cells;
  }

  /* Призыв ставит одну модель со счётчика на свободную клетку тыла, иначе на любую свободную. */
  function placeSummoned(side, sideName) {
    var cells = freeCells(side);
    var back = [];
    var i;
    var spot;
    var unit;
    if (!cells.length) {
      return false;
    }
    for (i = 0; i < cells.length; i++) {
      if (cells[i].r === backRow(sideName)) {
        back.push(cells[i]);
      }
    }
    spot = (back.length ? back : cells)[Math.floor(Math.random() * (back.length ? back.length : cells.length))];
    unit = makeUnit("core", randColor());
    unit.r = spot.r;
    unit.c = spot.c;
    side.units.push(unit);
    writeUnit(side, unit);
    resolveBoard(side, sideName);
    return true;
  }

  function addTurnIncome(sideName) {
    var add = 3 + Math.floor(Math.random() * 3);
    if (sideName === "player") {
      state.playerSummon += add;
    } else {
      state.enemySummon += add;
    }
    return add;
  }

  function formationKeys(side, sideName) {
    var keys = [];
    var i;
    syncCharges(side, sideName);
    for (i = 0; i < side.charges.length; i++) {
      keys.push("a:" + side.charges[i].kind + ":" + side.charges[i].color + ":" + side.charges[i].cols.join(","));
    }
    for (i = 0; i < side.walls.length; i++) {
      keys.push("w:" + side.walls[i].color + ":" + side.walls[i].col + ":" + side.walls[i].hp);
    }
    return keys;
  }

  function newFormationCount(before, after) {
    var seen = {};
    var i;
    var added = 0;
    for (i = 0; i < before.length; i++) {
      seen[before[i]] = true;
    }
    for (i = 0; i < after.length; i++) {
      if (!seen[after[i]]) {
        added += 1;
      }
    }
    return added;
  }

  function lockedUnit(side, unit) {
    var i;
    if (!unit) {
      return false;
    }
    for (i = 0; i < side.charges.length; i++) {
      if (side.charges[i].unitIds.indexOf(unit.id) !== -1) {
        return true;
      }
    }
    return false;
  }

  function unitBackRow(unit) {
    return unit.r + unitSize(unit).h - 1;
  }

  /* Хвост колонны — крайняя от фронта фигура, даже если поле заполнено не целиком. */
  function tailCell(side, sideName, col) {
    var r;
    var unit;
    if (sideName === "player") {
      for (r = ROWS - 1; r >= 0; r--) {
        unit = side.grid[r][col];
        if (unit) {
          return { r: unit.r, c: unit.c, unit: unit };
        }
      }
    } else {
      for (r = 0; r < ROWS; r++) {
        unit = side.grid[r][col];
        if (unit) {
          return { r: unit.r, c: unit.c, unit: unit };
        }
      }
    }
    return null;
  }

  function isTailUnit(sideName, side, unit) {
    var tail;
    if (!unit || unit.kind !== "core" || lockedUnit(side, unit)) {
      return false;
    }
    tail = tailCell(side, sideName, unit.c);
    return Boolean(tail && tail.unit === unit);
  }

  function isMiddleUnit(sideName, side, unit) {
    return Boolean(unit && !isTailUnit(sideName, side, unit));
  }

  function shuffle(list) {
    var i;
    var j;
    var tmp;
    for (i = list.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function makeSide(sideName) {
    var side = { grid: emptyGrid(), units: [], walls: [], charges: [], hp: MAX_HP };
    var r;
    var c;
    var i;
    var unit;
    var free = [];
    var count;
    var champ = makeUnit("champ", randColor());
    var eliteA = makeUnit("elite", randColor());
    var eliteB = makeUnit("elite", randColor());
    champ.r = sideName === "player" ? 6 : 2;
    champ.c = 3;
    eliteA.r = sideName === "player" ? 7 : 1;
    eliteA.c = 0;
    eliteB.r = sideName === "player" ? 7 : 1;
    eliteB.c = 7;
    side.units.push(champ, eliteA, eliteB);
    rebuildGrid(side);
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        if (!side.grid[r][c]) {
          free.push({ r: r, c: c });
        }
      }
    }
    shuffle(free);
    /* На старте заполняется случайная часть клеток, пустые клетки остаются. */
    count = 24 + Math.floor(Math.random() * 25);
    if (count > free.length - 10) {
      count = free.length - 10;
    }
    for (i = 0; i < count; i++) {
      unit = makeUnit("core", randColor());
      unit.r = free[i].r;
      unit.c = free[i].c;
      side.units.push(unit);
      writeUnit(side, unit);
    }
    /* Совпавшая комбинация сразу собирается: стена падает во фронт, строй заряжается. */
    resolveBoard(side, sideName);
    return side;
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

  function chargeAtCol(side, col) {
    var i;
    for (i = 0; i < side.charges.length; i++) {
      if (side.charges[i].cols.indexOf(col) !== -1) {
        return side.charges[i];
      }
    }
    return null;
  }

  function renderTimers(el, side) {
    var html = "";
    var c;
    var charge;
    for (c = 0; c < COLS; c++) {
      charge = chargeAtCol(side, c);
      if (charge) {
        html += '<div class="timer on' + (charge.timer <= 0 ? " zero" : "") + '">' + charge.timer + "</div>";
      } else {
        html += '<div class="timer"></div>';
      }
    }
    el.innerHTML = html;
  }

  function chargedUnit(side, unit) {
    return lockedUnit(side, unit);
  }

  function fusedChargeOf(side, unit) {
    var i;
    var charge;
    for (i = 0; i < side.charges.length; i++) {
      charge = side.charges[i];
      if (charge.fused && charge.kind !== "fused" && charge.unitIds.indexOf(unit.id) !== -1) {
        return charge;
      }
    }
    return null;
  }

  function statsHtml(dmg, hp) {
    return '<span class="stat-dmg">' + dmg + '</span><span class="stat-hp">' + hp + "</span>";
  }

  function fitSquareCells() {
    var boards = [enemyBoardEl, playerBoardEl];
    var gap = 2;
    var cell = 64;
    var i;
    var width;
    var height;
    var fit;
    for (i = 0; i < boards.length; i++) {
      width = boards[i].clientWidth;
      height = boards[i].clientHeight;
      if (width < 40 || height < 40) {
        continue;
      }
      fit = Math.floor(Math.min((width - 7 * gap) / 8, (height - 9 * gap) / 10));
      if (fit < cell) {
        cell = fit;
      }
    }
    if (cell < 18) {
      cell = 18;
    }
    document.documentElement.style.setProperty("--cell", cell + "px");
    document.documentElement.style.setProperty("--gap", gap + "px");
  }

  function renderBoard(el, side, sideName, interactive) {
    var cells = "";
    var pieces = "";
    var r;
    var c;
    var unit;
    var wall;
    var classes;
    var size;
    var charge;
    var drawn = {};
    var minR;
    var maxR;
    var minC;
    var maxC;
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        unit = side.grid[r][c];
        wall = wallAt(side, r, c);
        classes = ["cell"];
        if (interactive && unit && unit.r === r && unit.c === c && isTailUnit(sideName, side, unit)) {
          classes.push("tail");
        }
        if (interactive && selected && selected.r === r && selected.c === c) {
          classes.push("selected");
        }
        cells +=
          '<button type="button" class="' +
          classes.join(" ") +
          '" data-r="' +
          r +
          '" data-c="' +
          c +
          '" data-color="' +
          (unit ? unit.color : "") +
          '" data-kind="' +
          (unit ? unit.kind : wall ? "wall" : "") +
          '" aria-label="клетка ' +
          (r + 1) +
          "-" +
          (c + 1) +
          '"></button>';
      }
    }
    for (r = 0; r < side.units.length; r++) {
      unit = side.units[r];
      charge = fusedChargeOf(side, unit);
      if (charge) {
        if (drawn[charge.key]) {
          continue;
        }
        drawn[charge.key] = true;
        minR = Math.min.apply(null, charge.rows);
        maxR = Math.max.apply(null, charge.rows);
        minC = Math.min.apply(null, charge.cols);
        maxC = Math.max.apply(null, charge.cols);
        pieces +=
          '<div class="piece c' +
          charge.color +
          " " +
          charge.kind +
          ' fused charged" data-id="' +
          charge.unitIds[0] +
          '" data-key="' +
          charge.key +
          '" title="урон ' +
          charge.dmg +
          ", HP " +
          charge.hp +
          '" style="grid-row:' +
          (minR + 1) +
          " / span " +
          (maxR - minR + 1) +
          ";grid-column:" +
          (minC + 1) +
          " / span " +
          (maxC - minC + 1) +
          '">' +
          statsHtml(charge.dmg, charge.hp) +
          "</div>";
        continue;
      }
      size = unitSize(unit);
      pieces +=
        '<div class="piece c' +
        unit.color +
        " " +
        unit.kind +
        (chargedUnit(side, unit) ? " charged" : "") +
        '" data-id="' +
        unit.id +
        '" title="урон ' +
        unit.dmg +
        ", HP " +
        unit.hp +
        '" style="grid-row:' +
        (unit.r + 1) +
        " / span " +
        size.h +
        ";grid-column:" +
        (unit.c + 1) +
        " / span " +
        size.w +
        '">' +
        statsHtml(unit.dmg, unit.hp) +
        "</div>";
    }
    for (r = 0; r < side.walls.length; r++) {
      wall = side.walls[r];
      pieces +=
        '<div class="piece wall" data-wall="' +
        r +
        '" title="HP ' +
        wall.hp +
        '" style="grid-row:' +
        (wall.row + 1) +
        ";grid-column:" +
        (wall.col + 1) +
        '">' +
        wall.hp +
        "</div>";
    }
    el.innerHTML = '<div class="cells">' + cells + '</div><div class="pieces">' + pieces + "</div>";
  }

  function canDeleteSelected() {
    var unit;
    if (!selected || !state || state.turn !== "player" || busy || battleOver()) {
      return false;
    }
    unit = state.player.grid[selected.r][selected.c];
    if (!unit || lockedUnit(state.player, unit)) {
      return false;
    }
    return isMiddleUnit("player", state.player, unit);
  }

  function renderActions() {
    var playerTurn = state && state.turn === "player" && !busy && !battleOver();
    endTurnBtn.disabled = !playerTurn;
    summonLeftEl.textContent = String(state.playerSummon);
    summonBtn.disabled = !playerTurn || state.stepsLeft <= 0 || state.playerSummon <= 0;
    if (canDeleteSelected()) {
      deleteBtn.hidden = false;
      deleteBtn.disabled = state.stepsLeft <= 0;
    } else {
      deleteBtn.hidden = true;
      deleteBtn.disabled = true;
    }
  }

  function render() {
    fitSquareCells();
    renderBoard(enemyBoardEl, state.enemy, "enemy", false);
    renderBoard(playerBoardEl, state.player, "player", state.turn === "player" && !busy);
    renderTimers(enemyTimersEl, state.enemy);
    renderTimers(playerTimersEl, state.player);
    swapsEl.textContent = String(state.turn === "enemy" ? state.enemySteps : state.stepsLeft);
    renderHp();
    renderActions();
  }

  function markMarch(boardEl, charge) {
    var i;
    var node;
    node = boardEl.querySelector('.piece.fused[data-key="' + charge.key + '"]');
    if (node) {
      node.classList.add("march");
      return;
    }
    for (i = 0; i < charge.unitIds.length; i++) {
      node = boardEl.querySelector('.piece[data-id="' + charge.unitIds[i] + '"]');
      if (node) {
        node.classList.add("march");
      }
    }
  }

  function markColumnHit(boardEl, cols) {
    var nodes = boardEl.querySelectorAll(".piece");
    var i;
    var node;
    var col;
    var span;
    for (i = 0; i < nodes.length; i++) {
      node = nodes[i];
      col = Number(String(node.style.gridColumn).split("/")[0]) - 1;
      span = String(node.style.gridColumn).indexOf("span") !== -1 ? Number(String(node.style.gridColumn).split("span")[1]) : 1;
      if (cols.some(function (item) { return item >= col && item < col + span; })) {
        node.classList.add("hit");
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

  function wallCovering(side, col) {
    var i;
    for (i = 0; i < side.walls.length; i++) {
      if (side.walls[i].col === col && side.walls[i].hp > 0) {
        return side.walls[i];
      }
    }
    return null;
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

  function resolveVolley(attacker, defender) {
    var firing = firingCharges(attacker);
    var shots = [];
    var i;
    var charge;
    var wall;
    var damage;
    var absorbed;
    var hero;
    var total = 0;
    var c;
    var hits;
    var take;
    var blockedAny = false;
    if (!firing.length) {
      return null;
    }
    for (i = 0; i < firing.length; i++) {
      charge = firing[i];
      damage = charge.dmg;
      absorbed = 0;
      hero = damage;
      hits = [];
      for (c = 0; c < charge.cols.length; c++) {
        wall = wallCovering(defender, charge.cols[c]);
        if (wall && hero > 0) {
          take = Math.min(wall.hp, hero);
          hits.push({ wall: wall, absorbed: take });
          absorbed += take;
          hero -= take;
          blockedAny = true;
        }
      }
      total += hero;
      shots.push({
        charge: charge,
        cols: charge.cols.slice(),
        damage: damage,
        hero: hero,
        absorbed: absorbed,
        hits: hits
      });
    }
    return { shots: shots, total: total, blockedAny: blockedAny, count: firing.length };
  }

  function applyVolley(attacker, defender, sideName, volley) {
    var i;
    var shot;
    var ids = {};
    var c;
    defender.hp = Math.max(0, defender.hp - volley.total);
    for (i = 0; i < volley.shots.length; i++) {
      shot = volley.shots[i];
      shot.charge.unitIds.forEach(function (id) {
        ids[id] = true;
      });
      for (c = 0; c < shot.hits.length; c++) {
        shot.hits[c].wall.hp -= shot.hits[c].absorbed;
      }
    }
    attacker.units = attacker.units.filter(function (unit) {
      return !ids[unit.id];
    });
    defender.walls = defender.walls.filter(function (wall) {
      return wall.hp > 0;
    });
    attacker.charges = [];
    /* Убитые модели возвращаются на счётчик призыва вдвое меньшим числом. */
    if (sideName === "player") {
      state.playerSummon += Math.floor(Object.keys(ids).length / 2);
    } else {
      state.enemySummon += Math.floor(Object.keys(ids).length / 2);
    }
    resolveBoard(attacker, sideName);
    resolveBoard(defender, sideName === "player" ? "enemy" : "player");
  }

  async function playVolley(volley, attackerEl, defenderEl, who) {
    var i;
    render();
    setBanner(who + " идёт вперёд, урон " + volley.total, volley.blockedAny ? "block" : "");
    for (i = 0; i < volley.shots.length; i++) {
      markMarch(attackerEl, volley.shots[i].charge);
      markColumnHit(defenderEl, volley.shots[i].cols);
    }
    await wait(620);
    if (volley.blockedAny) {
      setBanner("Стена приняла удар, по герою " + volley.total, "block");
      await wait(480);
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
    await wait(220);
    volley = resolveVolley(attacker, defender);
    if (!volley) {
      return;
    }
    await playVolley(volley, attackerEl, defenderEl, sideName === "player" ? "Ваш строй" : "Враг");
    applyVolley(attacker, defender, sideName, volley);
    render();
    await wait(200);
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
    resolveBoard(state.player, "player");
    render();
    if (state.player.charges.length) {
      setBanner(state.player.charges.some(function (charge) { return charge.fused; }) ? "Строи слились: сила ×1.5" : "Строй заряжен: число — ходы до удара", "");
    } else if (state.player.walls.length) {
      setBanner("Стена стоит во фронте", "");
    }
    if (state.stepsLeft <= 0) {
      hintEl.textContent = "Шаги кончились. Подтвердите конец хода.";
      setBanner("Подтвердите конец хода", "");
    } else {
      hintEl.textContent = HINT_PLAYER;
    }
  }

  function moveTailTo(side, unit, r, c) {
    var or = unit.r;
    var oc = unit.c;
    clearUnit(side, unit);
    unit.r = r;
    unit.c = c;
    if (!canPlace(side, unit, r, c, unit.id)) {
      unit.r = or;
      unit.c = oc;
      writeUnit(side, unit);
      return false;
    }
    writeUnit(side, unit);
    return true;
  }

  function swapCoreTails(side, sideName, colA, colB) {
    var a = tailCell(side, sideName, colA);
    var b = tailCell(side, sideName, colB);
    var ar;
    var ac;
    var br;
    var bc;
    if (!a || !b || !isTailUnit(sideName, side, a.unit) || !isTailUnit(sideName, side, b.unit)) {
      return false;
    }
    ar = a.unit.r;
    ac = a.unit.c;
    br = b.unit.r;
    bc = b.unit.c;
    clearUnit(side, a.unit);
    clearUnit(side, b.unit);
    a.unit.r = br;
    a.unit.c = bc;
    b.unit.r = ar;
    b.unit.c = ac;
    if (!canPlace(side, a.unit, a.unit.r, a.unit.c, a.unit.id) || !canPlace(side, b.unit, b.unit.r, b.unit.c, b.unit.id)) {
      a.unit.r = ar;
      a.unit.c = ac;
      b.unit.r = br;
      b.unit.c = bc;
      writeUnit(side, a.unit);
      writeUnit(side, b.unit);
      return false;
    }
    writeUnit(side, a.unit);
    writeUnit(side, b.unit);
    return true;
  }

  function deleteAt(side, sideName, r, c) {
    var unit = side.grid[r][c];
    var before = formationKeys(side, sideName);
    side.units = side.units.filter(function (item) {
      return item.id !== unit.id;
    });
    resolveBoard(side, sideName);
    /* Удалённая фигура даёт одну случайную модель на счётчик призыва. */
    state.playerSummon += 1;
    return newFormationCount(before, formationKeys(side, sideName));
  }

  function playerCanAct() {
    return state && state.turn === "player" && !busy && !battleOver() && state.stepsLeft > 0;
  }

  function tryMoveTail(col) {
    var destTail = tailCell(state.player, "player", col);
    var dest = destTail ? destTail.unit : null;
    var src = state.player.grid[selected.r][selected.c];
    if (!src || !dest || src.kind !== "core" || dest.kind !== "core") {
      hintEl.textContent = "Хвост крупной модели двигается, только если сзади есть место.";
      return false;
    }
    if (!isTailUnit("player", state.player, dest)) {
      hintEl.textContent = "Переставлять можно только хвост колонны.";
      return false;
    }
    if (!swapCoreTails(state.player, "player", selected.c, col)) {
      hintEl.textContent = "Эти хвосты сейчас нельзя поменять.";
      return false;
    }
    selected = null;
    state.stepsLeft -= 1;
    afterPlayerAction();
    return true;
  }

  function tryPlaceTail(r, c) {
    var src = state.player.grid[selected.r][selected.c];
    if (!src || !isTailUnit("player", state.player, src)) {
      hintEl.textContent = "На пустую клетку ставится хвост колонны.";
      return false;
    }
    if (state.player.grid[r][c] || wallAt(state.player, r, c)) {
      hintEl.textContent = "Эта клетка занята.";
      return false;
    }
    if (!moveTailTo(state.player, src, r, c)) {
      hintEl.textContent = "Сюда модель поставить нельзя.";
      return false;
    }
    selected = null;
    state.stepsLeft -= 1;
    afterPlayerAction();
    return true;
  }

  function trySummon() {
    if (!playerCanAct()) {
      return false;
    }
    if (state.playerSummon <= 0) {
      hintEl.textContent = "На счётчике призыва нет моделей.";
      return false;
    }
    if (!placeSummoned(state.player, "player")) {
      hintEl.textContent = "На поле нет свободной клетки для призыва.";
      return false;
    }
    state.playerSummon -= 1;
    state.stepsLeft -= 1;
    selected = null;
    afterPlayerAction();
    setBanner("Призвана модель. Счётчик " + state.playerSummon, "");
    return true;
  }

  function tryDeleteAt(r, c) {
    var unit;
    var formed;
    if (!playerCanAct()) {
      return false;
    }
    unit = state.player.grid[r][c];
    if (!isMiddleUnit("player", state.player, unit)) {
      hintEl.textContent = "Удалять можно среднюю фигуру, не хвост колонны.";
      selected = null;
      render();
      return false;
    }
    if (!unit || lockedUnit(state.player, unit)) {
      hintEl.textContent = "Заряженный строй удалить нельзя.";
      return false;
    }
    formed = deleteAt(state.player, "player", r, c);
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

  function enemyBestAction() {
    return null;
  }

  async function enemyAct() {
    var i;
    var cols;
    var c;
    setBanner("Ход врага", "");
    hintEl.textContent = "Враг перестраивает колонны.";
    state.enemySteps = STEPS_PER_TURN;
    render();
    for (i = 0; i < STEPS_PER_TURN; i++) {
      cols = [];
      for (c = 0; c < COLS; c++) {
        if (tailCell(state.enemy, "enemy", c) && isTailUnit("enemy", state.enemy, tailCell(state.enemy, "enemy", c).unit)) {
          cols.push(c);
        }
      }
      if (cols.length < 2) {
        break;
      }
      if (!swapCoreTails(state.enemy, "enemy", cols[0], cols[1])) {
        break;
      }
      state.enemySteps -= 1;
      resolveBoard(state.enemy, "enemy");
      render();
      await wait(220);
    }
    while (state.enemySteps > 0 && state.enemySummon > 0) {
      if (!placeSummoned(state.enemy, "enemy")) {
        break;
      }
      state.enemySummon -= 1;
      state.enemySteps -= 1;
      render();
      await wait(220);
    }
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
      addTurnIncome("enemy");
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
    addTurnIncome("player");
    await beginSideTurn("enemy");
  }

  function onPlayerTap(event) {
    var btn = event.target.closest(".cell");
    var pos;
    var unit;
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
    unit = state.player.grid[pos.r][pos.c];
    if (state.stepsLeft <= 0) {
      hintEl.textContent = "Шаги кончились. Подтвердите конец хода.";
      return;
    }
    if (selected && selected.mode === "move" && !unit && !wallAt(state.player, pos.r, pos.c)) {
      tryPlaceTail(pos.r, pos.c);
      return;
    }
    if (selected && selected.mode === "move" && unit && isTailUnit("player", state.player, unit)) {
      if (selected.c === pos.c && selected.r === pos.r) {
        selected = null;
        render();
        return;
      }
      tryMoveTail(pos.c);
      return;
    }
    if (unit && isTailUnit("player", state.player, unit)) {
      selected = { r: pos.r, c: pos.c, mode: "move" };
      hintEl.textContent = "Хвост выбран. Нажмите хвост другой колонны или пустую клетку.";
      render();
      return;
    }
    if (unit && isMiddleUnit("player", state.player, unit)) {
      selected = { r: pos.r, c: pos.c, mode: "delete" };
      hintEl.textContent = "Средняя фигура выбрана. Удалите кнопкой, удержанием или правой кнопкой.";
      render();
      return;
    }
    hintEl.textContent = selected && selected.mode === "move"
      ? "Поставьте хвост на пустую клетку или поменяйте с другим хвостом."
      : "Переставлять можно только хвост колонны.";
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
      player: makeSide("player"),
      enemy: makeSide("enemy"),
      stepsLeft: STEPS_PER_TURN,
      enemySteps: STEPS_PER_TURN,
      playerSummon: 0,
      enemySummon: 0,
      turn: "player"
    };
    selected = null;
    busy = false;
    overlayEl.classList.add("hidden");
    setBanner("Соберите колонну из трёх", "");
    if (state.player.charges.some(function (charge) { return charge.fused; })) {
      setBanner("Строи слились: сила ×1.5", "");
    } else if (state.player.charges.length) {
      setBanner("Строй заряжен: число — ходы до удара", "");
    } else if (state.player.walls.length) {
      setBanner("Стена стоит во фронте", "");
    }
    hintEl.textContent = HINT_PLAYER;
    render();
  }

  function loadSide(sideName, spec) {
    var side = { grid: emptyGrid(), units: [], walls: spec.walls || [], charges: [], hp: spec.hp || MAX_HP };
    var i;
    var unit;
    for (i = 0; i < spec.units.length; i++) {
      unit = makeUnit(spec.units[i].kind, spec.units[i].color);
      unit.r = spec.units[i].r;
      unit.c = spec.units[i].c;
      if (spec.units[i].hp) {
        unit.hp = spec.units[i].hp;
      }
      side.units.push(unit);
    }
    resolveBoard(side, sideName);
    if (spec.charges) {
      side.charges = spec.charges;
    }
    return side;
  }

  window.FormationBeat = {
    snapshot: function () {
      return state;
    },
    load: function (playerSpec, enemySpec) {
      state.player = loadSide("player", playerSpec);
      state.enemy = loadSide("enemy", enemySpec);
      state.stepsLeft = STEPS_PER_TURN;
      state.playerSummon = 0;
      state.enemySummon = 0;
      state.turn = "player";
      busy = false;
      selected = null;
      overlayEl.classList.add("hidden");
      setBanner("Соберите колонну из трёх", "");
      hintEl.textContent = HINT_PLAYER;
      render();
    },
    stats: function () {
      return { core: CORE, elite: ELITE_BONUS, champ: CHAMP_BONUS, cols: COLS, rows: ROWS, fusion: FUSION };
    }
  };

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
  summonBtn.addEventListener("click", function () {
    trySummon();
  });
  endTurnBtn.addEventListener("click", function () {
    confirmEndTurn();
  });
  restartBtn.addEventListener("click", startBattle);
  window.addEventListener("resize", function () {
    if (state) {
      render();
    }
  });
  startBattle();
})();
