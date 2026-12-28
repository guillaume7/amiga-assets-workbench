// Feed identical physical inputs to WASM. The emulator RAM is read only for scoring.
import {readFileSync} from "node:fs";
const {trace,plan}=JSON.parse(readFileSync(process.argv[2]));
const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync((process.env.COLLECTION||".local/library")+"/ik-plus/duel.wasm"));
const addresses=plan.watch.flatMap(([a,n])=>Array.from({length:n},(_,i)=>a+i));
const fields=[0x67d,0x680,0x683].map(a=>addresses.indexOf(a));
if(!trace?.length||fields.some(i=>i<0))throw Error("Need a fight trace with $67d..$685");
e.karate_mode();e.reset();
const total=[0,0,0],first=[null,null,null];
const start=trace.find(r=>r[1]&16)[0]+8;
let count=0,last;
for(const [frame,keys,...ram] of trace){
    if(last!==undefined&&frame!==last+1)throw Error("Non-contiguous trace");
    last=frame;
    e.step(keys,30,2);
    if(frame<start)continue;
    count++;
    const roster=new Int32Array(e.memory.buffer,e.roster(),30);
    for(let i=0;i<3;i++){
        const expected=fields.map(k=>ram[k+i]);
        const flip=+(roster[i*10+3]<0);
        const actual=[e.pose_id(i),(e.origin(i)+32-80*flip)/2,flip];
        if(expected.every((n,j)=>n===actual[j]))total[i]++;
        else first[i]??={frame,expected,actual};
    }
}
console.log(JSON.stringify({count,total,first}));
if(process.argv.includes("--strict")&&(!count||first.some(Boolean)))process.exitCode=1;
