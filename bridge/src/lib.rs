//! Minimal single-threaded WebAssembly bridge. Each worker owns an independent
//! instance. Only the player to move's observation crosses the boundary.
use splendor_agents::{belief, neural::action_index, transfer};
use splendor_core::{
    Action, ActionSet, GameState, NONE, Observation, Phase, Player, Rng, Source,
    data::{CARDS, NOBLES},
};
use std::cell::RefCell;

struct Context {
    game: GameState,
    root: Observation,
    io: Vec<u8>,
    features: Vec<f32>,
}
impl Default for Context {
    fn default() -> Self {
        let game = GameState::new(2, 0).unwrap();
        let root = game.observe(0);
        Self {
            game,
            root,
            io: Vec::with_capacity(4096),
            features: Vec::new(),
        }
    }
}
thread_local! { static CTX:RefCell<Context> = RefCell::new(Context::default()); }
fn with<T>(f: impl FnOnce(&mut Context) -> T) -> T {
    CTX.with(|c| f(&mut c.borrow_mut()))
}

#[unsafe(no_mangle)]
pub extern "C" fn ptr() -> *mut u8 {
    with(|c| c.io.as_mut_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn input(len: usize) -> *mut u8 {
    if len > 4096 {
        return std::ptr::null_mut();
    }
    with(|c| {
        c.io.resize(len, 0);
        c.io.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn catalog() -> usize {
    with(|c| {
        c.io.clear();
        for card in CARDS {
            c.io.extend([card.tier + 1, card.bonus, card.points]);
            c.io.extend(card.cost);
        }
        for n in NOBLES {
            c.io.extend(n)
        }
        c.io.len()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn deal(seed: u64) {
    with(|c| {
        c.game = GameState::new(2, seed).unwrap();
        c.root = c.game.observe(0);
    })
}

// Wire format follows splendor-web-replay-v1. Padding must be zero.
fn encode(a: Action) -> [u8; 7] {
    let mut bytes = [0; 7];
    match a {
        Action::Take(v) => bytes[1..6].copy_from_slice(&v),
        Action::ReserveVisible(i) => {
            bytes[0] = 1;
            bytes[1] = i
        }
        Action::ReserveDeck(i) => {
            bytes[0] = 2;
            bytes[1] = i
        }
        Action::BuyVisible(i) => {
            bytes[0] = 3;
            bytes[1] = i
        }
        Action::BuyReserved(i) => {
            bytes[0] = 4;
            bytes[1] = i
        }
        Action::Pay(v) => {
            bytes[0] = 5;
            bytes[1..6].copy_from_slice(&v)
        }
        Action::Return(v) => {
            bytes[0] = 6;
            bytes[1..].copy_from_slice(&v)
        }
        Action::Noble(i) => {
            bytes[0] = 7;
            bytes[1] = i
        }
    }
    bytes
}
#[unsafe(no_mangle)]
pub extern "C" fn apply(index: usize) -> bool {
    with(|c| {
        let mut actions = ActionSet::new();
        c.game.legal_actions(&mut actions);
        actions
            .get(index)
            .is_some_and(|a| c.game.apply_action(*a).is_ok())
    })
}
fn ids(mask: u128) -> Vec<u8> {
    (0..128u8).filter(|i| mask & (1u128 << i) != 0).collect()
}
fn phase(p: Phase) -> [u8; 2] {
    match p {
        Phase::Main => [0, 0],
        Phase::Payment(Source::Market(i)) => [1, i],
        Phase::Payment(Source::Reserved(i)) => [1, i + 12],
        Phase::Return => [2, 0],
        Phase::Noble => [3, 0],
        Phase::Terminal => [4, 0],
    }
}
#[unsafe(no_mangle)]
pub extern "C" fn snapshot() -> usize {
    with(|c| {
        let o = c.game.observe(c.game.current_player());
        let b = &mut c.io;
        b.clear();
        b.push(o.current);
        b.extend(o.turns.to_le_bytes());
        b.extend(phase(o.phase));
        b.push(u8::from(o.final_round));
        b.extend(o.remaining);
        b.extend(o.bank);
        b.extend(o.market);
        b.extend(o.nobles.to_le_bytes());
        for (i, p) in o.players[..2].iter().enumerate() {
            b.extend(p.tokens);
            b.extend(p.bonuses);
            b.push(p.score);
            b.extend(p.nobles.to_le_bytes());
            b.push(p.card_count());
            b.extend(ids(p.owned));
            b.push(o.reserved_counts[i]);
            for r in &p.reserved[..o.reserved_counts[i] as usize] {
                b.extend([r.card, r.tier, u8::from(r.public)]);
            }
        }
        let mut a = ActionSet::new();
        c.game.legal_actions(&mut a);
        // Preserve the champion's exact 81-logit action mapping.
        let mapping = transfer::policy_logits(&std::array::from_fn(|i| i as f32));
        for action in a {
            b.extend(encode(action));
            b.push(action_index(action).map_or(NONE, |i| mapping[i] as u8));
        }
        b.len()
    })
}

struct Reader<'a>(&'a [u8]);
impl Reader<'_> {
    fn take<const N: usize>(&mut self) -> Option<[u8; N]> {
        let (v, tail) = self.0.split_first_chunk::<N>()?;
        self.0 = tail;
        Some(*v)
    }
    fn byte(&mut self) -> Option<u8> {
        Some(self.take::<1>()?[0])
    }
    fn boolean(&mut self) -> Option<bool> {
        match self.byte()? {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        }
    }
    fn parse(mut self) -> Option<Observation> {
        let current = self.byte()?;
        let turns = u32::from_le_bytes(self.take()?);
        if current > 1 || turns > 10000 {
            return None;
        }
        let phase = match self.take::<2>()? {
            [0, 0] => Phase::Main,
            [1, i] if i < 12 => Phase::Payment(Source::Market(i)),
            [1, i] if i < 15 => Phase::Payment(Source::Reserved(i - 12)),
            [2, 0] => Phase::Return,
            [3, 0] => Phase::Noble,
            [4, 0] => Phase::Terminal,
            _ => return None,
        };
        let final_round = self.boolean()?;
        let remaining = self.take()?;
        let bank = self.take()?;
        let market = self.take()?;
        let nobles = u16::from_le_bytes(self.take()?);
        let mut players = [Player::default(); 4];
        let mut reserved_counts = [0; 4];
        for i in 0..2 {
            let p = &mut players[i];
            p.tokens = self.take()?;
            p.bonuses = self.take()?;
            p.score = self.byte()?;
            p.nobles = u16::from_le_bytes(self.take()?);
            for _ in 0..self.byte()? {
                let id = self.byte()?;
                if id >= 90 || p.owned & (1u128 << id) != 0 {
                    return None;
                }
                p.owned |= 1u128 << id;
            }
            let n = self.byte()?;
            if n > 3 {
                return None;
            }
            reserved_counts[i] = n;
            for r in &mut p.reserved[..n as usize] {
                r.card = self.byte()?;
                r.tier = self.byte()?;
                r.public = self.boolean()?;
            }
        }
        if !self.0.is_empty() {
            return None;
        }
        Some(Observation {
            players,
            reserved_counts,
            count: 2,
            viewer: current,
            current,
            bank,
            market,
            remaining,
            nobles,
            phase,
            final_round,
            turns,
        })
    }
}
// Imports go through the upstream engine's invariants. A hidden opponent
// reserve must have a tier but must never contain a card identity.
#[unsafe(no_mangle)]
pub extern "C" fn restore(seed: u64) -> bool {
    with(|c| {
        let Some(o) = Reader(&c.io).parse() else {
            return false;
        };
        let Ok(game) = o.determinize(&mut Rng::new(seed)) else {
            return false;
        };
        c.game = game;
        c.root = o;
        true
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn sample(seed: u64) -> bool {
    with(|c| {
        let Ok(game) = c.root.determinize(&mut Rng::new(seed)) else {
            return false;
        };
        c.game = game;
        true
    })
}
fn features(o: &Observation) -> ([f32; 392], [f32; 7]) {
    let mut o = o.clone();
    // The upstream encoder limits the turn feature to its training range.
    o.turns = o.turns.min(122 + u32::from(o.current));
    (
        transfer::encode(&o, &mut Rng::new(17)),
        transfer::public_context(&o),
    )
}
#[unsafe(no_mangle)]
pub extern "C" fn tokens() -> *const f32 {
    with(|c| {
        let (x, context) = features(&c.game.observe(c.game.current_player()));
        let (mean, public) = belief::moments(&x, &context);
        let mut input = [0.; 525];
        input[..392].copy_from_slice(&mean);
        input[392..519].copy_from_slice(&public[392..]);
        // 519 = false for splendor-core. True denotes the alternate AZ rules.
        c.features = transfer::entity_tokens(&input);
        c.features.as_ptr()
    })
}

#[cfg(feature = "reference")]
#[unsafe(no_mangle)]
pub extern "C" fn reference() -> *const f32 {
    with(|c| {
        let (x, context) = features(&c.game.observe(c.game.current_player()));
        let bytes = include_bytes!(
            "../../.cache/rust/web/public/models/57f6e227f8ac0382b7fa67dba6b58ec6663d1f635c7b9f583937867cd6692deb.bin"
        );
        let (pi, v) = transfer::Model::from_bytes(bytes).infer_with_profile(&x, &context, false);
        c.features = pi.into_iter().chain(v).collect();
        c.features.as_ptr()
    })
}
