// Isolate the arithmetic from scheduling by supplying the live clock at entry.
import {readFileSync} from "node:fs";
const {instructions}=JSON.parse(readFileSync(process.argv[2]));
const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync((process.env.COLLECTION||".local/library")+"/ik-plus/duel.wasm"));
let count=0,start,first=null;
for(const row of instructions){
    if(row[1]===0x786a){
        start=row;
        if(!count){
            const word=i=>row[i]*256+row[i+1];
            e.ik_seed(word(12),word(14),word(16),word(18));
        }
    }
    if(row[1]!==0x78b8)continue;
    if(!start)throw Error("Missing RNG entry");
    const actual=e.ik_random(start[20]),expected=row[3]&65535;
    if(actual!==expected)first??={frame:row[0],count,expected,actual};
    count++;start=null;
}
if(!count||first)throw Error(JSON.stringify({count,first}));
console.log(count,"matching RNG returns");
