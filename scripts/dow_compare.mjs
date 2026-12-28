import {readFileSync as read} from "node:fs";
const rows=JSON.parse(read(0));
const {instance:{exports:e}}=await WebAssembly.instantiate(read((process.argv[2]||".local/library")+"/dogs-of-war/shooter.wasm"));
const b=read(process.argv[2]+"/dogs-of-war/mission-00.bin").subarray(28);
new Uint8Array(e.memory.buffer,e.mission_data(),b.length).set(b);
e.load_mission(b.length);e.start(4608,0);
const a=new Int32Array(e.memory.buffer,e.entities(),149*8);
let matches=0,first,count=0;
for(const [t,row] of rows.entries()){
    const camera=e.status(0),actors=[];
    e.path_tick();
    for(let i=1;i<=25;i++){
        const k=i*8;
        if(a[k+4])actors.push([i-1,(a[k]>>8)-8,(a[k+1]>>8)-camera-11,a[k+3]]);
    }
    const result=[e.dispatch_state(0),actors];
    count+=row[1].length;
    if(JSON.stringify(row)===JSON.stringify(result))matches++;
    else first??={t,expected:row,actual:result};
}
console.log(JSON.stringify({ticks:rows.length,count,matches,first}).slice(0,480));
if(first||!count)process.exitCode=1;
