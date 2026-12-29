(() => {
  globalThis.watchStudioBoard = (publish) => {
    const table = new URL(location.href).searchParams.get('table');
    let accepted,
      prior = '',
      stable = '',
      timer;
    const ledger = new Map(),
      reservations = new Map();
    const identity = (c) => [c.tier, c.bonus, c.points, ...c.cost].join(',');
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const count = (p) => sum(p.discounts);
    const faces = (list) => new Map(list.filter(Boolean).map((c) => [identity(c), c]));
    const catalog = window.SplendorLive.classicFaces || [];
    const handSize = (p, tier) => p.hand.filter((h) => h.tier === tier).length;
    const cardPoints = (f, p) => p.score - 3 * f.nobles.filter((n) => n.owner === p.id).length;
    function matchesPayment(c, discounts, paid) {
      if (!paid) return true;
      const bill = c.cost.map((v, i) => Math.max(0, v - discounts[i]));
      return paid.every((v) => v >= 0) && sum(bill) === sum(paid) && bill.every((v, i) => paid[i] <= v);
    }
    // On a late start, replay only a complete sequence of purchases. A
    // payment can be a separate notification, before or after the purchase.
    function replay(logs, p, known, blocked, reserved) {
      const groups = [],
        seen = new Set();
      for (const l of logs) {
        if (!l.actor) continue;
        if (l.key && seen.has(l.key)) continue;
        if (l.key) seen.add(l.key);
        const last = groups.at(-1);
        if (!last || last[0].actor !== l.actor || last[0].move !== l.move) groups.push([l]);
        else last.push(l);
      }
      const buys = [];
      for (const lines of groups) {
        if (lines[0].actor !== p.id) continue;
        const actions = lines.filter((l) => l.kind === 'buy' || l.kind === 'buy_hand');
        if (!actions.length) continue;
        const a = actions[0],
          bonus = a.face?.bonus ?? a.bonus;
        if (
          actions.length !== 1 ||
          !Number.isInteger(bonus) ||
          lines.some((l) => ['take', 'reserve', 'blind', 'discard', 'pass'].includes(l.kind))
        )
          return;
        const payments = lines.filter((l) => l.payment);
        const gains = lines.filter((l) => l.points_gain != null);
        buys.push({
          a,
          bonus,
          paid: payments.length === 1 ? payments[0].payment : null,
          points:
            gains.length === 1 && !lines.some((l) => l.kind === 'noble') ? gains[0].points_gain : null,
        });
      }
      if (!p.discounts.every((v, i) => buys.filter((b) => b.bonus === i).length === v)) return;
      const d = [0, 0, 0, 0, 0];
      for (const { a, bonus, paid, points } of buys) {
        const options = catalog.filter(
          (c) =>
            c.bonus === bonus &&
            (!a.tier || a.tier === c.tier) &&
            (points == null || points === c.points) &&
            !blocked.has(identity(c)) &&
            (a.kind === 'buy_hand' || !reserved.has(identity(c))) &&
            matchesPayment(c, d, paid),
        );
        if (options.length === 1) known.set(identity(options[0]), options[0]);
        d[bonus]++;
      }
    }
    function recover(f) {
      if (
        accepted &&
        (accepted.viewer !== f.viewer ||
          (f.bga_move != null && accepted.bga_move != null && f.bga_move < accepted.bga_move) ||
          f.players.some(
            (p) =>
              !accepted.players.some(
                (q) => q.id === p.id && q.discounts.every((n, i) => n <= p.discounts[i]),
              ),
          ))
      ) {
        ledger.clear();
        reservations.clear();
        accepted = null;
      }
      const logs = f.logs.filter((l) => l.move == null || f.bga_move == null || l.move <= f.bga_move);
      const market = faces(f.market.flat());
      const gone = (accepted?.market.flat() || []).filter((c) => c && !market.has(identity(c)));
      // Within two BGA steps a player can buy at most once, even when
      // a forced discard or a noble selection occupies the second step.
      const gap = !accepted
        ? NaN
        : Number.isInteger(accepted.bga_move) && Number.isInteger(f.bga_move)
          ? f.bga_move - accepted.bga_move
          : Number.isInteger(accepted.turn) && Number.isInteger(f.turn)
            ? f.turn - accepted.turn
            : NaN;
      const shortGap = gap === 1 || gap === 2;
      for (const l of logs) {
        if (l.kind !== 'reserve' || !l.face || market.has(identity(l.face))) continue;
        if (!reservations.has(l.actor)) reservations.set(l.actor, new Map());
        reservations.get(l.actor).set(identity(l.face), l.face);
      }
      for (const p of f.players) {
        const prev = accepted?.players.find((q) => q.id === p.id);
        const held = reservations.get(p.id) || new Map();
        reservations.set(p.id, held);
        const cards = faces(p.owned);
        if (cards.size !== count(p)) {
          for (const c of ledger.get(p.id) || []) cards.set(identity(c), c);
        }
        for (const l of logs) {
          if (l.actor !== p.id || !l.face || market.has(identity(l.face))) continue;
          if (l.kind === 'buy' || l.kind === 'buy_hand') cards.set(identity(l.face), l.face);
        }
        if (
          gap === 1 &&
          prev &&
          count(p) === count(prev) &&
          gone.length === 1 &&
          handSize(p, gone[0].tier) === handSize(prev, gone[0].tier) + 1
        )
          held.set(identity(gone[0]), gone[0]);

        const blocked = new Set(market.keys());
        for (const q of f.players) {
          if (q.id === f.viewer) for (const h of q.hand) if (h.face) blocked.add(identity(h.face));
          if (q.id !== p.id) {
            for (const c of ledger.get(q.id) || []) blocked.add(identity(c));
            for (const id of reservations.get(q.id)?.keys() || []) blocked.add(id);
          }
        }
        const missing = (i) => p.discounts[i] - [...cards.values()].filter((c) => c.bonus === i).length;
        const possible = (c) =>
          !blocked.has(identity(c)) &&
          !cards.has(identity(c)) &&
          missing(c.bonus) > 0 &&
          (cards.size + 1 !== count(p) ||
            !Number.isFinite(p.score) ||
            sum([...cards.values()].map((v) => v.points)) + c.points === cardPoints(f, p));
        const single = shortGap && prev && count(p) === count(prev) + 1;
        const paid =
          single && prev.tokens && p.tokens ? prev.tokens.map((v, i) => v - p.tokens[i]) : null;
        const gain = single ? cardPoints(f, p) - cardPoints(accepted, prev) : NaN;
        const fits = (c) =>
          possible(c) &&
          p.discounts[c.bonus] === prev.discounts[c.bonus] + 1 &&
          (!Number.isFinite(gain) || c.points === gain) &&
          matchesPayment(c, prev.discounts, paid);
        if (single && cards.size < count(p)) {
          let options = [];
          if (p.hand.length === prev.hand.length) {
            options = gone.filter((c) => !held.has(identity(c)) && fits(c));
          } else if (p.hand.length === prev.hand.length - 1) {
            const tier = [1, 2, 3].find((t) => handSize(prev, t) === handSize(p, t) + 1);
            if (p.id === f.viewer) options = prev.hand.map((h) => h.face).filter((c) => c && fits(c));
            else if (paid) {
              // A blind reservation stays unknown unless the public purchase
              // (tier, discount, score and payment) has exactly one solution.
              options = catalog.filter((c) => c.tier === tier && fits(c));
            }
          }
          if (options.length === 1) cards.set(identity(options[0]), options[0]);
        }
        if (cards.size < count(p)) replay(logs, p, cards, blocked, held);
        // Each face-up reservation is either still held or already bought.
        // Count the visible backs per tier, including any blind reservations.
        for (const tier of [1, 2, 3]) {
          const pool = [...held.values()].filter(
            (c) => c.tier === tier && !cards.has(identity(c)) && !blocked.has(identity(c)),
          );
          const remaining = p.id === f.viewer ? 0 : handSize(p, tier);
          if (pool.length <= remaining) continue;
          const options = pool.filter(
            (c) =>
              possible(c) && (!single || count(prev) !== (ledger.get(p.id) || []).length || fits(c)),
          );
          if (options.length === pool.length - remaining)
            for (const c of options) cards.set(identity(c), c);
        }
        const list = [...cards.values()];
        if (
          p.discounts.every((_, i) => missing(i) >= 0) &&
          !list.some((c) => blocked.has(identity(c))) &&
          (list.length !== count(p) ||
            !Number.isFinite(p.score) ||
            sum(list.map((c) => c.points)) === cardPoints(f, p))
        )
          ledger.set(p.id, list);
      }
    }
    const send = (message) => {
      const key = JSON.stringify(message);
      if (prior !== key) {
        publish(message);
        prior = key;
      }
    };
    function tick() {
      try {
        const api = window.SplendorLive,
          doc = api.boardDocument(document);
        if (!doc || new URL(location.href).searchParams.get('table') !== table) {
          stable = '';
          send({ note: '等待经典版双人牌桌，换桌后请重新打开。' });
          return;
        }
        const r = api.read(doc, { accepted, meta: doc === document ? {} : api.meta(document) });
        const f = r.snapshot;
        if (!r.ok || r.draft || !f || f.table !== table) {
          stable = '';
          send({ note: r.draft ? '正在选筹，暂缓分析' : r.diagnostics?.[0] || '等待读取牌桌' });
          return;
        }
        const key = JSON.stringify([
          f.viewer,
          f.actor,
          f.bga_move,
          f.phase,
          f.bank,
          f.players,
          f.deck_sizes,
          f.market,
          f.nobles,
          f.turn,
        ]);
        if (key !== stable) {
          stable = key;
          send({ note: '正在核对牌面…' });
          return;
        }
        recover(f);
        accepted = f;
        if (f.phase === 'end') {
          send({ note: '对局已结束' });
          return;
        }
        if (f.viewer !== f.actor) {
          send({ note: '等待对手行动' });
          return;
        }
        // Never forward player names, chat, account identifiers or the opponent's hidden cards.
        const ids = f.players.map((p) => p.id);
        const players = f.players.map((p) => ({
          tokens: p.tokens,
          discounts: p.discounts,
          score: p.score,
          owned: ledger.get(p.id) || [],
          hand: p.hand.map((h) =>
            p.id === f.viewer ? { tier: h.tier, face: h.face } : { tier: h.tier },
          ),
        }));
        send({
          move: f.bga_move,
          current: ids.indexOf(f.viewer),
          turn: f.turn,
          phase: f.phase,
          bank: f.bank,
          decks: f.deck_sizes,
          market: f.market,
          players,
          nobles: f.nobles.map((n) => ({
            cost: n.cost,
            owner: n.owner === null ? -1 : ids.indexOf(n.owner),
          })),
        });
      } catch {
        stable = '';
        send({ note: '等待牌桌同步…' });
      }
    }
    timer = setInterval(tick, 550);
    tick();
    return () => clearInterval(timer);
  };
})();
