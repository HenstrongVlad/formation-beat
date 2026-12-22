/* Бой Clash of Heroes: поле 8×6, фракции, резерв, стены и строи. */

(function () {
  "use strict";

  var COLS = 8;
  var ROWS = 6;
  var STEPS_PER_TURN = 3;
  var HERO_HP = 100;
  var LONG_PRESS_MS = 480;

  /* Цифры: сила / стойкость / зарядка. Где в PDF прочерк, взята таблица HD уровня 5. У Apprentice заряд 1 из PDF. */
  var FACTIONS = {
    sylvan: {
      name: "Сильван",
      wallBase: null,
      wallRestore: 2,
      cores: [
        { id: "hunter", name: "Охотник", power: 7, tough: 2, charge: 1 },
        { id: "pixie", name: "Пикси", power: 5, tough: 2, charge: 2 },
        { id: "bear", name: "Медведь", power: 10, tough: 3, charge: 2 }
      ],
      elites: [
        { id: "druid", name: "Друид", power: 21, tough: 5, charge: 2, ability: "druid" },
        { id: "deer", name: "Олень", power: 28, tough: 5, charge: 3, ability: "deer" },
        { id: "unicorn", name: "Единорог", power: 26, tough: 6, charge: 2, ability: "unicorn" }
      ],
      champs: [
        { id: "treant", name: "Энт", power: 95, tough: 29, charge: 5, ability: "treant" },
        { id: "dragon", name: "Дракон", power: 90, tough: 21, charge: 4, ability: "dragon" }
      ]
    },
    haven: {
      name: "Хейвен",
      wallBase: null,
      cores: [
        { id: "sword", name: "Мечник", power: 11, tough: 3, charge: 3 },
        { id: "spear", name: "Копейщик", power: 9, tough: 2, charge: 3, ability: "spear" },
        { id: "archer", name: "Лучник", power: 8, tough: 3, charge: 2 }
      ],
      elites: [
        { id: "knight", name: "Рыцарь", power: 32, tough: 6, charge: 4, ability: "knight" },
        { id: "priest", name: "Жрица", power: 22, tough: 4, charge: 4, ability: "priest" }
      ],
      champs: [
        { id: "angel", name: "Ангел", power: 115, tough: 23, charge: 6, ability: "angel" },
        { id: "griffin", name: "Грифон", power: 100, tough: 21, charge: 5, ability: "griffin" },
        { id: "master", name: "Мастер", power: 105, tough: 27, charge: 6, ability: "master" }
      ]
    },
    inferno: {
      name: "Инферно",
      wallBase: 5,
      cores: [
        { id: "horned", name: "Рогатый", power: 11, tough: 3, charge: 3 },
        { id: "imp", name: "Бес", power: 10, tough: 3, charge: 3 },
        { id: "hound", name: "Гончая", power: 9, tough: 3, charge: 2 }
      ],
      elites: [
        { id: "succubus", name: "Суккуб", power: 37, tough: 7, charge: 4, ability: "succubus" },
        { id: "nightmare", name: "Кошмар", power: 35, tough: 7, charge: 4, ability: "nightmare" },
        { id: "sorcerer", name: "Чародей", power: 29, tough: 7, charge: 3, ability: "sorcerer" }
      ],
      champs: [
        { id: "abyssal", name: "Владыка", power: 105, tough: 20, charge: 5, ability: "abyssal" },
        { id: "pit", name: "Дьявол", power: 115, tough: 22, charge: 5, ability: "pit" }
      ]
    },
    necro: {
      name: "Некрополис",
      wallBase: 6,
      bones: true,
      cores: [
        { id: "skeleton", name: "Скелет", power: 9, tough: 3, charge: 2 },
        { id: "zombie", name: "Зомби", power: 8, tough: 2, charge: 2 },
        { id: "ebon", name: "Страж", power: 10, tough: 3, charge: 3 }
      ],
      elites: [
        { id: "vampire", name: "Вампир", power: 25, tough: 5, charge: 4, ability: "vampire" },
        { id: "ghost", name: "Призрак", power: 25, tough: 5, charge: 3, ability: "ghost" }
      ],
      champs: [
        { id: "bone", name: "Костяной", power: 110, tough: 20, charge: 5, ability: "bone" },
        { id: "death", name: "Рыцарь смерти", power: 105, tough: 24, charge: 6, ability: "death" },
        { id: "wraith", name: "Тень", power: 55, tough: 13, charge: 5, ability: "wraith" }
      ]
    },
    academy: {
      name: "Академия",
      wallBase: 6,
      wallExtra: 5,
      cores: [
        { id: "apprentice", name: "Ученик", power: 8, tough: 2, charge: 1 },
        { id: "gremlin", name: "Гремлин", power: 18, tough: 2, charge: 2 },
        { id: "golem", name: "Голем", power: 10, tough: 3, charge: 3 }
      ],
      elites: [
        { id: "mage", name: "Маг", power: 30, tough: 6, charge: 4, ability: "mage" },
        { id: "djinn", name: "Джинн", power: 27, tough: 6, charge: 3, ability: "djinn" }
      ],
      champs: [
        { id: "rakshasa", name: "Ракшас", power: 95, tough: 21, charge: 5, ability: "rakshasa" },
        { id: "titan", name: "Титан", power: 110, tough: 22, charge: 6, ability: "titan" },
        { id: "phoenix", name: "Феникс", power: 115, tough: 25, charge: 5, ability: "phoenix" }
      ]
    }
  };

  var tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    tg.ready();
    tg.expand();
  }

  var nameEl = document.getElementById("player-name");
  var user = tg && tg.initDataUnsafe ? tg.initDataUnsafe.user : null;
  nameEl.textContent = user ? (user.first_name || user.username || "Гость") : "Гость";

  var enemyBoardEl = document.getElementById("enemy-board");
  var playerBoardEl = document.getElementById("player-board");
  var enemyTimersEl = document.getElementById("enemy-timers");
  var playerTimersEl = document.getElementById("player-timers");
  var swapsEl = document.getElementById("swaps-left");
  var chestLeftEl = document.getElementById("chest-left");
  var hintEl = document.getElementById("hint");
  var bannerEl = document.getElementById("beat-banner");
  var enemyHpFill = document.getElementById("enemy-hp-fill");
  var playerHpFill = document.getElementById("player-hp-fill");
  var enemyHpText = document.getElementById("enemy-hp-text");
  var playerHpText = document.getElementById("player-hp-text");
  var overlayEl = document.getElementById("end-overlay");
  var factionOverlay = document.getElementById("faction-overlay");
  var factionList = document.getElementById("faction-list");
  var endTitleEl = document.getElementById("end-title");
  var endTextEl = document.getElementById("end-text");
  var restartBtn = document.getElementById("restart-btn");
  var deleteBtn = document.getElementById("delete-btn");
  var reinforceBtn = document.getElementById("reinforce-btn");
  var endTurnBtn = document.getElementById("end-turn-btn");
  var rosterEl = document.getElementById("roster");
  var tutorialOverlay = document.getElementById("tutorial-overlay");
  var tutorialBtn = document.getElementById("tutorial-btn");
  var tutorialOpenBtn = document.getElementById("tutorial-open-btn");
  var tutorialPassed = false;

  var state = null;
  var selected = null;
  var busy = false;
  var pressTimer = null;
  var pressDelete = false;
  var nextId = 1;
  var playerFaction = "sylvan";

  function factionOf(side) {
    return FACTIONS[side.faction];
  }

  function specById(factionId, unitId) {
    var f = FACTIONS[factionId];
    var lists = [f.cores, f.elites, f.champs];
    var i;
    var j;
    for (i = 0; i < lists.length; i++) {
      for (j = 0; j < lists[i].length; j++) {
        if (lists[i][j].id === unitId) {
          return lists[i][j];
        }
      }
    }
    return null;
  }

  function unitSize(unit) {
    if (unit.kind === "champ") {
      return { h: 2, w: 2 };
    }
    if (unit.kind === "elite") {
      return { h: 2, w: 1 };
    }
    return { h: 1, w: 1 };
  }

  function makeUnit(side, kind, color) {
    var faction = factionOf(side);
    var spec;
    if (kind === "elite") {
      spec = faction.elites[color] || faction.elites[0];
    } else if (kind === "champ") {
      spec = faction.champs[color] || faction.champs[0];
    } else {
      spec = faction.cores[color];
    }
    return {
      id: nextId++,
      kind: kind,
      color: color % faction.cores.length,
      unitId: spec.id,
      name: spec.name,
      ability: spec.ability || "",
      power: spec.power,
      tough: spec.tough,
      hp: spec.tough,
      charge: spec.charge,
      r: 0,
      c: 0
    };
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

  function wallAt(side, r, c) {
    var i;
    for (i = 0; i < side.walls.length; i++) {
      if (side.walls[i].row === r && side.walls[i].col === c && side.walls[i].hp > 0) {
        return side.walls[i];
      }
    }
    return null;
  }

  function canPlace(side, unit, r, c, ignoreId) {
    var size = unitSize(unit);
    var dr;
    var dc;
    var cell;
    for (dr = 0; dr < size.h; dr++) {
      for (dc = 0; dc < size.w; dc++) {
        if (!inBounds(r + dr, c + dc) || wallAt(side, r + dr, c + dc)) {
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

  function frontRow(sideName) {
    return sideName === "player" ? 0 : ROWS - 1;
  }

  function backRow(sideName) {
    return sideName === "player" ? ROWS - 1 : 0;
  }

  function towardFront(sideName) {
    return sideName === "player" ? -1 : 1;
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

  /* Свободные отряды сдвигаются к фронту. Заряженный строй встаёт перед ними и позади стен. */
  function settle(side, sideName) {
    var moved = true;
    var guard = 0;
    var i;
    var unit;
    var step = towardFront(sideName);
    while (moved && guard < 40) {
      moved = false;
      guard += 1;
      side.units.sort(function (a, b) {
        var ac = lockedUnit(side, a) ? 0 : 1;
        var bc = lockedUnit(side, b) ? 0 : 1;
        if (ac !== bc) {
          return ac - bc;
        }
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

  function coreAt(side, r, c, color) {
    var unit = inBounds(r, c) ? side.grid[r][c] : null;
    return unit && unit.kind === "core" && unit.color === color && !lockedUnit(side, unit) ? unit : null;
  }

  function reserveSize(side) {
    return side.reserve.length;
  }

  function pushReserve(side, unit) {
    /* В резерв возвращаются базовые отряды. Элита и чемпион после гибели или удаления теряются. */
    if (!unit || unit.kind !== "core") {
      return;
    }
    side.reserve.push({ kind: "core", color: unit.color, unitId: unit.unitId });
  }

  function wallToughness(side, coreTough) {
    var faction = factionOf(side);
    var extra = 0;
    if (faction.wallBase == null) {
      return coreTough;
    }
    if (faction.wallExtra) {
      extra = Math.max(0, side.walls.length) * faction.wallExtra;
    }
    return faction.wallBase + extra;
  }

  function mergeWalls(side) {
    var i;
    var wall;
    var same;
    var next = [];
    for (i = 0; i < side.walls.length; i++) {
      wall = side.walls[i];
      same = null;
      next.forEach(function (item) {
        if (item.col === wall.col && !item.merged) {
          same = item;
        }
      });
      if (same && !wall.merged) {
        same.hp += wall.hp;
        same.maxHp += wall.maxHp;
        same.merged = true;
      } else {
        next.push(wall);
      }
    }
    side.walls = next;
  }

  function raiseWalls(side, sideName) {
    var r;
    var c;
    var unit;
    var color;
    var start;
    var cols;
    var ids;
    var row;
    var formed = 0;
    var guard = 0;
    while (guard < 8) {
      guard += 1;
      row = frontRow(sideName);
      ids = null;
      for (r = 0; r < ROWS && !ids; r++) {
        c = 0;
        while (c < COLS) {
          unit = side.grid[r][c];
          if (!unit || unit.kind !== "core" || lockedUnit(side, unit) || wallAt(side, r, c)) {
            c += 1;
            continue;
          }
          color = unit.color;
          start = c;
          cols = [];
          while (c < COLS && side.grid[r][c] && side.grid[r][c].kind === "core" && side.grid[r][c].color === color && !lockedUnit(side, side.grid[r][c])) {
            cols.push(c);
            c += 1;
          }
          if (cols.length >= 3) {
            ids = { row: r, cols: cols, color: color };
            break;
          }
          start = start;
        }
      }
      if (!ids) {
        break;
      }
      ids.cols.forEach(function (col) {
        var core = side.grid[ids.row][col];
        var hp = wallToughness(side, core.tough);
        var place = row;
        var step = sideName === "player" ? 1 : -1;
        while (wallAt(side, place, col) && inBounds(place + step, col)) {
          place += step;
        }
        side.walls.push({ row: place, col: col, color: ids.color, hp: hp, maxHp: hp, merged: false });
        side.units = side.units.filter(function (item) {
          return item.id !== core.id;
        });
      });
      formed += 1;
      mergeWalls(side);
      rebuildGrid(side);
      settle(side, sideName);
    }
    return formed;
  }

  function findCharges(side, sideName) {
    var found = [];
    var i;
    var unit;
    var back;
    var ok;
    var dr;
    var dc;
    var ids;
    var c;
    var r;
    var len;
    var rows;
    for (i = 0; i < side.units.length; i++) {
      unit = side.units[i];
      if (unit.kind === "champ") {
        back = sideName === "player" ? unit.r + 2 : unit.r - 2;
        ok = true;
        ids = [unit.id];
        for (dr = 0; dr < 2; dr++) {
          for (dc = 0; dc < 2; dc++) {
            if (!coreAt(side, back + dr, unit.c + dc, unit.color)) {
              ok = false;
            } else {
              ids.push(side.grid[back + dr][unit.c + dc].id);
            }
          }
        }
        if (ok) {
          found.push({
            key: "champ:" + unit.id,
            kind: "champ",
            color: unit.color,
            cols: [unit.c, unit.c + 1],
            unitIds: ids,
            rows: [unit.r, unit.r + 1, back, back + 1],
            charge: unit.charge,
            ability: unit.ability,
            power: unit.power
          });
        }
      }
      if (unit.kind === "elite") {
        back = sideName === "player" ? unit.r + 2 : unit.r - 1;
        if (coreAt(side, back, unit.c, unit.color) && coreAt(side, back + (sideName === "player" ? 1 : -1), unit.c, unit.color)) {
          found.push({
            key: "elite:" + unit.id,
            kind: "elite",
            color: unit.color,
            cols: [unit.c],
            unitIds: [unit.id, side.grid[back][unit.c].id, side.grid[back + (sideName === "player" ? 1 : -1)][unit.c].id],
            rows: [unit.r, unit.r + 1, back, back + (sideName === "player" ? 1 : -1)],
            charge: unit.charge,
            ability: unit.ability,
            power: unit.power
          });
        }
      }
    }
    for (c = 0; c < COLS; c++) {
      r = sideName === "player" ? 0 : ROWS - 1;
      while (r >= 0 && r < ROWS) {
        unit = side.grid[r][c];
        if (!unit || unit.kind !== "core" || lockedUnit(side, unit)) {
          r += sideName === "player" ? 1 : -1;
          continue;
        }
        len = 1;
        while (
          inBounds(r + (sideName === "player" ? len : -len), c) &&
          side.grid[r + (sideName === "player" ? len : -len)][c] &&
          side.grid[r + (sideName === "player" ? len : -len)][c].kind === "core" &&
          side.grid[r + (sideName === "player" ? len : -len)][c].color === unit.color &&
          !lockedUnit(side, side.grid[r + (sideName === "player" ? len : -len)][c])
        ) {
          len += 1;
        }
        while (len >= 3) {
          rows = sideName === "player" ? [r, r + 1, r + 2] : [r, r - 1, r - 2];
          found.push({
            key: "core:" + c + ":" + r + ":" + unit.color,
            kind: "core",
            color: unit.color,
            cols: [c],
            unitIds: rows.map(function (row) { return side.grid[row][c].id; }),
            rows: rows,
            charge: unit.charge,
            ability: unit.ability,
            power: unit.power
          });
          r += sideName === "player" ? 3 : -3;
          len -= 3;
        }
        r += sideName === "player" ? len : -len;
      }
    }
    return found;
  }

  function rangesTouch(a, b) {
    var aMin = Math.min.apply(null, a);
    var aMax = Math.max.apply(null, a);
    var bMin = Math.min.apply(null, b);
    var bMax = Math.max.apply(null, b);
    return aMax + 1 === bMin || bMax + 1 === aMin;
  }

  /* Слияние: силы складываются, таймер берётся самый быстрый. */
  function fuseCharges(list) {
    var changed = true;
    var i;
    var j;
    var a;
    var b;
    while (changed) {
      changed = false;
      for (i = 0; i < list.length; i++) {
        for (j = i + 1; j < list.length; j++) {
          a = list[i];
          b = list[j];
          if (a.kind !== b.kind || a.color !== b.color || a.cols.join(",") !== b.cols.join(",")) {
            continue;
          }
          if (!rangesTouch(a.rows, b.rows)) {
            continue;
          }
          list.splice(i, 1, {
            key: a.key + "+" + b.key,
            kind: a.kind,
            color: a.color,
            cols: a.cols.slice(),
            unitIds: a.unitIds.concat(b.unitIds),
            rows: a.rows.concat(b.rows),
            charge: Math.min(a.charge, b.charge),
            ability: a.ability,
            power: a.power + b.power,
            fused: true
          });
          list.splice(j, 1);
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

  function refreshChargePlace(side, charge) {
    var rows = [];
    var cols = [];
    var i;
    var unit;
    var cells;
    var k;
    for (i = 0; i < charge.unitIds.length; i++) {
      unit = null;
      for (k = 0; k < side.units.length; k++) {
        if (side.units[k].id === charge.unitIds[i]) {
          unit = side.units[k];
          break;
        }
      }
      if (!unit) {
        return false;
      }
      cells = cellsOf(unit);
      for (k = 0; k < cells.length; k++) {
        if (rows.indexOf(cells[k].r) === -1) {
          rows.push(cells[k].r);
        }
        if (cols.indexOf(cells[k].c) === -1) {
          cols.push(cells[k].c);
        }
      }
    }
    cols.sort(function (a, b) { return a - b; });
    charge.rows = rows;
    charge.cols = cols;
    return true;
  }

  function linkBonus(group) {
    var bonus = 0;
    group.forEach(function (item) {
      if (item.kind === "elite") {
        bonus = Math.max(bonus, 0.25);
      } else if (item.kind === "core") {
        bonus = Math.max(bonus, 0.15);
      }
    });
    return bonus;
  }

  function applyLinks(list) {
    var i;
    var j;
    var group;
    var bonus;
    for (i = 0; i < list.length; i++) {
      list[i].power = list[i].basePower;
      list[i].linked = false;
    }
    for (i = 0; i < list.length; i++) {
      group = [list[i]];
      for (j = 0; j < list.length; j++) {
        if (i !== j && list[j].color === list[i].color && list[j].timer === list[i].timer) {
          group.push(list[j]);
        }
      }
      if (group.length < 2) {
        continue;
      }
      bonus = linkBonus(group);
      if (!bonus) {
        continue;
      }
      list[i].power = Math.round(list[i].basePower * (1 + bonus));
      list[i].linked = true;
    }
  }

  function fuseBehind(kept, found) {
    var i;
    var j;
    var a;
    var b;
    var changed = true;
    while (changed) {
      changed = false;
      for (i = 0; i < kept.length; i++) {
        for (j = 0; j < found.length; j++) {
          a = kept[i];
          b = found[j];
          if (a.kind !== b.kind || a.color !== b.color || a.cols.join(",") !== b.cols.join(",")) {
            continue;
          }
          if (!rangesTouch(a.rows, b.rows)) {
            continue;
          }
          a.unitIds = a.unitIds.concat(b.unitIds);
          a.rows = a.rows.concat(b.rows);
          a.basePower += b.basePower != null ? b.basePower : b.power;
          a.timer = Math.min(a.timer, b.charge);
          a.fused = true;
          found.splice(j, 1);
          changed = true;
          break;
        }
        if (changed) {
          break;
        }
      }
    }
  }

  function syncCharges(side, sideName) {
    var found;
    var kept = [];
    var i;
    var charge;
    for (i = 0; i < side.charges.length; i++) {
      charge = side.charges[i];
      if (charge.timer > 0 && refreshChargePlace(side, charge)) {
        kept.push(charge);
      }
    }
    found = fuseCharges(findCharges(side, sideName));
    fuseBehind(kept, found);
    for (i = 0; i < found.length; i++) {
      kept.push({
        key: found[i].key,
        kind: found[i].kind,
        color: found[i].color,
        cols: found[i].cols,
        unitIds: found[i].unitIds,
        rows: found[i].rows,
        ability: found[i].ability,
        timer: found[i].charge,
        basePower: found[i].power,
        power: found[i].power,
        maxPower: found[i].power,
        fused: !!found[i].fused
      });
    }
    side.charges = kept;
    side.charges.forEach(function (item) {
      if (item.basePower == null) {
        item.basePower = item.power;
      }
      if (side.holy && !item.holyDone) {
        item.basePower = Math.round(item.basePower * 1.3);
        item.holyDone = true;
      }
    });
    applyLinks(side.charges);
  }

  function resolveBoard(side, sideName) {
    rebuildGrid(side);
    settle(side, sideName);
    raiseWalls(side, sideName);
    settle(side, sideName);
    syncCharges(side, sideName);
    settle(side, sideName);
  }

  function formationKeys(side) {
    return side.charges.map(function (charge) {
      return charge.kind + ":" + charge.color + ":" + charge.cols.join(",");
    }).concat(side.walls.map(function (wall) {
      return "w:" + wall.col + ":" + wall.row;
    }));
  }

  function newFormationCount(before, after) {
    var seen = {};
    var added = 0;
    before.forEach(function (key) { seen[key] = true; });
    after.forEach(function (key) {
      if (!seen[key]) {
        added += 1;
      }
    });
    return added;
  }

  function makeSide(sideName, factionId) {
    var side = {
      grid: emptyGrid(),
      units: [],
      walls: [],
      charges: [],
      hp: HERO_HP,
      maxHp: HERO_HP,
      faction: factionId,
      reserve: []
    };
    var faction = FACTIONS[factionId];
    var unit;
    var r;
    var c;
    var spots = [];
    var i;
    var guard;
    /* Крупные отряды и базовые встают на случайные свободные клетки. Две клетки остаются пустыми для хода. */
    function placeRandom(kind, color) {
      var options = [];
      var pick;
      var rr;
      var cc;
      unit = makeUnit(side, kind, color);
      for (rr = 0; rr < ROWS; rr++) {
        for (cc = 0; cc < COLS; cc++) {
          if (canPlace(side, unit, rr, cc)) {
            options.push({ r: rr, c: cc });
          }
        }
      }
      if (!options.length) {
        return false;
      }
      pick = options[Math.floor(Math.random() * options.length)];
      unit.r = pick.r;
      unit.c = pick.c;
      side.units.push(unit);
      writeUnit(side, unit);
      return true;
    }
    for (i = 0; i < faction.champs.length; i++) {
      placeRandom("champ", i);
    }
    for (i = 0; i < faction.elites.length; i++) {
      placeRandom("elite", i);
    }
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        if (!side.grid[r][c]) {
          spots.push({ r: r, c: c });
        }
      }
    }
    for (i = spots.length - 1; i > 0; i--) {
      guard = Math.floor(Math.random() * (i + 1));
      r = spots[i];
      spots[i] = spots[guard];
      spots[guard] = r;
    }
    for (i = 0; i < spots.length - 2; i++) {
      unit = makeUnit(side, "core", Math.floor(Math.random() * faction.cores.length));
      unit.r = spots[i].r;
      unit.c = spots[i].c;
      side.units.push(unit);
      writeUnit(side, unit);
    }
    resolveBoard(side, sideName);
    return side;
  }

  function setBanner(text, kind) {
    bannerEl.textContent = text;
    bannerEl.className = "beat-banner" + (kind ? " " + kind : "");
  }

  function battleOver() {
    return state.player.hp <= 0 || state.enemy.hp <= 0;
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
        html += '<div class="timer on' + (charge.timer <= 0 ? " zero" : "") + (charge.frozen > 0 ? " frozen" : "") + '"><span>' + (charge.frozen > 0 ? "з" + charge.frozen : charge.timer) + "</span><span>" + charge.power + "</span></div>";
      } else {
        html += '<div class="timer"></div>';
      }
    }
    el.innerHTML = html;
  }

  function fitSquareCells() {
    var boards = [enemyBoardEl, playerBoardEl];
    var gap = 2;
    var cell = 64;
    var i;
    var fit;
    for (i = 0; i < boards.length; i++) {
      if (boards[i].clientWidth < 40 || boards[i].clientHeight < 40) {
        continue;
      }
      fit = Math.floor(Math.min((boards[i].clientWidth - 7 * gap) / 8, (boards[i].clientHeight - 5 * gap) / 6));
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

  function rearUnit(side, sideName, col) {
    var r;
    var unit;
    if (sideName === "player") {
      for (r = ROWS - 1; r >= 0; r--) {
        unit = side.grid[r][col];
        if (unit) {
          return unit;
        }
      }
    } else {
      for (r = 0; r < ROWS; r++) {
        unit = side.grid[r][col];
        if (unit) {
          return unit;
        }
      }
    }
    return null;
  }

  function unitPose(unit) {
    if (state && state.attackPoseIds && state.attackPoseIds.indexOf(unit.id) !== -1) {
      return "attack";
    }
    if (state && state.movePoseId === unit.id) {
      return "move";
    }
    return "idle";
  }

  /* Кадры Сильвана с листа анимаций. У мечника Хейвена на листе читаются только ход и защита. */
  function spriteHtml(side, unit, pose, defending) {
    var src;
    var strip;
    if (side.faction === "sylvan") {
      src = "assets/sylvan/" + unit.unitId + "-" + (pose === "attack" ? "attack" : defending ? "defend" : pose) + ".png";
      return '<img class="sprite" alt="" src="' + src + '">';
    }
    if (side.faction === "haven" && unit.unitId === "sword" && pose !== "attack" && (pose === "move" || defending)) {
      strip = "assets/anim/haven-core-" + (defending ? "defend" : "move") + ".png";
      return '<span class="anim frames6" style="background-image:url(' + strip + ')"></span>';
    }
    src = "assets/rank/" + side.faction + "-" + (unit.kind === "core" ? "core" : unit.kind) + ".png";
    return '<img class="sprite" alt="" src="' + src + '">';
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
    var rear;
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        unit = side.grid[r][c];
        wall = wallAt(side, r, c);
        rear = rearUnit(side, sideName, c);
        classes = ["cell"];
        if (interactive && rear && unit === rear && unit.r === r && unit.c === c && !lockedUnit(side, unit)) {
          classes.push("tail");
        }
        if (interactive && selected && selected.r === r && selected.c === c) {
          classes.push("selected");
        }
        cells += '<button type="button" class="' + classes.join(" ") + '" data-r="' + r + '" data-c="' + c + '" data-kind="' + (unit ? unit.kind : wall ? "wall" : "") + '" aria-label="клетка ' + (r + 1) + "-" + (c + 1) + '"></button>';
      }
    }
    for (r = 0; r < side.units.length; r++) {
      unit = side.units[r];
      size = unitSize(unit);
      pieces += '<div class="piece ' + unit.kind + (lockedUnit(side, unit) ? " charged" : "") + '" data-id="' + unit.id + '" style="grid-row:' + (unit.r + 1) + " / span " + size.h + ";grid-column:" + (unit.c + 1) + " / span " + size.w + '">' + spriteHtml(side, unit, unitPose(unit), lockedUnit(side, unit)) + '<span class="stat">' + (lockedUnit(side, unit) ? unit.power : unit.tough) + "</span>" + (unit.hit ? '<span class="hit-num">' + unit.hit + "</span>" : "") + "</div>";
    }
    for (r = 0; r < side.walls.length; r++) {
      wall = side.walls[r];
      pieces += '<div class="piece wall" style="grid-row:' + (wall.row + 1) + ";grid-column:" + (wall.col + 1) + '"><img class="sprite" alt="" src="assets/rank/' + side.faction + '-wall.png"><span class="stat">' + (wall.hit ? wall.hit : wall.hp) + "</span></div>";
    }
    el.innerHTML = '<div class="cells">' + cells + '</div><div class="pieces">' + pieces + "</div>";
  }

  function canDeleteSelected() {
    if (!selected || !state || state.turn !== "player" || busy || battleOver()) {
      return false;
    }
    if (selected.wall) {
      return true;
    }
    return Boolean(state.player.grid[selected.r][selected.c] && !lockedUnit(state.player, state.player.grid[selected.r][selected.c]));
  }

  function renderActions() {
    var playerTurn = state && state.turn === "player" && !busy && !battleOver();
    endTurnBtn.disabled = !playerTurn;
    chestLeftEl.textContent = String(reserveSize(state.player));
    reinforceBtn.disabled = !playerTurn || reserveSize(state.player) <= 0 || state.stepsLeft <= 0;
    if (canDeleteSelected()) {
      deleteBtn.hidden = false;
      deleteBtn.disabled = state.stepsLeft <= 0;
    } else {
      deleteBtn.hidden = true;
      deleteBtn.disabled = true;
    }
  }

  function renderHp() {
    enemyHpText.textContent = String(state.enemy.hp);
    playerHpText.textContent = String(state.player.hp);
    enemyHpFill.style.width = (state.enemy.hp / state.enemy.maxHp) * 100 + "%";
    playerHpFill.style.width = (state.player.hp / state.player.maxHp) * 100 + "%";
  }

  function render() {
    if (!state) {
      return;
    }
    fitSquareCells();
    renderBoard(enemyBoardEl, state.enemy, "enemy", false);
    renderBoard(playerBoardEl, state.player, "player", state.turn === "player" && !busy);
    renderTimers(enemyTimersEl, state.enemy);
    renderTimers(playerTimersEl, state.player);
    swapsEl.textContent = String(state.turn === "enemy" ? state.enemySteps : state.stepsLeft);
    renderHp();
    renderActions();
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function showEnd(won) {
    overlayEl.classList.remove("hidden");
    endTitleEl.textContent = won ? "Победа" : "Поражение";
    endTextEl.textContent = won ? "Вражеский герой пал." : "Ваш герой пал.";
  }

  function finishBattle() {
    busy = true;
    selected = null;
    render();
    showEnd(state.enemy.hp <= 0);
  }

  function returnUnits(side, ids) {
    side.units = side.units.filter(function (unit) {
      if (ids.indexOf(unit.id) === -1) {
        return true;
      }
      side.reserve.push({ kind: unit.kind, color: unit.color, unitId: unit.unitId });
      return false;
    });
  }

  function columnUnits(side, col) {
    var list = [];
    var seen = {};
    var r;
    for (r = 0; r < ROWS; r++) {
      if (side.grid[r][col] && !seen[side.grid[r][col].id]) {
        seen[side.grid[r][col].id] = true;
        list.push(side.grid[r][col]);
      }
    }
    return list;
  }

  function unicornCovers(side, col) {
    var i;
    var charge;
    for (i = 0; i < side.charges.length; i++) {
      charge = side.charges[i];
      if (charge.ability === "unicorn" && charge.timer > 0) {
        if (charge.cols.indexOf(col) !== -1 || charge.cols.indexOf(col - 1) !== -1 || charge.cols.indexOf(col + 1) !== -1) {
          return charge;
        }
      }
    }
    return null;
  }

  /* Удар идёт по колонке: стена, строй и свободный отряд снимают силу и получают урон. */
  function strikeColumn(attacker, defender, defenderName, charge, col, power) {
    var hero = 0;
    var walls;
    var units;
    var i;
    var unit;
    var skippedWall = false;
    var hits = [];
    var cover;
    var wall;
    var doubled = false;
    var guardLeft;
    var absorbed;
    if (charge.ability === "griffin") {
      defender.charges.forEach(function (item) {
        if (item.cols.indexOf(col) !== -1 && item.power > charge.power) {
          doubled = true;
        }
      });
      if (doubled) {
        power *= 2;
      }
    }
    if (charge.ability === "wraith") {
      units = columnUnits(defender, col);
      units.forEach(function (item) {
        hits.push({ id: item.id, damage: item.hp, kill: true });
      });
      defender.walls.filter(function (item) { return item.col === col; }).forEach(function (item) {
        item.hp = 0;
        item.hit = power;
      });
      return { hero: defender.hp, hits: hits, power: 0 };
    }
    walls = defender.walls.filter(function (item) {
      return item.col === col && item.hp > 0;
    }).sort(function (a, b) {
      return defenderName === "player" ? a.row - b.row : b.row - a.row;
    });
    for (i = 0; i < walls.length && power > 0; i++) {
      wall = walls[i];
      if (charge.ability === "deer" && !skippedWall) {
        skippedWall = true;
        continue;
      }
      wall.hit = power;
      if (power >= wall.hp) {
        power -= wall.hp;
        wall.hp = 0;
      } else {
        wall.hp -= power;
        power = 0;
      }
    }
    cover = unicornCovers(defender, col);
    if (cover && power > 0) {
      if (power >= cover.power) {
        power -= cover.power;
        cover.power = 0;
      } else {
        cover.power -= power;
        power = 0;
      }
      cover.basePower = cover.power;
    }
    units = columnUnits(defender, col);
    units.sort(function (a, b) {
      return defenderName === "player" ? a.r - b.r : b.r - a.r;
    });
    for (i = 0; i < units.length && power > 0; i++) {
      unit = units[i];
      if (lockedUnit(defender, unit)) {
        defender.charges.forEach(function (item) {
          if (item.unitIds.indexOf(unit.id) === -1) {
            return;
          }
          if (item.ability === "ghost") {
            return;
          }
          if (item.revivePower == null) {
            item.revivePower = item.power;
          }
          hits.push({ charge: item, damage: power });
          if (charge.ability === "sorcerer") {
            item.broken = true;
          }
          if (charge.ability === "druid") {
            item.timer += 2;
          }
          if (charge.ability === "djinn") {
            item.frozen = 3;
          }
          if (item.ability === "knight") {
            guardLeft = Math.floor((item.maxPower || item.power) * 0.5) - (item.guardUsed || 0);
            if (guardLeft > 0) {
              absorbed = Math.min(power, guardLeft);
              item.guardUsed = (item.guardUsed || 0) + absorbed;
              power -= absorbed;
            }
          }
          if (power > 0) {
            if (power >= item.power) {
              power -= item.power;
              item.power = 0;
            } else {
              item.power -= power;
              power = 0;
            }
          }
          item.basePower = item.power;
        });
        continue;
      }
      if (charge.ability === "spear" && unit.power < attackerPower(charge)) {
        hits.push({ id: unit.id, damage: 0 });
        continue;
      }
      if (charge.ability === "bone" && !lockedUnit(defender, unit)) {
        power += unit.tough;
        hits.push({ id: unit.id, damage: unit.hp, kill: true });
        unit.hp = 0;
        continue;
      }
      hits.push({ id: unit.id, damage: Math.min(unit.hp, power) });
      if (power >= unit.hp) {
        power -= unit.hp;
        unit.hp = 0;
      } else {
        unit.hp -= power;
        power = 0;
      }
    }
    if (charge.ability === "griffin" && !doubled && power > 0) {
      power *= 2;
    }
    hero = power;
    return { hero: hero, hits: hits, power: power };
  }

  function attackerPower(charge) {
    return charge.power;
  }

  function applyStrike(attacker, defender, attackerName, defenderName, charge) {
    var power = charge.power;
    var cols = charge.cols.slice();
    var total = 0;
    var i;
    var result;
    var hit;
    var u;
    if (attacker.horn) {
      power = Math.round(power * 1.25);
    }
    if (defender.shield) {
      defender.shield = false;
    }
    for (i = 0; i < cols.length; i++) {
      result = strikeColumn(attacker, defender, defenderName, charge, cols[i], power);
      result.hits.forEach(function (item) {
        if (item.charge) {
          item.charge.hit = item.damage;
        }
        defender.units.forEach(function (unit) {
          if (unit.id === item.id) {
            unit.hit = item.damage;
            if (item.kill) {
              unit.hp = 0;
            }
          }
        });
      });
      if (!defender.shield) {
        total += result.hero;
      }
      if (charge.ability === "vampire") {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + result.hero + result.hits.reduce(function (sum, item) { return sum + (item.damage || 0); }, 0));
      }
    }
    if (charge.ability === "wraith" && total > 0) {
      defender.hp = 0;
    } else if (!defender.shield) {
      defender.hp = Math.max(0, defender.hp - total);
    }
    defender.units = defender.units.filter(function (unit) {
      if (unit.hp > 0) {
        return true;
      }
      pushReserve(defender, unit);
      if (factionOf(defender).bones && unit.kind === "core") {
        defender.walls.push({ row: frontRow(defenderName), col: unit.c, color: unit.color, hp: factionOf(defender).wallBase, maxHp: factionOf(defender).wallBase, merged: false });
      }
      return false;
    });
    var phoenixUp = defender.charges.some(function (item) {
      return item.ability === "phoenix" && item.power > 0 && item.timer > 0;
    });
    defender.charges = defender.charges.filter(function (item) {
      if (item.broken) {
        return false;
      }
      if (item.power > 0) {
        return true;
      }
      if (phoenixUp && item.ability !== "phoenix" && !item.revived) {
        item.power = item.revivePower || item.basePower;
        item.basePower = item.power;
        item.revived = true;
        return true;
      }
      returnUnits(defender, item.unitIds);
      return false;
    });
    if (charge.ability === "treant" && total > 0) {
      defender.roots = true;
    }
    if (charge.ability === "dragon") {
      defender.acid = 1;
    }
    defender.walls = defender.walls.filter(function (wall) { return wall.hp > 0; });
    returnUnits(attacker, charge.unitIds);
    attacker.charges = attacker.charges.filter(function (item) { return item !== charge; });
    resolveBoard(attacker, attackerName);
    resolveBoard(defender, defenderName);
    u = total;
    return u;
  }

  async function resolveSideVolley(sideName) {
    var attacker = sideName === "player" ? state.player : state.enemy;
    var defender = sideName === "player" ? state.enemy : state.player;
    var defenderName = sideName === "player" ? "enemy" : "player";
    var firing;
    var i;
    attacker.charges.forEach(function (charge) {
      if (charge.frozen > 0) {
        charge.frozen -= 1;
        return;
      }
      charge.timer -= 1;
    });
    render();
    await wait(220);
    firing = attacker.charges.filter(function (charge) { return charge.timer <= 0 && !(charge.frozen > 0); }).slice();
    if (firing.some(function (charge) { return charge.ability === "nightmare"; })) {
      attacker.charges.forEach(function (charge) {
        if (charge.ability === "nightmare" && firing.indexOf(charge) === -1 && !(charge.frozen > 0)) {
          firing.push(charge);
        }
      });
    }
    if (defender.portal) {
      defender.portal = false;
      firing = defender.charges.filter(function (charge) { return charge.timer <= 0; }).slice();
      attacker = defender;
      defender = sideName === "player" ? state.player : state.enemy;
      defenderName = sideName;
      sideName = sideName === "player" ? "enemy" : "player";
    }
    for (i = 0; i < firing.length; i++) {
      if (attacker.charges.indexOf(firing[i]) === -1) {
        continue;
      }
      setBanner((sideName === "player" ? "Ваш строй" : "Враг") + " бьёт колонку, сила " + firing[i].power, "");
      state.attackPoseIds = firing[i].unitIds.slice();
      render();
      await wait(280);
      state.attackPoseIds = null;
      applyStrike(attacker, defender, sideName, defenderName, firing[i]);
      render();
      await wait(180);
      if (battleOver()) {
        return;
      }
    }
  }

  function afterPlayerAction() {
    resolveBoard(state.player, "player");
    render();
    if (state.stepsLeft <= 0) {
      hintEl.textContent = "Действия кончились. Подтвердите конец хода.";
    } else {
      hintEl.textContent = "Задний отряд колонки ставится в конец другой. Удаление отряда или стены стоит действие.";
    }
  }

  function playerCanAct() {
    return state && state.turn === "player" && !busy && !battleOver() && state.stepsLeft > 0;
  }

  function placeAtEnd(side, sideName, unit, col) {
    var size = unitSize(unit);
    var r;
    if (sideName === "player") {
      for (r = ROWS - size.h; r >= 0; r--) {
        if (canPlace(side, unit, r, col, unit.id)) {
          unit.r = r;
          unit.c = col;
          return true;
        }
      }
    } else {
      for (r = 0; r <= ROWS - size.h; r++) {
        if (canPlace(side, unit, r, col, unit.id)) {
          unit.r = r;
          unit.c = col;
          return true;
        }
      }
    }
    return false;
  }

  function tryMoveRear(col) {
    var unit = state.player.grid[selected.r][selected.c];
    var rear = rearUnit(state.player, "player", selected.c);
    var or;
    var oc;
    if (!unit || unit !== rear || lockedUnit(state.player, unit)) {
      hintEl.textContent = "Двигать можно только задний отряд колонки.";
      return false;
    }
    if (col === unit.c) {
      return false;
    }
    or = unit.r;
    oc = unit.c;
    clearUnit(state.player, unit);
    if (!placeAtEnd(state.player, "player", unit, col)) {
      unit.r = or;
      unit.c = oc;
      writeUnit(state.player, unit);
      hintEl.textContent = "В этой колонке нет места в конце.";
      return false;
    }
    writeUnit(state.player, unit);
    selected = null;
    state.stepsLeft -= 1;
    state.movePoseId = unit.id;
    afterPlayerAction();
    state.movePoseId = null;
    return true;
  }

  function tryDeleteAt(r, c) {
    var unit;
    var wall;
    var before;
    var chains;
    if (!playerCanAct()) {
      return false;
    }
    unit = state.player.grid[r][c];
    wall = wallAt(state.player, r, c);
    if (unit && lockedUnit(state.player, unit)) {
      hintEl.textContent = "Заряжающийся строй нельзя передвинуть или отменить.";
      return false;
    }
    if (!unit && !wall) {
      return false;
    }
    before = formationKeys(state.player);
    if (unit) {
      state.player.units = state.player.units.filter(function (item) { return item.id !== unit.id; });
      pushReserve(state.player, unit);
    } else {
      wall.hp = 0;
      state.player.walls = state.player.walls.filter(function (item) { return item.hp > 0; });
    }
    resolveBoard(state.player, "player");
    chains = newFormationCount(before, formationKeys(state.player));
    state.stepsLeft -= 1;
    state.stepsLeft += chains;
    selected = null;
    afterPlayerAction();
    if (chains) {
      setBanner("Цепочка: возвращено действий " + chains, "combo");
    }
    return true;
  }

  function placeReserveUnit(side, token) {
    var faction = factionOf(side);
    var unit;
    var r;
    var c;
    var spots = [];
    if (token.kind === "core") {
      unit = makeUnit(side, "core", Math.floor(Math.random() * faction.cores.length));
    } else {
      unit = makeUnit(side, token.kind, token.color);
    }
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        if (canPlace(side, unit, r, c)) {
          spots.push({ r: r, c: c });
        }
      }
    }
    if (!spots.length) {
      return false;
    }
    r = Math.floor(Math.random() * spots.length);
    unit.r = spots[r].r;
    unit.c = spots[r].c;
    side.units.push(unit);
    writeUnit(side, unit);
    return true;
  }

  function fillReserve(side, sideName) {
    var placed = 0;
    var i;
    var left = [];
    rebuildGrid(side);
    for (i = side.reserve.length - 1; i > 0; i--) {
      placed = Math.floor(Math.random() * (i + 1));
      left = side.reserve[i];
      side.reserve[i] = side.reserve[placed];
      side.reserve[placed] = left;
    }
    left = [];
    placed = 0;
    for (i = 0; i < side.reserve.length; i++) {
      if (placeReserveUnit(side, side.reserve[i])) {
        placed += 1;
      } else {
        left.push(side.reserve[i]);
      }
    }
    side.reserve = left;
    resolveBoard(side, sideName);
    return placed;
  }

  function tryReinforce() {
    var free;
    if (!state || state.turn !== "player" || busy || battleOver()) {
      return;
    }
    if (state.stepsLeft <= 0) {
      return;
    }
    if (reserveSize(state.player) <= 0) {
      hintEl.textContent = "В резерве нет отрядов.";
      return;
    }
    free = fillReserve(state.player, "player");
    if (!free) {
      hintEl.textContent = "На поле нет места для резерва.";
      return;
    }
    state.stepsLeft -= 1;
    afterPlayerAction();
    setBanner("Резерв заполнил поле", "");
  }

  function boardScore(side) {
    return side.charges.length * 4 + side.walls.length;
  }

  function snapshotSide(side) {
    return {
      units: side.units.map(function (unit) {
        return { id: unit.id, kind: unit.kind, color: unit.color, unitId: unit.unitId, name: unit.name, ability: unit.ability, power: unit.power, tough: unit.tough, hp: unit.hp, charge: unit.charge, r: unit.r, c: unit.c };
      }),
      walls: side.walls.map(function (wall) {
        return { row: wall.row, col: wall.col, color: wall.color, hp: wall.hp, maxHp: wall.maxHp, merged: wall.merged };
      }),
      charges: side.charges.map(function (charge) {
        return JSON.parse(JSON.stringify(charge));
      }),
      reserve: side.reserve.slice()
    };
  }

  function restoreSide(side, snap) {
    side.units = snap.units.map(function (unit) {
      return { id: unit.id, kind: unit.kind, color: unit.color, unitId: unit.unitId, name: unit.name, ability: unit.ability, power: unit.power, tough: unit.tough, hp: unit.hp, charge: unit.charge, r: unit.r, c: unit.c };
    });
    side.walls = snap.walls.map(function (wall) {
      return { row: wall.row, col: wall.col, color: wall.color, hp: wall.hp, maxHp: wall.maxHp, merged: wall.merged };
    });
    side.charges = snap.charges.map(function (charge) {
      return JSON.parse(JSON.stringify(charge));
    });
    side.reserve = snap.reserve.slice();
    rebuildGrid(side);
  }

  function enemyMove(fromCol, destCol) {
    var unit = rearUnit(state.enemy, "enemy", fromCol);
    var or;
    var oc;
    if (!unit || lockedUnit(state.enemy, unit) || fromCol === destCol) {
      return false;
    }
    or = unit.r;
    oc = unit.c;
    clearUnit(state.enemy, unit);
    if (!placeAtEnd(state.enemy, "enemy", unit, destCol)) {
      unit.r = or;
      unit.c = oc;
      writeUnit(state.enemy, unit);
      return false;
    }
    writeUnit(state.enemy, unit);
    state.movePoseId = unit.id;
    resolveBoard(state.enemy, "enemy");
    return true;
  }

  function enemyDelete(r, c) {
    var unit = state.enemy.grid[r][c];
    var wall = wallAt(state.enemy, r, c);
    var before;
    var chains;
    if (unit && lockedUnit(state.enemy, unit)) {
      return false;
    }
    if (!unit && !wall) {
      return false;
    }
    before = formationKeys(state.enemy);
    if (unit) {
      state.enemy.units = state.enemy.units.filter(function (item) { return item.id !== unit.id; });
      pushReserve(state.enemy, unit);
    } else {
      wall.hp = 0;
      state.enemy.walls = state.enemy.walls.filter(function (item) { return item.hp > 0; });
    }
    resolveBoard(state.enemy, "enemy");
    chains = newFormationCount(before, formationKeys(state.enemy));
    state.enemySteps += chains;
    return true;
  }

  /* Бот тратит действия: собирает строй или стену, иначе удаляет, переставляет и призывает резерв. */
  async function enemyAct() {
    var step;
    var best;
    var col;
    var dest;
    var r;
    var c;
    var snap;
    var score;
    var moved;
    var snapSteps;
    state.enemySteps = STEPS_PER_TURN;
    for (step = 0; step < 8 && state.enemySteps > 0; step++) {
      best = null;
      snapSteps = state.enemySteps;
      for (col = 0; col < COLS; col++) {
        for (dest = 0; dest < COLS; dest++) {
          if (col === dest) {
            continue;
          }
          snap = snapshotSide(state.enemy);
          if (!enemyMove(col, dest)) {
            restoreSide(state.enemy, snap);
            continue;
          }
          score = boardScore(state.enemy);
          restoreSide(state.enemy, snap);
          if (!best || score > best.score) {
            best = { kind: "move", col: col, dest: dest, score: score };
          }
        }
      }
      for (r = 0; r < ROWS; r++) {
        for (c = 0; c < COLS; c++) {
          snap = snapshotSide(state.enemy);
          if (!enemyDelete(r, c)) {
            restoreSide(state.enemy, snap);
            state.enemySteps = snapSteps;
            continue;
          }
          score = boardScore(state.enemy);
          restoreSide(state.enemy, snap);
          state.enemySteps = snapSteps;
          if (!best || score > best.score) {
            best = { kind: "delete", r: r, c: c, score: score };
          }
        }
      }
      moved = false;
      if (best && best.score > boardScore(state.enemy)) {
        if (best.kind === "move") {
          moved = enemyMove(best.col, best.dest);
        } else {
          moved = enemyDelete(best.r, best.c);
        }
      } else if (reserveSize(state.enemy) > 0) {
        moved = fillReserve(state.enemy, "enemy") > 0;
      } else if (best) {
        if (best.kind === "move") {
          moved = enemyMove(best.col, best.dest);
        } else {
          moved = enemyDelete(best.r, best.c);
        }
      }
      if (!moved) {
        break;
      }
      state.enemySteps -= 1;
      render();
      state.movePoseId = null;
      await wait(180);
    }
  }

  function restoreSylvan(side) {
    if (!factionOf(side).wallRestore) {
      return;
    }
    side.walls.forEach(function (wall) {
      wall.hp = Math.min(wall.maxHp, wall.hp + factionOf(side).wallRestore);
    });
  }

  async function beginSideTurn(sideName) {
    busy = true;
    selected = null;
    state.turn = sideName;
    restoreSylvan(sideName === "player" ? state.player : state.enemy);
    if ((sideName === "player" ? state.player : state.enemy).acid > 0) {
      (sideName === "player" ? state.player : state.enemy).acid -= 1;
    }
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
    setBanner("Ваш ход", "");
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
    var unit;
    var wall;
    if (pressDelete) {
      pressDelete = false;
      return;
    }
    if (!btn || !state || busy || battleOver() || state.turn !== "player") {
      return;
    }
    pos = { r: Number(btn.getAttribute("data-r")), c: Number(btn.getAttribute("data-c")) };
    unit = state.player.grid[pos.r][pos.c];
    wall = wallAt(state.player, pos.r, pos.c);
    if (state.stepsLeft <= 0) {
      hintEl.textContent = "Действия кончились. Подтвердите конец хода.";
      return;
    }
    if (selected && selected.mode === "move" && selected.c !== pos.c) {
      tryMoveRear(pos.c);
      return;
    }
    if (unit && unit === rearUnit(state.player, "player", pos.c) && !lockedUnit(state.player, unit)) {
      selected = { r: unit.r, c: unit.c, mode: "move" };
      hintEl.textContent = "Задний отряд выбран. Нажмите другую колонку.";
      render();
      return;
    }
    if (unit || wall) {
      selected = { r: pos.r, c: pos.c, mode: "delete", wall: !unit };
      hintEl.textContent = "Можно удалить кнопкой, удержанием или правой кнопкой.";
      render();
      return;
    }
    selected = null;
    render();
  }

  function cellFromEvent(event) {
    var btn = event.target.closest(".cell");
    if (!btn) {
      return null;
    }
    return { r: Number(btn.getAttribute("data-r")), c: Number(btn.getAttribute("data-c")) };
  }

  function onPlayerContext(event) {
    var pos = cellFromEvent(event);
    event.preventDefault();
    if (pos) {
      tryDeleteAt(pos.r, pos.c);
    }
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

  /* Обучение закрывает обычный старт: выбор фракции и бой. Повторное открытие партию не сбрасывает. */
  function showTutorial(replay) {
    tutorialBtn.textContent = replay ? "Понятно" : "Играть";
    tutorialOverlay.classList.remove("hidden");
  }

  function hideTutorial() {
    tutorialOverlay.classList.add("hidden");
    if (!tutorialPassed) {
      tutorialPassed = true;
      showFactions();
    }
  }

  function showFactions() {
    var ids = Object.keys(FACTIONS);
    factionList.innerHTML = "";
    ids.forEach(function (id) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = FACTIONS[id].name;
      btn.addEventListener("click", function () {
        playerFaction = id;
        factionOverlay.classList.add("hidden");
        startBattle();
      });
      factionList.appendChild(btn);
    });
    factionOverlay.classList.remove("hidden");
  }

  function startBattle() {
    var enemyIds = Object.keys(FACTIONS);
    var enemyFaction = enemyIds[Math.floor(Math.random() * enemyIds.length)];
    state = {
      player: makeSide("player", playerFaction),
      enemy: makeSide("enemy", enemyFaction),
      stepsLeft: STEPS_PER_TURN,
      enemySteps: STEPS_PER_TURN,
      turn: "player"
    };
    rosterEl.textContent = FACTIONS[playerFaction].name + " против " + FACTIONS[enemyFaction].name + ". На отряде стойкость, у строя сила.";
    selected = null;
    busy = false;
    overlayEl.classList.add("hidden");
    setBanner("Соберите колонну из трёх", "");
    hintEl.textContent = "Задний отряд колонки ставится в конец другой. Удаление отряда или стены стоит действие.";
    render();
  }

  window.FormationBeat = {
    snapshot: function () { return state; },
    factions: function () { return FACTIONS; },
    start: function (factionId) {
      playerFaction = factionId;
      factionOverlay.classList.add("hidden");
      startBattle();
    },
    load: function (playerSpec, enemySpec) {
      function loadSide(sideName, spec) {
        var i;
        var side = {
          grid: emptyGrid(),
          units: [],
          walls: spec.walls || [],
          charges: [],
          hp: spec.hp || HERO_HP,
          maxHp: spec.hp || HERO_HP,
          faction: spec.faction || playerFaction,
          reserve: []
        };
        if (typeof spec.reserve === "number") {
          for (i = 0; i < spec.reserve; i++) {
            side.reserve.push({ kind: "core", color: 0 });
          }
        } else if (spec.reserve && spec.reserve.length) {
          side.reserve = spec.reserve.slice();
        }
        (spec.units || []).forEach(function (item) {
          var unit = makeUnit(side, item.kind, item.color);
          unit.r = item.r;
          unit.c = item.c;
          if (item.hp) {
            unit.hp = item.hp;
          }
          side.units.push(unit);
        });
        resolveBoard(side, sideName);
        return side;
      }
      state.player = loadSide("player", playerSpec);
      state.enemy = loadSide("enemy", enemySpec);
      state.stepsLeft = STEPS_PER_TURN;
      state.turn = "player";
      busy = false;
      selected = null;
      overlayEl.classList.add("hidden");
      rosterEl.textContent = FACTIONS[state.player.faction].name + " против " + FACTIONS[state.enemy.faction].name + ". На отряде стойкость, у строя сила.";
      render();
    },
    stats: function () {
      return { cols: COLS, rows: ROWS, hp: HERO_HP, steps: STEPS_PER_TURN };
    }
  };

  playerBoardEl.addEventListener("click", onPlayerTap);
  playerBoardEl.addEventListener("contextmenu", onPlayerContext);
  playerBoardEl.addEventListener("pointerdown", onPointerDown);
  playerBoardEl.addEventListener("pointerup", clearPress);
  playerBoardEl.addEventListener("pointercancel", clearPress);
  deleteBtn.addEventListener("click", function () {
    if (selected) {
      tryDeleteAt(selected.r, selected.c);
    }
  });
  reinforceBtn.addEventListener("click", tryReinforce);
  endTurnBtn.addEventListener("click", function () {
    confirmEndTurn();
  });
  tutorialBtn.addEventListener("click", hideTutorial);
  tutorialOpenBtn.addEventListener("click", function () {
    showTutorial(true);
  });
  restartBtn.addEventListener("click", function () {
    overlayEl.classList.add("hidden");
    showFactions();
  });
  window.addEventListener("resize", function () {
    if (state) {
      render();
    }
  });

  showTutorial(false);
})();
