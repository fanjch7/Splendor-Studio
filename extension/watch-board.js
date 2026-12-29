(() => {
  if (globalThis.studioListening) return;
  globalThis.studioListening = true;
  const table = new URL(location.href).searchParams.get('table');
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'studio-read' || port.sender.id !== chrome.runtime.id) return;
    let accepted,
      prior = '',
      stable = '',
      timer;
    const ledger = new Map();
    const identity = (c) => [c.tier, c.bonus, c.points, ...c.cost].join(',');
    const count = (p) => p.discounts.reduce((a, b) => a + b, 0);
    function recover(f) {
      const sequential =
        accepted && accepted.viewer === f.viewer && f.bga_move === accepted.bga_move + 1;
      for (const p of f.players) {
        const cards = new Map();
        const add = (c) => {
          if (c) cards.set(identity(c), c);
        };
        p.owned.forEach(add);
        if (cards.size !== count(p)) {
          for (const c of ledger.get(p.id) || []) add(c);
          for (const log of f.logs) {
            if (
              log.actor === p.id &&
              ['buy', 'buy_hand'].includes(log.kind) &&
              (!log.move || log.move <= f.bga_move)
            )
              add(log.face);
          }
          const prev = accepted?.players.find((q) => q.id === p.id);
          if (sequential && prev && count(p) === count(prev) + 1) {
            const before = accepted.market
              .flat()
              .filter(Boolean)
              .concat(prev.hand.map((h) => h.face).filter(Boolean));
            const after = new Set(
              f.market
                .flat()
                .filter(Boolean)
                .concat(p.hand.map((h) => h.face).filter(Boolean))
                .map(identity),
            );
            const gone = before.filter(
              (c) => !after.has(identity(c)) && p.discounts[c.bonus] === prev.discounts[c.bonus] + 1,
            );
            if (
              gone.length === 1 &&
              prev.hand.length ===
                p.hand.length +
                  Number(prev.hand.some((h) => h.face && identity(h.face) === identity(gone[0])))
            )
              add(gone[0]);
          }
        }
        const list = Array.from(cards.values());
        if (
          list.length <= count(p) &&
          p.discounts.every((n, i) => list.filter((c) => c.bonus === i).length <= n)
        )
          ledger.set(p.id, list);
      }
    }
    const send = (message) => {
      const key = JSON.stringify(message);
      if (prior !== key) {
        port.postMessage(message);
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
    port.onDisconnect.addListener(() => clearInterval(timer));
    tick();
  });
})();
