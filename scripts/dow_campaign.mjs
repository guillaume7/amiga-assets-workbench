import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {coach} from "../assets/browser/dow_coach.mjs";
const {module,instance:{exports:e}}=await WebAssembly.instantiate(read((process.argv[2]||".local/library")+"/dogs-of-war/shooter.wasm"));
const root=process.argv[2]+"/dogs-of-war/";
const maps=JSON.parse(read(root+"visual.json")).missions;
const drive=coach(e,module),a=new Int32Array(e.memory.buffer,e.entities(),8);
const inventory=()=>Array.from({length:29},(_,i)=>e.kit(3,i));
const mask=new Uint8Array(e.memory.buffer,e.obstacles(),12*288);
const stage=read(root+"dow-stage.bin");
let count=0,bank=10000;
for(const [id,m] of maps.entries()){
    if(!m.sections.length)continue;
    const body=read(root+m.file).subarray(28);
    new Uint8Array(e.memory.buffer,e.mission_data(),body.length).set(body);
    mask.fill(0);
    m.sections.flat().forEach((cell,i)=>{
        for(const o of cell.overlays)if(o.tile<=125)
            mask[(284-2*Math.floor(i/3)+o.y/16)*12+i%3*4+o.x/16]=1;
    });
    const loadout=inventory(),lives=a[4],score=e.status(1);
    e.load_mission(body.length);e.patrols(1);e.auto_shop(1);
    assert.equal(e.campaign_start(4832,id),++count);
    if(id){assert.deepEqual(inventory(),loadout);assert.equal(a[4],lives);assert.equal(e.status(1),score);}
    const reward=stage.readUInt32BE(0xa422+id*4);
    if(!id)bank-=e.kit(2,2)+10*e.kit(2,19);
    assert.equal(e.kit(0,0),bank+reward/2);
    const cost=e.outfit();bank+=reward-cost;
    drive.reset();
    let hits=0;
    while(e.status(5)<26000&&!e.status(2)){
        drive();if(e.status(4)&4)hits++;
    }
    console.log({id,ticks:e.status(5),cost,bank,lives:a[4],hits,score:e.status(1),outcome:e.status(2)});
    assert.equal(e.status(2),1);assert.equal(e.kit(0,0),bank);
}
assert.equal(count,10);assert.equal(a[4],3);
