import {engine} from './vendor/bridge.js';
import * as ort from './vendor/ort.wasm.min.mjs';

let weights, session;
export let data;
const bytes = async name => (await fetch('./vendor/'+name)).arrayBuffer();
export async function init() {
  await engine({module_or_path: await bytes('engine.wasm')});
  data = JSON.parse(engine.static_data_json());
  weights = new Float32Array(await bytes('ppo.bin'));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = new URL('./vendor/', location.href).href;
  session = await ort.InferenceSession.create(await bytes('g10.onnx'), {executionProviders:['wasm']});
}
export async function predict(obs) {
  const result = await session.run({obs:new ort.Tensor('float32',obs,[1,337])});
  return result.logits.data;
}
function ppo(x) {
  let offset=0;
  for (const n of [512,512,77]) {
    const y = new Float32Array(n);
    const bias = offset+n*x.length;
    for (let i=0;i<n;i++) {
      let s=weights[bias+i];
      for (let j=0;j<x.length;j++) s+=x[j]*weights[offset++];
      y[i]=n===77?s:Math.max(0,s);
    }
    offset+=n;
    x=y;
  }
  if(offset!==weights.length) throw Error('PPO size mismatch');
  return x;
}
export function mapAction(i,s) {
  if(i<5) return 20+i;
  if(i<15) return i+5;
  if(i<25) return i-15;
  if(i<30) return i;
  if(i<45) return i+15;
  if(i<60) return i-15;
  if(i<66) return i;
  if(i<76) {
    const n=s.nobles.indexOf(i-66);
    if(n<0) throw Error('Unknown noble');
    return 67+n;
  }
  return 66;
}
function encode(s,blind,actions) {
  const gems = a=>a.map((v,i)=>v/(i===5?5:4));
  const x=gems(s.bank);
  function card(id) {
    if(id==null) return x.push(...Array(12).fill(0));
    const c=data.cards[id];
    x.push(1,...c.cost.map((_,i)=>+(i===c.bonus)),c.points/5,...c.cost.map(v=>v/7));
  }
  s.display.flat().forEach(card);
  for(let i=0;i<3;i++) {
    const n=data.nobles[s.nobles[i]];
    x.push(...(n?[1,...n.req.map(v=>v/4)]:[0,0,0,0,0,0]));
  }
  const core=p=>x.push(...gems(p.tokens),...p.bonuses.map(v=>v/7),p.points/15,p.owned.length/20);
  const me=s.players[s.current],op=s.players[1-s.current];
  core(me);
  for(let i=0;i<3;i++) card(me.reserved[i]);
  core(op);
  x.push(op.reserved.length/3);
  for(let i=0;i<3;i++) {
    const id=op.reserved[i],c=data.cards[id];
    if(!c) x.push(0,0,0,0,0,0);
    else if(blind.has(id)) x.push(1,1,c.tier/3,0,0,0);
    else x.push(1,0,c.tier/3,c.points/5,c.bonus/4,c.cost.reduce((a,b)=>a+b,0)/14);
  }
  x.push(+(s.phase==='Discard'),+(s.phase==='ChooseNoble'),0,0,0,0,0,0,0,s.round/100,
    +s.players.some(p=>p.points>=15),s.current);
  if(x.length!==261) throw Error('Invalid state');
  const obs=new Float32Array(337);
  obs.set(x);
  for(const i of actions) obs[261+mapAction(i,s)]=1;
  return obs;
}
export function position(seed,moves) {
  if(!Number.isSafeInteger(seed)||seed<0||!Array.isArray(moves)||moves.length>512) throw Error('Invalid replay');
  const game=new engine.WasmGame(2,BigInt(seed)),blind=new Set();
  let s=JSON.parse(game.state_json());
  try {
    function legal() {
      if(s.phase==='GameOver') return [];
      const colors=s.bank.slice(0,5).filter(Boolean).length;
      return Array.from(game.mask(),(v,i)=>v?i:-1).filter(i=>i>=0&&(colors<3||i>=15));
    }
    for(const i of moves) {
      if(!legal().includes(i)) throw Error('Invalid action '+i);
      const seat=s.current;
      game.apply_index(i);
      s=JSON.parse(game.state_json());
      if(i>=42&&i<45) blind.add(s.players[seat].reserved.at(-1));
    }
    const actions=legal(), a=game.encode(), b=encode(s,blind,actions);
    // Upstream PPO encodes all reserves. Clear private opponent card slots.
    const other=s.players[1-s.current];
    other.reserved.forEach((id,j)=>{
      if(blind.has(id)) {
        a.fill(0,229+12*j,241+12*j);
        other.reserved[j]=null;
      }
    });
    delete s.decks;
    return {s,actions,a,b};
  } finally { game.free(); }
}
function distribution(actions,logits) {
  const peak=Math.max(...logits);
  const probs=logits.map(v=>Math.exp(v-peak));
  const total=probs.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(total)||!total) throw Error('Invalid logits');
  return Object.fromEntries(actions.map((id,i)=>[id,probs[i]/total]));
}
export async function analyze({s,actions,a,b}) {
  const start=performance.now(), g=await predict(b), mid=performance.now(), p=ppo(a);
  return {G10:distribution(actions,actions.map(i=>g[mapAction(i,s)])),
    PPO:distribution(actions,actions.map(i=>p[i])),ms:[mid-start,performance.now()-mid]};
}
export const best=(scores)=>Number(Object.keys(scores).sort((a,b)=>scores[b]-scores[a])[0]);
