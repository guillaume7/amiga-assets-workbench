import {readFileSync as read} from "node:fs";
import {coach} from "../assets/browser/dow_coach.mjs";
import assert from "node:assert/strict";
const module=await WebAssembly.compile(read((process.argv[2]||".local/library")+"/dogs-of-war/shooter.wasm"));
const root=process.argv[2]+"/dogs-of-war/";
const maps=JSON.parse(read(root+"visual.json")).missions;
const results=[];
for(const [id,m] of maps.entries()){
 if(!m.sections.length||process.argv[3]&&!process.argv.slice(3).includes(String(id)))continue;
 const e=new WebAssembly.Instance(module).exports;
 const body=read(root+m.file).subarray(28);
 new Uint8Array(e.memory.buffer,e.mission_data(),body.length).set(body);
 const mask=new Uint8Array(e.memory.buffer,e.obstacles(),12*288);
 m.sections.flat().forEach((cell,i)=>{
    for(const o of cell.overlays)if(o.tile<=125)
        mask[(284-2*Math.floor(i/3)+o.y/16)*12+i%3*4+o.x/16]=1;
 });
 e.load_mission(body.length);e.start(4832,id);e.patrols(1);e.auto_shop(1);
 const drive=coach(e,module),a=new Int32Array(e.memory.buffer,e.entities(),8);
 const credits=e.kit(0,0),view=[0,0,0],total=[0,0,0];
 const sections=new Set();
 let run=0,steps=0,starts=0,singles=0,shots=0;
 while(e.status(5)<24000&&!e.status(2)){
    const side=e.crossing(0),cam=e.status(0),travel=e.crossing(1),x=a[0],y=a[1];
    sections.add(e.crossing(2));
    drive();
    assert.equal(a[4],3,"life lost in slot "+id+" tick "+e.status(5));
    assert.equal(e.kit(5,0),-1,"hit in slot "+id+" tick "+e.status(5));
    assert.ok(e.kit(0,0)>=1200);
    if(e.status(4)&1)shots++;
    if(!(e.status(5)&1))continue;
    const scroll=side?travel!==e.crossing(1):cam!==e.status(0);
    if(scroll){
        const j=side+1;
        if(side===0?a[1]/256-e.status(0)>=200*2/3:side<0?a[0]/256>=128:a[0]/256<64)view[j]++;
        total[j]++;
    }
    if(x!==a[0]+(scroll?side*512:0)||y!==a[1]){
        if(!run++)starts++;
        steps++;
    }else{if(run===1)singles++;run=0;}
 }
 if(run===1)singles++;
 const coverage=view.map((v,i)=>+(v*100/total[i]).toFixed(2));
 const result={slot:id,ticks:e.status(5),lives:a[4],kills:e.status(6),shots,
    spent:e.orders(1),credits:e.kit(0,0),steps,starts,singles,
    west:coverage[0],north:coverage[1],east:coverage[2]};
 results.push(result);
 assert.equal(e.kit(0,0)+e.orders(1),credits);
 assert.ok(e.orders(0)>0);
 assert.equal(sections.size,7);
 assert.equal(e.status(2),1,"mission did not finish in slot "+id);
 assert.ok(coverage.every(p=>p>=90),"trailing thirds in slot "+id+" "+coverage);
 assert.ok(steps/starts>9&&singles<100,"stop-start gait in slot "+id);
 e.start(4832,id);e.auto_shop(0);drive.reset();
 for(let i=0;i<80;i++)drive();
 assert.equal(e.orders(0),0);
 assert.equal(e.kit(0,0),credits);
 assert.equal(e.kit(3,13),0);
}
assert.equal(results.length,process.argv[3]?process.argv.length-3:10);
console.log(JSON.stringify(results,null,2));
