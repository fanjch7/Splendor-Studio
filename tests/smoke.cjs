const {chromium}=require('../.cache/node_modules/playwright-core');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'..'));
async function test(){
  const ext=path.resolve('extension');
  const ctx=await chromium.launchPersistentContext('',{
    executablePath: process.env.CHROMIUM,headless:true,channel:'chromium',
    args:['--disable-extensions-except='+ext,'--load-extension='+ext]
  });
  try {
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
    const page=ctx.pages()[0]||await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>console.error(e));
    await page.goto(worker.url().replace('open.js','index.html'));
    await page.waitForSelector('[data-id]');
    const logits=await page.evaluate(async()=>Array.from(await (await import('./models.js')).predict(Float32Array.from({length:337},(_,i)=>i/336))));
    const ref=JSON.parse(fs.readFileSync('.cache/reference.json','utf8'));
    assert.equal(logits.length,76);
    const err=Math.max(...logits.map((x,i)=>Math.abs(x-ref[i])));
    assert(err<0.0002);
    console.log('G10 max absolute error',err);
    for(const id of ['#daily','[data-id]','#advance','#back','#next','#duel','[data-id="42"]','#advance']) await page.click(id);
    await page.waitForSelector('#slider[max="2"]');
    const download=page.waitForEvent('download');
    await page.click('#save');
    const file=await (await download).path();
    assert.equal(JSON.parse(fs.readFileSync(file)).moves.length,2);
    await page.setInputFiles('#file',file);
    await page.waitForSelector('#back:disabled');
    await page.click('#lang');
    await page.click('#scan');
    await page.getByText(/Different top moves/).waitFor();
    await page.click('#arena');
    await page.getByText(/paired deals/).waitFor({timeout:30000});
    console.log('Game lengths',await page.evaluate(async()=>{
          const {analyze,position,best}=await import('./models.js');
          let hidden=position(1,[42]);
          if(hidden.s.players[0].reserved[0]!==null||hidden.a.slice(229,241).some(Boolean)||hidden.b[232]!==1)throw Error('private card');
          let lengths=[];
          for(let seed=1;seed<=4;seed++){
            const moves=[];
            for(let k=0;k<250;k++){
              const p=position(seed,moves);
              if(!p.actions.length){lengths.push(k);break}
              const r=await analyze(p);
              for(let key of ['G10','PPO']){
                if(Math.abs(Object.values(r[key]).reduce((a,b)=>a+b,0)-1)>1e-6) throw Error('probability');
              }
              moves.push(best(r[(p.s.current+seed)%2?'PPO':'G10']));
            }
          }
          if(lengths.length!==4)throw Error('non-terminating match');
          return lengths
        }));
  } finally {await ctx.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
