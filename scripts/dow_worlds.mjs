// node scripts/dow_worlds.mjs .local/library 40 [output-directory]
import {readFileSync as read,writeFileSync,mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {worldCoach} from "../assets/browser/dow_coach.mjs";
import {catalog,atlas} from "../assets/browser/dow_terrain.js";
import {generate,deploy,W,H} from "../assets/browser/dow_worlds.js";
const book=catalog(JSON.parse(read(process.argv[2]+"/dogs-of-war/visual.json")).missions);
const {module,instance:{exports:e}}=await WebAssembly.instantiate(read(process.argv[2]+"/dogs-of-war/shooter.wasm"));
const a=new Int32Array(e.memory.buffer,e.entities(),8*26);
const runs=Number(process.argv[3]||1),folder=process.argv[4],results=[];
assert.ok(Number.isInteger(runs)&&runs>0);
assert.equal(book.sources.length,40);
assert.ok(book.objects.every(o=>o.locations.length>0&&o.cells.some(s=>s.length)));
for(const src of book.sources){
    assert.equal(src.cells.length,12*72);
    assert.ok(src.cells.every(s=>s[0]>=210&&s[0]<258&&s.slice(1).every(i=>i<210)));
}
const headings=new Set(),motion=new Set();
assert.equal(book.candidates.length,990);
assert.ok(book.candidates.every(g=>g.contexts.length&&g.category&&g.form));
for(const src of book.sources){
    const bands=book.areas.filter(a=>a.inferred&&a.ref[0]===src.id&&a.ref[1]===src.section);
    assert.deepEqual(bands.flatMap(a=>a.cells),src.cells);
}
for(const x of [-1,0,1])for(const y of [-1,0,1]){
    if(!x&&!y)continue;
    deploy(e,{name:"Framing",bank:0,start:[30,29],sites:[],exit:[2,2],guards:[],cells:Array(W*H).fill([210])});
    for(let i=0;i<32;i++)e.free_step(x,y,0,0);
    for(const dir of [1,-1]){
        if(dir<0)for(let i=0;i<32;i++)e.free_step(-x,-y,0,0);
        assert.equal(a[0]-e.free_info(2),96*256-dir*x*8192);
        assert.equal(a[1]-e.free_info(3),100*256-dir*y*8533);
        const camera=[e.free_info(2),e.free_info(3)];
        e.free_step(-x,-y,1,0);
        assert.deepEqual([e.free_info(2),e.free_info(3)],camera);
    }
}
for(let seed=1;seed<=runs;seed++){
    const worlds=[0,1,2].map(b=>generate(book,b,seed));
    if(folder&&seed===1){
        mkdirSync(folder,{recursive:true});
        writeFileSync(folder+"/terrain-atlas.json",JSON.stringify(atlas(book,worlds)));
        writeFileSync(folder+"/frontier.json",JSON.stringify({version:1,worlds}));
    }
    for(const w of worlds){
        deploy(e,w,w.bank!==0);
        const drive=worldCoach(e,module);
        let diagonal=0;
        while(e.status(5)<12000&&!e.status(2)){
            const x=e.free_info(2),y=e.free_info(3);
            drive();
            for(let i=8;i<a.length;i+=8)if(a[i+4]&&a[i+6]<5){
                headings.add(a[i+2]);
                if(a[i+2]%2&&a[i+7]>1)diagonal++;
            }
            const u=e.free_info(2),v=e.free_info(3);
            assert.ok(u>=0&&u<=(W*16-192)*256&&v>=0&&v<=(H*16-200)*256);
            if(x!==u)motion.add(x>u?"west":"east");
            if(y!==v)motion.add(y>v?"north":"south");
        }
        const result={seed,name:w.name,outcome:e.status(2),ticks:e.status(5),lives:a[4],
            kills:e.status(6),beacons:e.free_info(0),score:e.status(1)};
        results.push(result);
        assert.equal(result.outcome,1,JSON.stringify(result));
        assert.equal(result.beacons,w.sites.length);
        assert.ok(diagonal>0);
        if(seed===1)console.log(result);
    }
}
assert.equal(headings.size,8);assert.equal(motion.size,4);
if(folder)writeFileSync(folder+"/results.json",JSON.stringify(results,null,2));
console.log({worlds:results.length,fullLives:results.filter(r=>r.lives===3).length,
    strips:book.sources.length,objects:book.objects.length,districts:book.areas.length,
    groups:book.candidates.length,observed:book.usage.map(a=>a.filter(Boolean).length)});
