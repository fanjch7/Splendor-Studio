/* Read the rendered classic Splendor board. Safe to call after each DOM change. */
(() => {
  "use strict";
  const COLORS = "CSEROG";
  const MAIN = new Set(["take", "buy", "buy_hand", "blind", "reserve", "pass"]);
  const rowKeys = new WeakMap();
  const perDocument = new WeakMap();
  const publicFaces = new WeakMap();
  const clean = s => String(s || "").replace(/[\u200b-\u200d]/g, "").replace(/\s+/g, " ").trim();
  const text = e => clean(e?.innerText);
  const list = (e, selector) => Array.from(e?.querySelectorAll(selector) || []);
  const shown = e => e && !e.hidden && e.getClientRects().length > 0 &&
    e.ownerDocument.defaultView.getComputedStyle(e).visibility === "visible";
  const visible = (e, selector) => list(e, selector).filter(shown);
  const sum = ns => ns.reduce((a, b) => a + b, 0);
  const requireValue = (value, message) => { if (!value) throw Error(message); return value; };
  const numericID = s => /^\d{1,20}$/.test(s || "");
  function gameRoute(href, table, inner=false) {
    let u;
    try { u = new URL(href); } catch { return false; }
    return numericID(table) && u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      /(^|\.)boardgamearena\.com$/i.test(u.hostname) &&
      (/^\/(?:\d+\/)?splendor\/?$/.test(u.pathname) || !inner && /^\/tableview\/?$/.test(u.pathname)) &&
      u.searchParams.getAll('table').length === 1 && u.searchParams.get('table') === table &&
      ![...u.searchParams.keys(), u.hash].some(s => /replay|archive|tutorial/i.test(s));
  }
  function boardDocument(outer) {
    const url = new URL(outer.URL), table = url.searchParams.get('table');
    if (!gameRoute(url.href, table)) return null;
    if (gameRoute(url.href, table, true)) return outer;
    const frames = list(outer, 'iframe[src]').filter(f =>
      gameRoute(f.src, table, true) && new URL(f.src).origin === url.origin);
    if (frames.length !== 1) return null;
    const doc = frames[0].contentDocument;
    return doc && gameRoute(doc.URL, table, true) && new URL(doc.URL).origin === url.origin ? doc : null;
  }
  const oneValue = (values, description) => {
    const unique = [...new Set(values.filter(x => x != null && x !== ""))];
    requireValue(unique.length <= 1, description + "有相互冲突的读数。");
    return unique[0] ?? null;
  };
  const classes = e => String(e?.className || "");
  function seatOf(e) {
    const panel = e?.closest('[id^="overall_player_board_"],[id^="player_board_"]');
    return panel?.id.match(/^(?:overall_)?player_board_(\d+)$/)?.[1] || null;
  }
  function profile(a) {
    if (!a?.href) return null;
    const url = new URL(a.href);
    const id = url.searchParams.get("id");
    return url.pathname.replace(/\/$/,"") === "/player" && numericID(id) ? id : null;
  }
  function meta(doc) {
    const url = new URL(doc.URL);
    const tables = [url.searchParams.get("table")].filter(numericID);
    const ref = doc.getElementById("table_ref_item_table_id");
    const refText = text(ref).match(/^(?:[^\d]*[#＃]\s*)?(\d+)$/);
    if (shown(ref) && refText) tables.push(refText[1]);
    const info = doc.getElementById("tableinfos");
    const infoText = shown(info) ? text(info) : "";
    const tableInfo = infoText.match(/(?:\btable\b|游戏桌|遊戲桌)\s*[#＃]\s*(\d+)/i);
    if (tableInfo) tables.push(tableInfo[1]);
    const viewerIDs = visible(doc, ".current-player-board").map(seatOf);
    const selfNames = [];
    for (const a of visible(doc, '#account_name a,#header_profile a,a[href*="player?id="]')) {
      if (a.closest("#account_name,#header_profile") || [text(a), a.title, a.getAttribute("aria-label"),
        ...visible(a,"img[alt]").map(img => img.alt)].some(s =>
          /^(view my profile|查看我的个人资料|查看我的個人資料)$/i.test(clean(s)))) viewerIDs.push(profile(a));
    }
    const self = doc.getElementById("current_player_name");
    if (shown(self) && text(self)) selfNames.push(text(self));
    const counter = doc.getElementById("move_nbr");
    const number = shown(counter) && text(counter).match(/^(?:(?:move|当前步数|當前步數)\s*)?[#＃]?\s*(\d+)$/i);
    const infoNumber = infoText.match(/(?:\bmove\b|当前步数|當前步數|行动|行動)\s*[#＃]?\s*(\d+)/i);
    return {table:oneValue(tables, "桌号"), viewer:oneValue(viewerIDs, "我的席位"), selfNames,
      bga_move:oneValue([number ? +number[1] : null, infoNumber ? +infoNumber[1] : null], "BGA 步数")};
  }
  function color(e) {
    const code = classes(e).match(/\b(?:spl_)?type_([CSEROG])\b/);
    return code ? COLORS.indexOf(code[1]) : -1;
  }
  function count(e, blankZero=false, blankValue=0) {
    requireValue(e, "缺少公开计数器。");
    // BGA can indicate zero with an empty sprite/pile. An unrelated hidden
    // number is never evidence about this counter.
    if (!shown(e)) {
      requireValue(blankZero && e.classList.contains("spl_depleted"), "公开计数器尚未显示。");
      return 0;
    }
    for (const badge of [e, ...visible(e,'[class*="spl_number_"]')]) {
      const m = classes(badge).match(/\bspl_number_(\d+)\b/);
      if (m) return +m[1];
    }
    const value = text(e);
    if (/^\d+$/.test(value)) return +value;
    if (blankZero && !value) return blankValue;
    throw Error("无法识别计数器 " + e.id);
  }
  function trayAmounts(tray) {
    const amounts = Array(6).fill(0);
    const selector = '[class*="type_"]';
    for (const chip of visible(tray,selector)) {
      if (tray.contains(chip.parentElement?.closest(selector))) continue;
      const c = color(chip);
      requireValue(c >= 0, "选筹区出现未知颜色。");
      amounts[c] += count(chip,true,1);
    }
    return amounts;
  }
  function vector(e, selector, size, full=false) {
    const values = Array(size).fill(0), seen = new Set();
    for (const n of list(e, selector)) {
      if (!shown(n) && !(full && n.classList.contains("spl_depleted"))) continue;
      const c = color(n);
      requireValue(c >= 0 && c < size && !seen.has(c), "颜色栏缺失或重复。");
      seen.add(c);
      values[c] = count(n, full);
    }
    requireValue(full ? seen.size === size : sum(values) > 0, "公开的成本或资源栏不完整。");
    return values;
  }
  // BGA IDs for publicly pictured development cards. Codes are bonus, points,
  // then C/S/E/R/O printed costs. Unknown IDs require a rendered face.
  const ARCHIVED = ("0031001 0002002 0003000 0000021 0002201 0001211 0100400 0001111 " +
    "1010002 1010121 1010111 1010220 1001310 1100040 1000202 1000003 " +
    "2100004 2002020 2000030 2013100 2011012 2021000 2001022 2011011 " +
    "3020102 3010013 3002100 3020020 3021101 3140000 3011101 3030000 " +
    "4104000 4022010 4000131 4000300 4012110 4011110 4020200 4000210 " +
    "- 0123030 0200142 - 0200053 0360000 1102303 1102230 1253000 1220014 " +
    "1205000 1306000 2300600 2200500 2205300 2242001 2130230 2123002 " +
    "3103023 3120023 3214200 3230005 3200005 3300060 4132200 4130302 " +
    "4201420 4250000 4200530 4300006 0400007 0430036 0303353 0530007 " +
    "1463003 1573000 1470000 1330335 2407000 2436300 2353033 2507300 " +
    "3500730 3403630 3400700 3335303 4400070 4400363 4500073 4333530").split(" ");
  const ARCHIVED_NOBLES = {2:"04400",3:"44000",4:"40004",5:"00044",6:"33003",8:"30033",9:"03330",
    10:"33300",11:"03303",12:"40040"};
  // From public award logs and removed tiles.
  const NOBLE_NAMES = {"mariam uz zamani":3, "askia muhammad i":9};
  // Development-card log sprites use a different atlas from coin sprites.
  const LOG_BONUS = {E:0,C:1,R:2,O:3,S:4};
  function nobleCost(id) {
    return Object.hasOwn(ARCHIVED_NOBLES,id) ? Array.from(ARCHIVED_NOBLES[id], Number) : null;
  }
  const tierOf = i => i >= 1 && i <= 90 ? (i <= 40 ? 1 : i <= 70 ? 2 : 3) : null;
  function archivedFace(id) {
    if (!tierOf(id) || ARCHIVED[id-1] === "-") return null;
    const [bonus, points, ...cost] = Array.from(ARCHIVED[id-1], Number);
    return {tier:tierOf(id), bonus, points, cost, bga_id:id};
  }
  // Two printed faces are known from the classic set, but their BGA IDs
  // are unverified. Include them in ambiguity checks without assigning IDs.
  const classicFaces = Array.from({length:90}, (_,i) => archivedFace(i+1)).filter(Boolean).concat([
    {tier:2, bonus:0, points:1, cost:[0,0,3,2,2]},
    {tier:2, bonus:0, points:2, cost:[0,0,0,5,0]},
  ]);
  function printedFace(e, tier, id) {
    requireValue(shown(e) && !e.closest(".spl_hidden,[class*='spl_back_']"), "牌面未公开。");
    if (id == null) id = Number(e.id.match(/^card_(\d+)$/)?.[1]) || null;
    tier = tier || tierOf(id);
    requireValue(tier >= 1 && tier <= 3 && (!id || tier === tierOf(id)), "无法确认卡牌层级。");
    if (!visible(e, ".spl_cardcost").length && id) {
      return requireValue(archivedFace(id), "尚无这张公开牌的印刷成本。");
    }
    const bonus = color(e), vp = visible(e, ".spl_cardheader_vp")[0];
    requireValue(bonus >= 0 && bonus < 5, "无法确认卡牌折扣颜色。");
    const face = {tier, bonus, points:vp ? count(vp, true) : 0, cost:vector(e, ".spl_cardcost", 5)};
    if (id) face.bga_id = id;
    return face;
  }
  const returnWords = /归还|歸還|丢弃|丟棄|退[回还還币幣掉]|退\s*(?:[0-3一二两兩三]\s*[枚个個颗顆]|筹码|籌碼|宝石|寶石)|返[还還]|弃[掉还置]|棄[掉還置]|放回|交回|\bdiscard\w*\b|\breturn\w*\b.*(?:gem|token|chip)|\b(?:gem|token|chip)s?\b.*\breturn\b|give back/i;
  function returnCount(title) {
    const remaining = title.match(/(?:还需|還需|剩余|剩餘|still (?:need|must))(.+)$/i);
    const match = (remaining?.[1] || title).match(/(?<![\d十])(?:[0-3零一二两兩三]|\b(?:zero|one|two|three)\b)\s*(?:[个個枚颗顆粒]|(?:gems?|tokens?|chips?)\b)/i);
    if (!match) return null;
    const word = match[0].match(/^[0-3零一二两兩三]|^[a-z]+/i)[0].toLowerCase();
    return ({零:0, 一:1, 二:2, 两:2, 兩:2, 三:3, zero:0, one:1, two:2, three:3})[word] ?? Number(word);
  }
  function logKind(detail) {
    if (/(?:购买|購買).*(?:手中|手牌|保留)|(?:buy|buys|bought|purchas\w*).*(?:hand|reserv)/i.test(detail)) return "buy_hand";
    if (/购买|購買|\b(?:buy|buys|bought|purchas\w*)\b/i.test(detail)) return "buy";
    if (/(?:保留|预留|預留).*(?:牌堆|牌库|牌庫|面朝下|背面朝上|暗牌)|(?:牌堆|牌库|牌庫).*(?:保留|预留|預留)|reserv\w*.*(?:deck|pile|face.down|from the top|blind|non[ -]?visible|not visible|hidden card)|(?:deck|draw pile).*reserv/i.test(detail)) return "blind";
    if (/保留|预留|預留|\breserv(?:e[sd]?|ing)\b/i.test(detail) &&
        /正面朝上|明牌|面朝上|face[ -]up|visible|from the market/i.test(detail)) return "reserve";
    if (/贵族.{0,3}(?:来访|拜访)|貴族.{0,3}(?:來訪|拜訪)|(?:visit|attract|gain|receiv|claim|choos|select|welcom)\w*.*noble|noble.*visit|(?:receives? (?:a|the) visit|is visited by)/i.test(detail)) return "noble";
    if (returnWords.test(detail) || /\breturns?\b/i.test(detail)) return "discard";
    if (/无法行动|無法行動|跳过回合|跳過回合|\b(?:pass|skip)\w*\b/i.test(detail)) return "pass";
    if (/拿取|拿了|取走|\b(?:take|takes|took)\b/i.test(detail)) return "take";
    return null;
  }
  function logTier(message) {
    const dots = message.match(/[◯○]+/);
    if (dots && dots[0].length <= 3) return dots[0].length;
    const digit = message.match(/(?:\b(?:level|tier)\b|(?:等级|等級|层级|層級))\s*[#:]?\s*([123])\b/i);
    return digit ? +digit[1] : null;
  }
  function speaker(message, players, viewer) {
    const tokens = players.map(p => [p.name, p.id]).concat([["You", viewer], ["你", viewer], ["您", viewer]]);
    for (const [name, id] of tokens.sort((a,b) => b[0].length-a[0].length)) {
      if (!message.toLowerCase().startsWith(name.toLowerCase())) continue;
      const tail = message.slice(name.length);
      if (/^[a-z0-9_]/i.test(tail) && /[a-z0-9_]$/i.test(name)) continue;
      return [id, clean(tail)];
    }
    return [null, message];
  }
  const MOVE = /(?:\bmove\b|\baction\b|行动|行動|步数|步數)\s*[#＃]?\s*(\d+)/i;
  function displayedMove(e) {
    const n = (e.getAttribute("data-move") || e.getAttribute("data-move-id") ||
      classes(e).match(/\b(?:move|movelog)_(\d+)\b/)?.[1]);
    if (numericID(n)) return +n;
    const header = visible(e, ".move_nbr,.move-number,.log_move,.smalltext")[0];
    const match = text(header).match(MOVE);
    return match ? +match[1] : null;
  }
  function publicLinkID(row, kind) {
    if (!["reserve", "buy", "buy_hand"].includes(kind)) return null;
    const links = visible(row, ".spl_notif-inner-tooltip[data-id]").filter(e =>
      !e.closest(".spl_hidden,[class*='spl_back_']") &&
      /(?:card|发展卡|發展卡|卡牌)/i.test(text(e)));
    if (links.length === 1) {
      const raw = links[0].getAttribute("data-id");
      if (numericID(raw) && tierOf(+raw)) return +raw;
    }
    return null;
  }
  function logFace(row, kind, tier, id, known) {
    if (!["reserve", "buy", "buy_hand"].includes(kind)) return null;
    const face = id && (known.get(id) || archivedFace(id));
    if (face && (!tier || face.tier === tier)) return face;
    const graphics = visible(row, ".spl_coloreditem,.spl_card").filter(e =>
      !e.closest(".spl_hidden,[class*='spl_back_']") && (e.id.match(/^card_\d+$/) || visible(e, ".spl_cardcost").length));
    if (graphics.length === 1) {
      try { return printedFace(graphics[0], tier); } catch { return null; }
    }
    return null;
  }
  function logsOf(doc, players, viewer, known) {
    const panel = doc.getElementById("logs") || doc.getElementById("gamelogs");
    if (!panel) return [];
    let grouped = null;
    const raw = [];
    for (const el of visible(panel, '.smalltext,.gamelogreview,.log')) {
      if (el.matches(".smalltext")) {
        if (!el.closest(".log,.gamelogreview")) {
          const m = text(el).match(MOVE);
          if (m) grouped = +m[1];
        }
        continue;
      }
      if (el.parentElement?.closest(".log,.gamelogreview") || el.matches('[class*="chat"]')) continue;
      const content = visible(el, ".logtext,.log_text,.logcontent,.roundedbox")[0] || el;
      let message = text(content).replace(/^\[?\d{1,2}:\d\d(?::\d\d)?\]?\s*/, "");
      const name = text(visible(content,".playername")[0]);
      const offset = name ? message.indexOf(name) : -1;
      if (offset > 0 && !speaker(message, players, viewer)[0]) message = message.slice(offset);
      const coinCodes = visible(content, ".spl_log_coin").filter(e => !e.parentElement?.closest(".spl_log_coin")).flatMap(e => {
        const code = classes(e).match(/\bicon_([CSEROG])\b/)?.[1];
        if (!code) return [];
        const badge = [e, ...visible(e,'[class*="spl_number_"]')].find(n => /\bspl_number_\d+\b/.test(classes(n)));
        const quantity = badge ? count(badge) : /^\d+$/.test(text(e)) ? Number(text(e)) : 1;
        requireValue(quantity >= 1 && quantity <= 7, "棋谱中的筹码数量无法核实。");
        return Array(quantity).fill(code);
      });
      const suffix = /\s+([CSEROG](?:\s*[CSEROG])*)[.。]?$/;
      const plainCoins = message.match(suffix)?.[1].replace(/\s/g,"");
      if (coinCodes.length) {
        if (plainCoins) message = message.replace(suffix,"");
        message += " " + coinCodes.join("");
      } else if (plainCoins) message = message.replace(suffix," " + plainCoins);
      let [actor, detail] = speaker(message, players, viewer);
      let kind = logKind(detail);
      const receivesCoins = (coinCodes.length > 0 || !!plainCoins) && /^gets?\b/i.test(detail.trim());
      const givesCoins = coinCodes.length > 0 && /^gives?\b/i.test(detail.trim());
      if (!kind && receivesCoins) kind = "take";
      // Receiving a joker accompanies a reservation. It cannot be the take
      // action in classic Splendor, including when an earlier log is missing.
      if (kind === "take" && (coinCodes.join("") === "G" || plainCoins === "G")) kind = null;
      const system = /(?:game (?:begins|starts|ends|is (?:over|now finished))|end of (?:the )?game|游戏(?:开始|结束)|遊戲(?:開始|結束))/i.test(message);
      if (!message || (!kind && !(actor && (receivesCoins || givesCoins || /保留|预留|預留|拿取|花费|花費|声望|聲望|\b(?:reserv\w*|takes?|took|spend|spends|spent|pays?|prestige|points?)\b/i.test(detail))) && !system)) continue;
      const tier = logTier(detail);
      const parentGroup = el.parentElement?.closest("[data-move],[data-move-id]");
      const move = displayedMove(el) ?? (parentGroup ? displayedMove(parentGroup) : null) ?? grouped;
      const gem = visible(content, ".spl_log_gem").map(e => classes(e).match(/\bicon_([CSERO])\b/)?.[1]).filter(Boolean);
      const printed = detail.match(/(?:购买一张|購買一張|购买了手中的|購買了手中的)\s*([CSERO])\s*(?:卡|发展|發展)/);
      const bonus = printed ? COLORS.indexOf(printed[1]) : gem.length === 1 ? LOG_BONUS[gem[0]] ?? null : null;
      const plainPayment = detail.match(/^(?:花费|花費|spends?|spent|pays?|gives?)\s+([CSEROG](?:\s*[CSEROG])*)[.。]?$/i);
      const plainCodes = plainPayment?.[1] || '';
      const paid = coinCodes.length ? coinCodes : plainCodes === plainCodes.toUpperCase() ? Array.from(plainCodes.replace(/\s/g,'')) : [];
      const payment = paid.length && (plainPayment || givesCoins || /花费|花費|\b(?:spend|spends|spent|pays?)\b/i.test(detail)) ?
        Array.from(COLORS, c => paid.filter(s => s === c).length) : null;
      const points = detail.match(/(?:获得声望点数|獲得聲望點數)\s*(\d+)|(?:gain|earn|score)\w*\s+(\d+)\s+(?:prestige|point)/i);
      const stars = /声望|聲望|prestige|points?/i.test(detail) ? visible(content, ".fa-star").length : 0;
      const points_gain = points ? Number(points[1] || points[2]) : stars || null;
      if (!points && stars) message += " " + stars;
      // log_0/log_1 are presentation indexes recreated after a reload.
      const uid = el.getAttribute("data-notif-uid") || el.getAttribute("data-notification-id");
      const bga_id = publicLinkID(el, kind);
      let noble_cost = null;
      if (kind === "noble") {
        const label = visible(el,".spl_notif-inner-tooltip[data-id]").find(n => /noble|贵族|貴族/i.test(text(n)));
        const name = Object.keys(NOBLE_NAMES).find(n => detail.toLowerCase().endsWith(n));
        noble_cost = nobleCost(label?.getAttribute("data-id")) || (name ? nobleCost(NOBLE_NAMES[name]) : null);
      }
      raw.push({text:message, actor, kind:actor ? kind : null, bga_id, face:logFace(el, kind, tier, bga_id, known), tier, move,
        bonus, payment, noble_cost:actor ? noble_cost : null, points_gain,
        node:el, uid:uid && /^[\w.-]{1,100}$/.test(uid) ? uid : null});
    }
    // The in-game feed prepends notifications; the post-game review groups
    // them chronologically. Move numbers here come only from actual labels.
    if (panel.id === "logs") raw.reverse();
    raw.sort((a,b) => a.move != null && b.move != null ? a.move-b.move : 0);
    const byMove = new Map();
    for (const l of raw) if (l.move != null) {
      if (!byMove.has(l.move)) byMove.set(l.move,[]);
      byMove.get(l.move).push(l);
    }
    for (const [move, lines] of byMove) {
      // This BGA localization labels a mandatory discard as "spends". It is
      // distinguishable from payment when the preceding numbered move was the
      // same actor's take/reservation and this group has only a payment line.
      const prior = byMove.get(move-1) || [];
      if (lines.length === 1 && !lines[0].kind && lines[0].payment &&
          prior.some(l => ["take","reserve","blind"].includes(l.kind) && l.actor === lines[0].actor)) {
        lines[0].kind = "discard";
      }
    }
    const occurrences = new Map();
    const assigned = perDocument.get(doc) || new Map();
    perDocument.set(doc, assigned);
    for (const line of raw) {
      const basis = [line.move ?? "", line.actor || "", line.kind || "", line.text].join("|");
      const occurrence = (occurrences.get(basis) || 0) + 1;
      occurrences.set(basis, occurrence);
      let suffix = occurrence;
      if (line.move == null && !line.uid && !rowKeys.has(line.node)) {
        suffix = (assigned.get(basis) || 0) + 1;
        assigned.set(basis, suffix);
      }
      const key = line.uid ? "notif:" + line.uid : basis + "|" + suffix;
      line.key = rowKeys.get(line.node) || key;
      rowKeys.set(line.node,line.key);
      delete line.node;
      delete line.uid;
    }
    return raw;
  }
  function clockFromLogs(logs, move, phase) {
    if (!Number.isSafeInteger(move) || move < 1 || move > 2000 || !phase) return null;
    const groups = new Map();
    if (move > 1 && logs.length && logs.every(l => l.move == null)) {
      const runs = [];
      for (const line of logs.filter(l => l.actor)) {
        let group = runs[runs.length-1];
        if (!group || group.actor !== line.actor) {
          group = {actor:line.actor, kinds:[]};
          runs.push(group);
        }
        if (MAIN.has(line.kind)) group.kinds.push(line.kind);
      }
      // Every alternating group contains a distinct primary action. If that
      // lower bound exhausts the displayed number of moves since setup, no
      // turn, discard-only move or noble-selection move can be missing.
      if (runs.length === move-1 && runs.every(g => g.kinds.length === 1)) {
        return {first:runs[0].actor, turn:runs.length - Number(phase === "noble" || phase === "discard")};
      }
      return null;
    }
    for (const line of logs) {
      if (line.move == null) {
        if (line.kind) return null;
        continue;
      }
      if (!groups.has(line.move)) groups.set(line.move, []);
      groups.get(line.move).push(line);
    }
    const actors = [];
    let last = null;
    for (let n = 2; n <= move; n++) {
      const group = groups.get(n) || [];
      const main = group.filter(l => MAIN.has(l.kind));
      const continuation = group.filter(l => l.kind === "discard" || l.kind === "noble");
      if (main.length) {
        const actor = main[0].actor;
        if (!actor || actor === last || main.some(l => l.actor !== actor) ||
            new Set(main.filter(l => l.kind !== "take").map(l => l.kind)).size > 1) return null;
        actors.push(actor);
        last = actor;
      } else if (!continuation.length || continuation.some(l => l.actor !== last)) return null;
    }
    return {first:actors[0] || null, turn:actors.length - Number(phase === "noble" || phase === "discard")};
  }
  function finished(doc) {
    const heading = doc.getElementById("pagemaintitletext");
    return shown(heading) && /^(?:(?:the )?game (?:is (?:now )?(?:over|finished)|has ended|ended|over|results)|end of (?:the )?game|(?:游戏|遊戲|对局|對局)(?:已经|已經|已)?(?:结束|結束|结果|結果))\s*(?:$|[.!！。,，:：–—-])/i.test(text(heading));
  }
  function turnPrompt(doc, players, viewer) {
    const heading = doc.getElementById("pagemaintitletext");
    if (!shown(heading)) return {actor:null, phase:null};
    const title = text(heading);
    if (finished(doc)) {
      return {actor:null, phase:"end"};
    }
    const label = visible(heading, ".playername,.player-name")[0];
    const actor = speaker(text(label) || title, players, viewer)[0];
    let phase = null;
    if (returnWords.test(title)) phase = "discard";
    else if (/(?:choos|select)\w*.*noble|(?:选择|挑选|選擇|挑選).*贵族|(?:選擇|挑選).*貴族/i.test(title)) phase = "noble";
    else if (/must\s+play|must\s+(?:take|choose)\s+(?:an?\s+)?action|(?:必须|必須)\s*(?:采取|採取|执行|執行|选择|選擇)?\s*(?:一个|一個)?\s*(?:行动|行動)/i.test(title)) phase = "play";
    return {actor, phase};
  }
  function boardTurn(doc, names, viewer, table, move, accepted) {
    const prompt = turnPrompt(doc,names,viewer);
    if (prompt.phase === 'end') return prompt;
    const sameStep = Number.isSafeInteger(move) && accepted?.bga_move === move &&
      accepted.table === table && accepted.viewer === viewer;
    const active = selector => visible(doc,selector).some(el =>
      !el.closest('[hidden],[inert],[aria-disabled="true"],:disabled,.disabled,.bgabutton_disabled'));
    const play = active('#row_1 > .spl_card.canselect.canbuy,#row_2 > .spl_card.canselect.canbuy,' +
      '#row_3 > .spl_card.canselect.canbuy,#player_reserve > .spl_card.canselect.canbuy,' +
      '[id^="row_"] > .spl_card.canselect.canreserve,[id^="coinpile_contain_"] > .spl_coinpile.canselect');
    const noble = active('#noblesbar > .spl_noble.canselect');
    const payMenu = active('[id^="row_"] > .spl_card.selected,#player_reserve > .spl_card.selected');
    let discard = false;
    if (!payMenu && active('#spl_playerboard [id^="player_items_'+viewer+'_"].canselect')) {
      const board = doc.getElementById('player_board_'+viewer);
      const held = vector(board,'.spl_ressources > .spl_coinpile',6,true);
      discard = sum(held) > 10 || sameStep && accepted.actor === viewer && accepted.phase === 'discard';
    }
    const phases = [play && 'play',noble && 'noble',discard && 'discard'].filter(Boolean);
    if (phases.length > 1) return {actor:null,phase:null};
    if (sameStep && (!phases.length || accepted.actor === viewer && phases[0] === accepted.phase))
      return {actor:accepted.actor,phase:accepted.phase};
    if (!phases.length) return prompt;
    const phase = phases[0];
    // If the banner names the other seat, or the previous phase disagrees,
    // use the public move history to distinguish a stale banner from stale buttons.
    const known = publicFaces.get(doc);
    const clock = clockFromLogs(logsOf(doc,names,viewer,known?.table === table ? known.cards : new Map()),move,phase);
    const first = clock?.first || seatOf(doc.getElementById('spl_fptoken'));
    if (clock && names.some(p => p.id === first)) {
      if (clock.turn < 0 || (clock.turn % 2 === 0 ? first : names.find(p => p.id !== first).id) !== viewer)
        return {actor:null,phase:null};
    } else if (sameStep || prompt.actor && prompt.actor !== viewer) return {actor:null,phase:null};
    return {actor:viewer,phase};
  }
  function marketRow(doc, tier, remaining) {
    const row = requireValue(doc.getElementById("row_" + tier), "未找到第 " + tier + " 层市场。");
    const cards = visible(row, ":scope > .spl_coloreditem");
    requireValue(cards.length <= 4 && (remaining === 0 || cards.length === 4), "市场正在补牌或牌面尚未载入。");
    // CSS order can differ from insertion order on replacement. Preserve the
    // displayed left-to-right slots, including the usual compact depleted row.
    cards.sort((a,b) => {
      const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
      return Math.abs(x.top-y.top) > Math.min(x.height,y.height)/2 ? x.top-y.top : x.left-y.left;
    });
    const result = cards.map(e => printedFace(e, tier));
    while (result.length < 4) result.push(null);
    return result;
  }
  function handOf(doc, id, viewer) {
    if (id === viewer) {
      const reserve = requireValue(doc.getElementById("player_reserve"), "未找到我的保留区。");
      const cards = visible(reserve, ":scope > .spl_coloreditem:not(.spl_hidden)").map(e => {
        const face = printedFace(e);
        return {tier:face.tier, face, public:null};
      });
      const badge = doc.getElementById("spl_playerreserve_count");
      const total = shown(badge) && text(badge).match(/^(\d+)\s*\/\s*3$/);
      requireValue(!total || +total[1] === cards.length, "我的保留牌计数与已显示的牌面尚未一致。");
      return cards;
    }
    const area = requireValue(doc.getElementById("spl_hand_" + id), "未找到对手公开的保留牌背。");
    // Only inspect the tier class of each visible back. Never read its id,
    // descendants, title, data attributes or an opponent's private reserve.
    return visible(area, ":scope > .spl_hidden").map(back => {
      const m = classes(back).match(/\bspl_back_([123])\b/);
      requireValue(m, "无法辨认对手牌背的层级。");
      return {tier:+m[1], face:null, public:null};
    });
  }
  function playerAssets(doc, p, viewer) {
    const board = doc.getElementById("player_board_" + p.id);
    requireValue(board?.querySelector(".spl_ressources"), "缺少玩家资源区。");
    const tokens = vector(board, ".spl_ressources > .spl_coinpile", 6, true);
    const discounts = vector(board, ".spl_ressources > .spl_cardcount", 5, true);
    const owned = [];
    // Explicit purchased stacks only. Generic card searches in player panels
    // can cross into the reserve/hand.
    for (const pile of visible(board, ".spl_ressources > .spl_cardcount > .spl_bonus")) {
      for (const card of visible(pile, ".spl_coloreditem:not(.spl_hidden)")) owned.push(printedFace(card));
    }
    return {...p, tokens, discounts, owned, hand:handOf(doc,p.id,viewer)};
  }
  function nobleRows(doc, players, viewer, logs) {
    const table = requireValue(doc.getElementById("noblesbar"), "未找到贵族区。");
    const tiles = new Map();
    function record(cost, owner) {
      if (!cost) return;
      const key = cost.join(",");
      requireValue(!tiles.has(key) || tiles.get(key).owner === owner, "贵族正移入玩家区。");
      tiles.set(key, {cost, owner});
    }
    function add(e, owner) {
      const id = e.id.match(/^(?:mini)?noble_(\d+)$/)?.[1];
      record(visible(e, ".spl_noblecost").length ? vector(e, ".spl_noblecost",5) : nobleCost(id), owner);
    }
    for (const e of visible(table, ":scope > .spl_noble")) add(e, null);
    for (const p of players) {
      const regions = [doc.getElementById("player_board_" + p.id), doc.getElementById("overall_player_board_" + p.id)];
      if (p.id === viewer) regions.push(doc.getElementById("player_nobles"));
      for (const region of regions.filter(Boolean)) {
        for (const e of visible(region,".spl_noble").filter(n => !n.closest(".spl_hidden") &&
          (!n.closest(".spl_hand") || n.matches(".spl_hand > .spl_noble.spl_miniversion")))) {
          add(e, p.id);
        }
      }
    }
    for (const line of logs) if (line.kind === "noble" && line.actor) record(line.noble_cost, line.actor);
    return Array.from(tiles.values());
  }
  function completeTake(bank, gained) {
    if (gained[5] || gained.some((n,i) => n > bank[i])) return false;
    const size = sum(gained), doubled = gained.indexOf(2);
    if (doubled >= 0) return size === 2 && bank[doubled] >= 4;
    const available = bank.slice(0,5).filter(n => n > 0);
    return size > 0 && gained.every(n => n === 0 || n === 1) &&
      size === Math.min(3,available.length) && !(available.length === 1 && available[0] >= 4);
  }
  function acceptedTake(base, current) {
    // The player can select a return before the watcher samples the full post-take hand.
    if (!base || base.phase !== "play" || current.phase !== "discard" || base.bga_move == null ||
        current.bga_move !== base.bga_move + 1 || base.table !== current.table ||
        base.actor !== current.viewer || base.viewer !== current.viewer || current.actor !== current.viewer) return null;
    const rows = current.logs.filter(r => r.move === current.bga_move && r.kind === "take" && r.actor === current.viewer);
    const codes = rows.length === 1 && rows[0].text.match(/\s([CSERO]{1,3})$/)?.[1];
    if (!codes) return null;
    const gained = Array.from(COLORS, c => Array.from(codes).filter(v => v === c).length);
    if (!completeTake(base.bank,gained)) return null;
    const players = base.players.map(p => p.id === base.viewer ?
      {...p, tokens:p.tokens.map((n,i) => n + gained[i])} : p);
    return {...base, players, bank:base.bank.map((n,i) => n - gained[i]), phase:"discard",
      bga_move:current.bga_move, logs:current.logs, history_complete:current.history_complete, turn:current.turn};
  }
  function pendingTokens(base, current, heading, discard) {
    if (!base || current.bga_move == null || base.bga_move !== current.bga_move ||
        base.table !== current.table || base.viewer !== current.viewer || current.actor !== current.viewer ||
        base.phase !== current.phase || !["play", "discard"].includes(current.phase)) return null;
    const seat = current.players.findIndex(p => p.id === current.viewer);
    const before = base.players[seat].tokens;
    const mine = current.players[seat].tokens;
    const sign = current.phase === "discard" ? -1 : 1;
    const selected = before.map((n,i) => {
      const hand = sign * (mine[i] - n), bank = sign * (base.bank[i] - current.bank[i]);
      const returned = discard?.held ? n - discard.held[i] : 0;
      return Math.min(hand, bank, returned) < 0 ? -1 : Math.max(hand, bank, returned);
    });
    const count = sum(selected);
    if (selected.some(n => n < 0) || count < 1 || count > 3) return null;
    if (current.phase === "discard") {
      const left = returnCount(heading);
      const conserved = current.bank.every((n,i) => n === base.bank[i] + selected[i] && mine[i] === before[i] - selected[i]);
      if (!(left === sum(before) - 10 - count || conserved && count <= sum(before)-10) ||
          selected.some((n,i) => n > before[i])) return null;
    } else if (selected[5] || selected.some((n,i) => n > base.bank[i]) ||
               (selected.some(n => n > 1) && !(count === 2 && selected.some((n,i) => n === 2 && base.bank[i] >= 4)))) {
      return null;
    }
    // The public board, actor and log must still be exactly the accepted revision.
    const players = current.players.map((p,i) => i === seat ? {...p, tokens:before} : p);
    const actionable = logs => logs.filter(r => r.actor || r.kind || !/game (?:begins|starts)|游戏开始|遊戲開始/i.test(r.text));
    if (JSON.stringify({...current, players, bank:base.bank,logs:actionable(current.logs)}) !==
        JSON.stringify({...base,logs:actionable(base.logs)})) return null;
    return {table:base.table, move:base.bga_move, phase:base.phase, selected};
  }
  // The return prompt and public chip counters remain usable during a card/noble animation.
  function discardHand(doc, names, viewer, actor, heading, table, move, previous) {
    if (actor && actor !== viewer) return null;
    if (!actor && (!/^(?:[请請](?!等)|归还|歸還|退|返[还還]|(?:select|choose|return|discard|give back)\b)/i.test(heading) ||
        names.some(p => p.id !== viewer && heading.includes(p.name)))) return null;
    const tokens = id => vector(doc.getElementById("player_board_" + id), ".spl_ressources > .spl_coinpile", 6, true);
    const mine = tokens(viewer), theirs = tokens(names.find(p => p.id !== viewer).id);
    const inferred = Array.from(COLORS, (c,i) => (i === 5 ? 5 : 4) - theirs[i] - count(doc.getElementById("coinpile_" + c),true));
    if (sum(theirs) > 10 || sum(mine) > 13 || sum(inferred) > 13 ||
        mine.some((n,i) => n > (i === 5 ? 5 : 4) || inferred[i] < 0 || inferred[i] > (i === 5 ? 5 : 4))) return null;
    const stated = returnCount(heading);
    const agreed = mine.every((n,i) => n === inferred[i]);
    const base = previous?.phase === 'discard' && previous.table === table && previous.viewer === viewer &&
      previous.actor === viewer && move != null && previous.bga_move === move ?
      previous.players.find(p => p.id === viewer)?.tokens : null;
    if (!actor && !(agreed && sum(mine) > 10 || base)) return null;
    // When only one counter has refreshed, require the banner to independently
    // confirm the remaining total. Never combine disjoint partial animations.
    let held = mine;
    if (!agreed) {
      if (stated == null || !mine.every((n,i) => n <= inferred[i]) && !mine.every((n,i) => n >= inferred[i])) return null;
      held = sum(mine) < sum(inferred) ? mine : inferred;
      if (sum(held) !== 10 + stated) return null;
    } else if (stated != null && sum(mine) - 10 > stated) {
      // A selection tray can update while both inventory counters still show
      // the original hand. Its colour counts must explain the entire difference.
      const trays = visible(doc, '#selected_coins, #selectedcoins');
      if (trays.length !== 1) return null;
      const selected = trayAmounts(trays[0]);
      if (sum(selected) !== sum(mine) - 10 - stated || selected.some((n,i) => n > mine[i])) return null;
      held = mine.map((n,i) => n - selected[i]);
    }
    const remaining = sum(held) - 10;
    if (remaining < 0 || remaining > 3 || (remaining === 0 && stated !== 0 && !base) ||
        (stated != null && stated !== remaining &&
          !(base && agreed && stated === sum(base)-10 && held.every((n,i) => n <= base[i])))) return null;
    return {table, viewer, move, held};
  }
  function read(doc, options={}) {
    const diagnostics = [];
    let discard = null;
    try {
      const m = meta(doc), outer = options.meta || {};
      const table = requireValue(oneValue([m.table, outer.table], "桌号"), "请切到已打开的 Splendor 实桌。");
      requireValue(numericID(table), "桌号无效。");
      const bga_move = oneValue([m.bga_move, outer.bga_move], "BGA 步数");
      const panels = visible(doc, '[id^="player_score_"]').filter(n => /^player_score_\d+$/.test(n.id));
      requireValue(panels.length === 2, "需要两名玩家的经典版 Splendor 实桌。");
      const names = panels.map(e => {
        const id = e.id.slice("player_score_".length);
        const link = doc.getElementById("player_name_" + id)?.querySelector("a");
        const name = text(link);
        requireValue(shown(link) && name && (!profile(link) || profile(link) === id), "未能识别玩家名称和席位。");
        return {id, name, score:count(e)};
      });
      const self = [...(outer.selfNames || []), ...m.selfNames].map(n =>
        requireValue(names.find(p => p.name === n)?.id, "当前账号与两个席位均不匹配。"));
      const viewer = requireValue(oneValue([m.viewer, outer.viewer, ...self], "我的席位"), "未能识别当前账号的席位。");
      requireValue(names.some(p => p.id === viewer), "当前账户未坐在这张桌上。");
      const previous = options.accepted;
      let {phase, actor} = boardTurn(doc,names,viewer,table,bga_move,previous);
      const heading = text(doc.getElementById("pagemaintitletext"));
      // The warning precedes submission of a take. Discard is a later BGA step.
      if (shown(doc.getElementById("btn_send_confirm")) && phase !== "discard" &&
          (returnWords.test(heading) || previous?.table === table && previous.bga_move === bga_move &&
           previous.phase === "play" && previous.actor === viewer)) {
        return {ok:false, diagnostics:["正在确认超额取筹。"], snapshot:null, discard:null};
      }
      // Some clients replace the return instruction with a plain confirmation after the last click.
      const resumingDiscard = !phase && previous?.phase === "discard" && previous.table === table &&
        previous.viewer === viewer && previous.actor === viewer && bga_move != null && previous.bga_move === bga_move &&
        (actor === viewer || !actor && /^(?:[请請](?!等)|confirm\b)/i.test(heading)) &&
        /确认|確認|\bconfirm\b/i.test(heading);
      if (resumingDiscard) { phase = "discard"; actor = viewer; }
      if (phase === "discard") {
        try { discard = discardHand(doc, names, viewer, actor, heading, table, bga_move, previous); }
        catch { /* Incomplete counters cannot support an independent hint. */ }
        if (!actor && discard) actor = viewer;
        if (!discard && actor === viewer) discard = {table, viewer, move:bga_move, waiting:true};
      }
      if (options.onlyDiscard) return {discard};
      const picking = !phase && actor === viewer && previous?.phase === "play" &&
        previous.table === table && previous.viewer === viewer && previous.actor === viewer &&
        bga_move != null && previous.bga_move === bga_move &&
        /(?:拿取|选取|選取|选择|選擇|确认|確認).{0,16}(?:宝石|寶石|筹码|籌碼)|(?:take|select|choose|confirm)\b.{0,32}\b(?:gems?|chips?|tokens?|selection)\b/i.test(heading);
      if (picking) phase = "play";
      if (!phase || (!actor && phase !== "end")) {
        const heading = doc.getElementById("pagemaintitletext");
        const prompt = shown(heading) ? text(heading).slice(0, 100) : "";
        throw Error(prompt ? "暂未识别 BGA 的回合提示「" + prompt + "」。" : "正在等候 BGA 显示新回合提示。");
      }
      const deck_sizes = [1,2,3].map(t => count(doc.getElementById("drawpile_counter_" + t)));
      const market = [1,2,3].map(t => marketRow(doc,t,deck_sizes[t-1]));
      const bank = Array.from(COLORS, c => count(doc.getElementById("coinpile_" + c),true));
      const players = names.map(p => playerAssets(doc,p,viewer));
      let known = publicFaces.get(doc);
      if (!known || known.table !== table) {
        known = {table, cards:new Map()};
        publicFaces.set(doc, known);
      }
      for (const f of market.flat().concat(...players.map(p => p.owned))) {
        if (f?.bga_id) known.cards.set(f.bga_id,f);
      }
      const logs = logsOf(doc,names,viewer,known.cards);
      const nobles = nobleRows(doc, players, viewer, logs);
      const opening = bga_move === 1 && phase === "play" && deck_sizes.join() === "36,26,16" &&
        nobles.length === 3 && players.every(p => !p.score && !sum(p.tokens) && !sum(p.discounts) && !p.hand.length);
      const clock = clockFromLogs(logs, bga_move, phase);
      // Moving the very first chip makes the hand nonempty before BGA advances
      // the move counter. Keep the already observed opening clock for this draft.
      const openingDraft = bga_move === 1 && previous?.bga_move === 1 && phase === "play" &&
        previous.phase === phase && previous.turn === 0 && previous.history_complete &&
        previous.table === table && previous.viewer === viewer && previous.first_player === actor && actor === viewer;
      const token = doc.getElementById("spl_fptoken");
      const first = requireValue(oneValue([shown(token) ? seatOf(token) : null, clock?.first, opening || openingDraft ? actor : null], "先手席位"),
        "未找到先手标记或从开局起的行动记录。");
      requireValue(players.some(p => p.id === first), "先手标记没有对应玩家。");
      if (players[1].id === first) players.reverse();
      let turn = opening || openingDraft ? 0 : clock?.turn ?? null;
      if ((turn === 0 && !opening && !openingDraft && !clock?.first) || (turn != null && (turn < 0 ||
          (phase !== "end" && players[turn % 2]?.id !== actor)))) turn = null;
      const history_complete = opening || openingDraft || (turn != null && clock?.first === first);
      if (!history_complete) diagnostics.push("当前只取得页面已载入的公开行动记录。");
      if (bga_move == null) diagnostics.push("页面尚未显示 BGA 步数。");
      if (nobles.length !== 3) diagnostics.push("尚待补齐已获贵族的归属和成本。");
      const snapshot = {format:"splendor-live-v1", table, viewer, first_player:first,
        players, actor, turn, phase, bga_move, bank, deck_sizes, market, nobles, logs, history_complete};
      const committed = acceptedTake(previous, snapshot) || previous;
      const draft = pendingTokens(committed, snapshot, heading, discard);
      if (draft) return {ok:true, diagnostics, snapshot:committed, draft, discard};
      requireValue(!openingDraft || opening, "正在等待首手取筹和步数同步。");
      requireValue(!picking, "正在等待选筹数量和页面提示一致。");
      requireValue(bank.every((n,i) => n + players[0].tokens[i] + players[1].tokens[i] === (i === 5 ? 5 : 4)),
        "筹码仍在选择或移动，等待桌面稳定。");
      return {ok:true, diagnostics, snapshot, discard};
    } catch (error) {
      return {ok:false, diagnostics:[String(error.message || error)], snapshot:null, discard};
    }
  }
  function actionLogs(doc, base, move) {
    const known = publicFaces.get(doc);
    return logsOf(doc,base.players,base.viewer,known?.table === base.table ? known.cards : new Map())
      .filter(row => row.move === move+1 && row.actor === base.viewer);
  }
  // Diagnostic only. Even a complete log cannot prove there is no pending
  // discard or noble choice. Never feed this prediction into read()/execution.
  function recoveryClock(doc, base, move) {
    const known = publicFaces.get(doc);
    const rows = logsOf(doc,base.players,base.viewer,known?.table === base.table ? known.cards : new Map());
    if (rows.some(r => r.move > move || (r.kind && r.move == null))) return null;
    const clock = clockFromLogs(rows,move,'play');
    if (!clock || clock.first !== base.first_player || clock.turn < 0) return null;
    const actor = base.players[clock.turn % 2]?.id;
    const last = rows.filter(r => r.move === move && r.kind && r.actor);
    if (!actor || !last.length || last.some(r => r.actor === actor)) return null;
    return {actor,move};
  }
  const api = {read, meta, classicFaces, finished, printedFace, actionLogs, turnPrompt, boardTurn, recoveryClock, gameRoute, boardDocument,
    completeTake, trayAmounts, selectedTokenCount: chip => count(chip,true,1), stockTokenCount: chip => count(chip,true), tileCost: node =>
    visible(node, ".spl_noblecost").length ? vector(node, ".spl_noblecost", 5) :
      nobleCost(node.id.match(/^noble_(\d+)$/)?.[1])};
  if (typeof window !== "undefined") window.SplendorLive = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
