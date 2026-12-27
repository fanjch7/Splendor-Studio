import {init,position,analyze,data,best} from './models.js';
const $=id=>document.getElementById(id);
let en=localStorage.language==='en', seed, moves=[], cursor=0, revealed=false, pick=null, result, pos, busy=false, mode='study';
const t=(zh,eng)=>en?eng:zh;
const pairs=[],triples=[];
for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){
  pairs.push([i,j]);
  for(let k=j+1;k<5;k++) triples.push([i,j,k]);
}
const colors=['#fff','#3264aa','#227759','#b94743','#303641','#efc25f'];
const name=i=>t('白蓝绿红黑金'[i],['W','B','G','R','K','Y'][i]);
const tokens=(a,all=false)=>a.map((n,i)=>all||n?'<span class="g" style="--c:'+colors[i]+';--ink:'+(i===0||i===5?'#222':'white')+'">'+name(i)+n+'</span>':'').join('');
function card(id,label){
  const c=data.cards[id];
  return c?'<div class="card" style="--c:'+colors[c.bonus]+'"><b>'+label+' · '+name(c.bonus)+' +'+c.points+'</b><br>'+tokens(c.cost)+'</div>':'<div class="card">'+label+' —</div>';
}
const slot=i=>'T'+(1+Math.floor(i/4))+'–'+(1+i%4);
function action(i){
  if(i<30)return t('拿 ','Take ')+(i<5?[i]:i<15?pairs[i-5]:i<25?triples[i-15]:[i-25,i-25]).map(name).join(' + ');
  if(i<42)return t('预留 ','Reserve ')+slot(i-30);
  if(i<45)return t('盲留 ','Blind ' )+'T'+(i-41);
  if(i<57)return t('购买 ','Buy ')+slot(i-45);
  if(i<60)return t('买预留 ','Buy held ')+(i-56);
  if(i<66)return t('退还 ','Discard ')+name(i-60);
  if(i<76)return t('贵族 ','Noble ')+(i-65);
  return t('跳过','Pass');
}
function render(){
  $('scan').textContent=t('查找分歧回合','Find disagreements');
  $('scan').disabled=!moves.length;
  $('arena').textContent=t('模型对测 · 4 局','Compare · 4 games');
  const {s,actions}=pos;
  for(const [id,zh,eng] of [['daily','每日一题','Daily drill'],['new','新练习','New study'],['duel','对练 · 对手','Practice vs'],['save','导出记录','Export'],['load','导入记录','Import'],['lang','English','中文']]) $(id).textContent=t(zh,eng);
  $('stats').textContent=t('首选吻合 · G10 ','G10 matches ')+(localStorage.hits||0)+' / '+(localStorage.attempts||0);
  $('status').textContent=(mode==='duel'?t('对练 · 你是 P1','Practice · You are P1'):t('分析训练','Study'))+'   /   #'+seed+'   /   '+t('第 ','Round ')+(s.round+1)+'   ·   '+(actions.length?'P'+(1+s.current)+t(' 行动',' to act'):t('已结束','Finished'));
  $('board').innerHTML='<div class="line"><b>'+t('银行','Bank')+'</b>'+tokens(s.bank,true)+'</div><div class="line">'+s.nobles.map(n=>'<div>♛ '+(n+1)+' '+tokens(data.nobles[n].req)+'</div>').join('')+'</div><div class="grid">'+s.display.flat().map((id,i)=>card(id,slot(i))).join('')+'</div>'+
  s.players.map((p,i)=>'<div class="player"><b class="'+(s.current===i?'active':'')+'">P'+(i+1)+' · '+p.points+t(' 分',' pts')+' · '+p.owned.length+t(' 张',' cards')+'</b>　'+t('折扣 ','Bonus ')+(tokens(p.bonuses)||'—')+'<br>'+t('筹码 ','Tokens ')+tokens(p.tokens,true)+'<div class="line">'+p.reserved.map((id,j)=>id===null?t('盲留牌','Hidden'):card(id,'#'+(j+1))).join('')+'</div></div>').join('');
  $('slider').max=moves.length; $('slider').value=cursor;
  $('count').textContent=cursor+' / '+moves.length;
  $('back').disabled=!cursor; $('next').disabled=cursor===moves.length;
  $('history').textContent=moves.slice(Math.max(0,cursor-4),cursor).map(action).join(' → ')+(cursor<moves.length?t('  ｜原行动 ','  | Played ')+action(moves[cursor]):'');
  $('note').textContent=t('本地推理 · 数字为共同合法动作中的策略概率，不能解读为胜率或搜索占比。自动优先使用彩色筹码。回退后继续会创建新分支并替换后续记录。','Offline inference · Conditional policy probabilities, not win rates or visit shares. Colored tokens are spent first. Continuing from an earlier step replaces the remaining line.');
  if(!actions.length){
    const [a,b]=s.players, d=a.points-b.points||b.owned.length-a.owned.length;
    $('hint').textContent=d===0?t('平局','Draw'):(d>0?'P1':'P2')+t(' 获胜',' wins');
    $('choices').replaceChildren();return;
  }
  const shown=revealed&&result;
  $('hint').innerHTML=shown?'<b>'+(best(result.G10)===best(result.PPO)?t('两模型首选一致','Same first choice'):t('两模型首选不同','Different first choices'))+'</b><p>G10 / PPO · '+result.ms.map(x=>x.toFixed(1)).join(' / ')+' ms</p><button id="advance">'+(pick===null?t('走 G10 首选','Play G10 choice'):t('走我的选择','Play my choice'))+'</button>':
    '<p>'+t('先选一步，再比较两个模型的判断。','Choose a move to compare both policies.')+'</p><button id="show">'+t('直接查看建议','Reveal suggestions')+'</button>';
  const ids=actions.slice();
  if(shown) ids.sort((a,b)=>result.G10[b]-result.G10[a]);
  $('choices').innerHTML=(shown?'<div class="row"><b>'+t('候选行动','Move')+'</b><span>G10</span><span>PPO</span></div>':'')+ids.map(i=>'<button class="row '+(pick===i?'picked':'')+'" data-id="'+i+'">'+action(i)+(shown?['G10','PPO'].map(k=>'<span class="'+(best(result[k])===i?'top':'')+'">'+(result[k][i]*100).toFixed(1)+'%</span>').join(''):'')+'</button>').join('');
  if(shown) $('advance').onclick=()=>run(()=>advance(pick??best(result.G10)));
  else $('show').onclick=()=>run(()=>reveal(null));
}
async function run(fn){
  if(busy)return;
  busy=true;document.querySelector('main').inert=true;
  try{await fn()}catch(e){$('status').textContent=String(e);console.error(e)}
  finally{busy=false;document.querySelector('main').inert=false}
}
function go(index){
  pos=position(seed,moves.slice(0,index));cursor=index;pick=null;revealed=false;result=null;render();
}
async function reveal(i){
  if(!revealed){
    result=await analyze(pos);
    if(i!==null){
      localStorage.attempts=Number(localStorage.attempts||0)+1;
      if(i===best(result.G10))localStorage.hits=Number(localStorage.hits||0)+1;
    }
  }
  pick=i;revealed=true;render();
}
async function advance(i){
  $('summary').replaceChildren();
  moves=moves.slice(0,cursor).concat(i);
  while(mode==='duel'){
    const p=position(seed,moves);
    if(!p.actions.length||p.s.current===0)break;
    moves.push(best((await analyze(p))[$('rival').value]));
  }
  go(moves.length);
}
function start(kind){
  $('summary').replaceChildren();
  mode=kind;moves=[];seed=crypto.getRandomValues(new Uint32Array(1))[0];go(0);
}
$('new').onclick=()=>start('study');
$('duel').onclick=()=>start('duel');
$('daily').onclick=()=>run(async()=>{
  const day=Math.floor(Date.now()/86400000);
  let line=[];
  for(let n=0;n<12+day%14;n++){
    const p=position(day,line);
    if(!p.actions.length)break;
    line.push(best((await analyze(p))[n%2?'PPO':'G10']));
  }
  $('summary').replaceChildren();mode='study';seed=day;moves=line;go(line.length);
});
$('choices').onclick=e=>{
  const b=e.target.closest('button');
  if(b)run(()=>reveal(Number(b.dataset.id)));
};
function review(n){mode='study';go(n)}
$('back').onclick=()=>review(cursor-1);
$('next').onclick=()=>review(cursor+1);
$('slider').oninput=e=>review(+e.target.value);
$('lang').onclick=()=>{en=!en;localStorage.language=en?'en':'zh';render()};
$('save').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,seed,moves})],{type:'application/json'}));
  a.download='study-'+seed+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('load').onclick=()=>$('file').click();
$('file').onchange=e=>run(async()=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  if(file.size>16384)throw Error('File too large');
  const r=JSON.parse(await file.text());
  if(r.version!==1)throw Error('Unknown format');
  position(r.seed,r.moves);
  $('summary').replaceChildren();seed=r.seed;moves=r.moves;review(0);
});
$('scan').onclick=()=>run(async()=>{
  const rows=[];
  for(let n=0;n<moves.length;n++){
    const p=position(seed,moves.slice(0,n)), r=await analyze(p);
    if(best(r.G10)!==best(r.PPO)) rows.push(n);
    if(n%10===0) {
      $('summary').textContent=(n+1)+' / '+moves.length;
      await new Promise(requestAnimationFrame);
    }
  }
  $('summary').textContent=t('首选不同的步骤 ','Different top moves ')+rows.length+' / '+moves.length+'  ';
  for(const n of rows){
    const b=document.createElement('button');
    b.textContent='#'+(n+1);
    b.onclick=()=>run(async()=>{review(n);await reveal(moves[n])});
    $('summary').append(b);
  }
});
$('arena').onclick=()=>run(async()=>{
  const base=crypto.getRandomValues(new Uint32Array(1))[0];
  let wins=0,draws=0;
  for(let game=0;game<4;game++){
    const line=[],deal=base+Math.floor(game/2);
    $('summary').textContent='#'+deal+' · '+(game+1)+' / 4';
    await new Promise(requestAnimationFrame);
    for(;;){
      const p=position(deal,line);
      if(!p.actions.length){
        const a=p.s.players[game%2], b=p.s.players[1-game%2];
        const diff=a.points-b.points||b.owned.length-a.owned.length;
        wins+=+(diff>0);draws+=+(diff===0);break;
      }
      if(line.length>=250)throw Error('Match exceeded 250 actions');
      line.push(best((await analyze(p))[p.s.current===game%2?'G10':'PPO']));
    }
  }
  $('summary').textContent='#'+base+' / #'+(base+1)+' · G10 '+wins+t(' 胜 ','W ')+draws+t(' 平 ','D ')+(4-wins-draws)+t(' 负。两副开局换边，仅供体验。','L. Two paired deals, illustrative only.');
});
run(async()=>{await init();start('study')});
