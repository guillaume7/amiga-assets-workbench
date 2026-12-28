// Compare independent WASM outputs to contiguous PAL RAM and Paula captures.
import {readFileSync} from "node:fs";
import {cues} from "../assets/browser/ik_sound.mjs";
const root=process.argv[2];
const read=name=>JSON.parse(readFileSync(root+"/"+name+".json"));
const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync((process.env.COLLECTION||".local/library")+"/ik-plus/duel.wasm"));
const {trace,plan}=read("ik-scenery/report");
const offset=2+plan.watch.flatMap(([a,n])=>Array.from({length:n},(_,i)=>a+i)).indexOf(0x188e8);
if(offset<2)throw Error("Missing reflection offsets");
e.karate_mode();e.reset();
let first,rows=0,errors=0,last;
for(const r of trace){
    if(last!==undefined&&r[0]!==last+1)throw Error("Missing PAL field");
    last=r[0];
    e.step(r[1],30,2);
    if(r[0]<3059)continue;
    for(let y=0;y<21;y++){
        const expected=r[offset+2*y+1]/16,actual=e.wave_row(y);
        rows++;
        if(expected!==actual){errors++;first??={frame:r[0],y,expected,actual};}
    }
}
console.log("Reflection rows",{rows,errors,first});
const replay=read("ik-ai-check/report");
const slots=new Map(read("ik-plus/manifest").sfx.map(s=>[s.data.address,s.slot]));
const events=new Map();
let hi,slot;
for(const [frame,ch,reg,value] of replay.paula){
    if(ch!==3)continue;
    if(reg==="LCH"){hi=value;slot=undefined;}
    if(reg==="LCL")slot=slots.get(hi*65536+value);
    if(reg==="PER"&&value>1&&slot!==undefined)events.set(frame,[slot,value]);
}
e.reset();
const actual=[];
for(const [frame,keys] of replay.trace){
    e.step(keys,30,2);
    if(e.state(0)===4)break;
    if(e.state(7)){
        const [slot,fallback]=cues[e.state(7)-1];
        actual.push([frame,slot,e.effect_period()||fallback]);
    }
}
const expected=Array.from(events,([f,pair])=>[f,...pair]);
const starts=actual.filter(([frame,slot])=>events.get(frame)?.[0]===slot);
const exact=starts.filter(([frame,,period])=>events.get(frame)[1]===period);
console.log("Channel 3 before exhibition",{original:expected.length,standalone:actual.length,
    matchingStarts:starts.length,matchingPeriodsAtThoseStarts:exact.length});
if(process.argv.includes("--verbose"))console.log({expected,actual});
if(!rows||!events.size||errors)process.exitCode=1;
