// Inputs are neutral, as in the two controlled SAE practice captures.
import {readFileSync} from "node:fs";
import {cues} from "../assets/browser/ik_sound.mjs";
import assert from "node:assert/strict";
const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync((process.env.COLLECTION||".local/library")+"/ik-plus/duel.wasm"));
e.karate_mode();
for(const mode of [1,2]){
    const name=mode===1?"balls":"bombs";
    const {trace,plan,practiceFrame,paula}=JSON.parse(readFileSync(process.argv[2]+"/ik-"+name+"/report.json"));
    assert.ok(practiceFrame);
    const addresses=plan.watch.flatMap(([a,n])=>Array.from({length:n},(_,i)=>a+i));
    const offset=a=>2+addresses.indexOf(a);
    const first=trace.find(r=>r[0]>practiceFrame+100&&r[offset(0x70b+(mode===1?3:0))]===1)[0];
    e.practice(mode);
    while(e.brief())e.step(0,30,2);
    let count=0,matched=0,miss;
    const sounds=[];
    for(const r of trace){
        const t=r[0]-first;
        if(t<0)continue;
        if(t>=(mode===1?160:236))break;
        e.step(0,30,2);
        if(e.state(7))sounds.push([r[0],cues[e.state(7)-1][0],e.effect_period()]);
        const p=new Int32Array(e.memory.buffer,e.projectiles(),80);
        for(let i=0;i<(mode===1?2:1);i++){
            const slot=mode===1?3-i:i;
            if(!r[offset(0x70b+slot)])continue;
            const byte=a=>r[offset(a+slot)];
            const expected=[256*byte(0x6ed)+byte(0x6e3),256*byte(0x6c5)+byte(0x6bb)];
            const actual=[p[i*8],p[i*8+1]];
            if(mode===2){expected.push(byte(0x751));actual.push(p[i*8+7]);}
            count++;
            if(expected.every((v,k)=>v===actual[k]))matched++;
            else miss??={field:r[0],expected,actual};
        }
    }
    const manifest=JSON.parse(readFileSync(process.argv[2]+"/ik-plus/manifest.json"));
    const expectedSounds=new Map();
    let hi,slot;
    for(const [frame,ch,reg,v] of paula){
        if(ch!==3||frame<first||frame>=first+(mode===1?160:236))continue;
        if(reg==="LCH")hi=v;
        if(reg==="LCL")slot=manifest.sfx.find(s=>s.data.address===hi*65536+v)?.slot;
        if(reg==="PER"&&v>1&&slot!==undefined)expectedSounds.set(frame,[frame,slot,v]);
    }
    assert.deepEqual(sounds,[...expectedSounds.values()]);
    console.log(name,{matched,count,miss,sounds});
    if(!count||miss)process.exitCode=1;
}
