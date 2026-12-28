import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
const refs=JSON.parse(read(0));
const {instance:{exports:e}}=await WebAssembly.instantiate(read(process.env.WASM_OUT));
const b=read(process.argv[2]+"/dogs-of-war/mission-00.bin").subarray(28);
new Uint8Array(e.memory.buffer,e.mission_data(),b.length).set(b);
e.load_mission(b.length);
const a=new Int32Array(e.memory.buffer,e.entities(),149*8);
const guns=new Int32Array(e.memory.buffer,e.guns_ptr(),132);
for(const [d,seq] of refs.death.entries()){
    e.start(4832,0);e.test_fall(d);
    for(const frame of seq){e.test_death_step();assert.equal(e.kit(5,0),frame);}
    e.test_death_step();assert.equal(a[4],2);
}
console.log("Death frames",refs.death.flat().length);
for(const [i,spec] of refs.weapons.entries()){
    assert.deepEqual([e.test_spec(i,0),e.test_spec(i,1),e.test_spec(i,2)&255,e.test_spec(i,4)],spec);
}
console.log("Weapon records",refs.weapons.length);
for(const [id,rows] of refs.legs.entries()){
    e.start(4832,0);e.test_leg(1+id*2);
    for(const [t,row] of rows.entries()){
        const camera=e.status(0),actors=[],placed=[];
        e.path_tick();
        for(let i=1;i<=25;i++){
            const k=i*8;
            if(a[k+4])actors.push([i-1,((a[k]>>8)+92)&65535,((a[k+1]>>8)-camera+89)&65535,a[k+3]]);
            a[k]+=(id===1?-2:2)*256;
            a[k+1]-=256;
        }
        for(let i=0;i<132;i+=6)if(guns[i+5])placed.push([guns[i],guns[i+1]+64,guns[i+2]]);
        assert.deepEqual([e.dispatch_state(0),actors,placed],row,"Crossing "+id+" tick "+t);
    }
    console.log("Lateral dispatch ticks",rows.length);
}
for(const bank of [0,1]){
    e.start(4832,0);
    e.test_soldier(bank);
    e.step(0,-1,1);
    const poses=new Set();
    for(let t=0;t<40 && a[12];t++){
        assert.equal(a[14],4);
        poses.add(a[11]);
        e.step(0,0,0);
    }
    assert.deepEqual([...poses],[12,13,14,15,16].map(n=>n+17*bank));
    assert.equal(a[12],0);
}
console.log("Both infantry banks fall through five poses after a bullet hit");

// Fire directly into a crossing emplacement and follow its effects as it scrolls.
for(const small of [false,true]){
    e.start(4832,0);e.test_leg(1);
    const k=small?36:0,fx=121*8;
    guns.set([small?243:234,86,139,100,0,1],k);
    e.step(0,-1,1);
    assert.ok(e.status(4)&8);
    assert.equal(e.status(1),small?100:1000);
    if(small)assert.equal(guns[k+5],0);
    else assert.equal(guns[k],239);
    const offset=a[fx]-guns[k+1]*256;
    for(let i=0;i<45;i++){
        const t=i>>1;
        if(t<15){
            assert.equal(a[fx+4],1);
            assert.equal(a[fx+3],Math.floor(t/3));
            assert.equal(a[fx]-guns[k+1]*256,offset);
        }else assert.equal(a[fx+4],0);
        if(!small){
            assert.equal(a[fx+20],+(t<22));
            if(t<22)assert.equal(a[fx+19],Math.floor(t/2));
        }
        e.step(-1,0,0);
    }
}
console.log("Passed scrolling wreck, fireball and debris lifetimes");

// Hold the scripted guard behind a wall, then expose the player.
e.patrols(1);
e.start(4500,0);
e.test_soldier(0);
a[9]=a[1]-64*256;
const guardStart=a.slice(8,10);
const terrain=new Uint8Array(e.memory.buffer,e.obstacles(),12*288);
const row=((a[1]>>8)-32)>>4;
terrain.fill(1,row*12,row*12+12);
for(let t=0;t<42;t++)e.step(0,0,0);
assert.deepEqual(a.slice(8,10),guardStart);
assert.equal(a[26*8+4],0);
terrain.fill(0);
for(let t=0;t<12;t++)e.step(0,0,0);
assert.notEqual(a[8],guardStart[0]);
assert.equal(a[10],6);
for(let t=0;t<28;t++)e.step(0,0,0);
assert.equal(a[26*8+4],1);
assert.equal(a[27*8+4],1);
assert.equal(a[28*8+4],0);
e.start(4832,0);
e.test_soldier(0);
e.step(0,-1,1);
assert.equal(a[14],4);
for(let t=0;t<40;t++){
    assert.equal(a[12],1);
    assert.equal(a[15],t>>1);
    e.step(0,0,0);
}
assert.equal(a[12],0);
console.log("Passed occlusion, strafing, two-shot burst and enhanced fall");

// Empty event stream. Stationary guards retain their real collision boxes.
e.load_mission(22);e.patrols(0);
function guardAt(x,y){
    e.test_soldier(0);
    a[8]=a[0]+x*256;a[9]=a[1]+y*256;
}
e.start(4832,0);
e.buy(8);e.buy(27);e.grenade(1);
e.step(0,-1,1);
assert.equal(a[215],4);
assert.equal(e.kit(3,27),4);
assert.equal(e.kit(3,19),1000);
for(let t=1;t<27;t++)e.step(0,0,0);
assert.equal(a[212],1);
e.step(0,0,0);
assert.equal(a[212],0);assert.ok(e.status(4)&8);
e.start(4832,0);e.buy(8);e.buy(27);e.grenade(1);
a[0]=16*256;
e.step(-1,0,1);e.step(0,0,0);
assert.ok(a[210]>0,"grenade rebounds from wall");
e.start(4832,0);e.buy(8);e.buy(27);
e.step(0,0,0);
guardAt(0,-12);
a.set([a[0]+17*256,a[1]-12*256,0,0,1,0,3,0],16);
a.set([a[0]+40*256,a[1]-12*256,0,0,1,0,3,0],24);
// Run on the even half-tick to isolate impact from the guards' path scripts.
e.grenade(1);e.step(0,-1,1);
assert.equal(a[14],4);assert.equal(a[22],4);assert.equal(a[30],3);
console.log("Passed M203 fuse, ricochet, splash boundary and independent ammo");
e.start(4832,0);e.buy(17);e.buy(28);
guardAt(0,-40);
for(let t=0;t<24;t++)e.step(0,-1,+(t===0));
assert.equal(a[14],4);assert.equal(a[212],0);assert.equal(e.kit(3,28),49);
e.start(4832,0);e.buy(8);e.buy(27);
guardAt(0,-60);e.pilot();
assert.equal(e.kit(3,27),5,"save grenades on isolated infantry");
assert.equal(e.kit(3,19),999);
e.start(4832,0);e.buy(8);e.buy(27);e.step(0,0,0);
guardAt(0,-60);
for(let i=2;i<=3;i++)a.set([a[0]+(i===2?14:-14)*256,a[1]-60*256,0,0,1,0,3,0],8*i);
const balance=e.kit(0,0);
e.pilot();
assert.equal(e.kit(7,0),1,"choose M203 for a tight group");
assert.equal(e.kit(3,27),4);assert.equal(e.kit(0,0),balance);
console.log("Passed flame reach and duration, pilot ammo economy and group targeting");

// Camera, hero and a stationary guard must move together at every subframe.
e.patrols(0);
for(const leg of [0,1,3]){
    e.start(4832,0);e.test_leg(leg);
    a[1]=(e.status(0)+110)*256;
    e.test_soldier(0);
    const side=e.crossing(0),cx=a[0],cam=e.status(0);
    e.step(side,side?0:-1,0);
    const snapshot=a.slice();
    for(let fraction=0;fraction<=256;fraction+=16){
        const view=new Int32Array(e.memory.buffer,e.view(fraction),54);
        const shift=side?-2*side*fraction:0;
        assert.equal(view[0],cam*256-(side?0:fraction));
        assert.equal(view[1],side*2*(256-fraction)||0);
        assert.equal(view[2],cx+shift+side*3*fraction);
        assert.equal(view[3],110*256-(side?0:2*fraction));
        assert.equal(view[4],cx+shift);
        assert.equal(view[5],98*256+(side?0:fraction));
    }
    assert.deepEqual(a,snapshot);
}
console.log("Passed synchronized scrolling in three directions at 17 subframes");

// Carry a real life loss across a contract transition in a controlled field.
const testMap=new Uint8Array(e.memory.buffer,e.mission_data(),28);
testMap.fill(0);testMap[9]=22;testMap.set([184,254,78,248,0,255],22);
e.load_mission(28);
e.campaign_start(4832,0);
e.test_fall(0);
for(let i=0;i<40&&e.kit(5,0)>=0;i++)e.test_death_step();
assert.equal(a[4],2);
e.step(0,0,0);
assert.equal(e.status(2),1);
assert.equal(e.campaign_start(4832,1),2);
assert.equal(a[4],2);
assert.equal(e.campaign_start(4832,2),0,"no skipping unpaid objectives");
console.log("Passed campaign life loss carryover");
