import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync((process.argv[2]||".local/library")+"/dogs-of-war/shooter.wasm"));
const a=new Int32Array(e.memory.buffer,e.entities(),149*8);
const directions=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
e.start(4608,0);
const initial=a.slice(0,2);
for(const [d,[x,y]] of directions.entries()){
    for(let i=0;i<6;i++){
        e.step(x,y,1);
        assert.equal(a[2],d);
        assert.deepEqual(a.slice(0,2),initial);
        assert.equal(e.status(4)&1,+!i);
    }
}
e.step(0,0,1);assert.equal(a[2],7);
e.step(1,0,0);assert.ok(a[0]>initial[0]);assert.equal(e.status(4)&1,0);
e.start(4608,0);
for(let f=0;f<45;f++)e.step(0,-1,1);
assert.equal(e.status(1),100);
e.start(4608,0);
for(let i=0;i<5000&&!e.status(2);i++)e.step(0,0,0);
assert.equal(e.status(2),2);
console.log("Passed turning, fire lock, release, hit, defeat and restart");
// Short range for the end-of-map gun and extraction trigger.
e.start(224,0);
for(let f=0;f<80;f++)e.step(0,-1,1);
assert.ok(e.status(1)>=600);
for(let f=0;f<130;f++)e.step(0,-1,0);
assert.equal(e.status(2),1);

// Exercise the mission weapon, with an empty event stream and no obstacles.
e.load_mission(22);
for(const [d,[x,y]] of directions.entries()){
    e.start(4832,0);
    const [cx,cy]=a;
    for(let t=0;t<12;t++){
        e.step(x,y,1);
        assert.equal(a[2],d);
        assert.equal(a[0],cx);assert.equal(a[1],cy);
        assert.equal(e.status(4)&1,+(t%6===0));
        const u=(a[208]-cx)/256,v=(a[209]-cy)/256;
        assert.equal(Math.sign(u),x);assert.equal(Math.sign(v),y);
        assert.ok(u*y===v*x);
        assert.ok(Math.abs(Math.hypot(u,v)-(12+4*(t+1)))<0.003);
    }
}
console.log("Passed mission muzzle, direction, radius and cadence in all eight directions");

// Primary Amiga pose numbers. The green uniform uses the parallel bank 40 lower.
const starts=[40,68,52,56,44,60,48,64];
for(const [d,[x,y]] of directions.entries()){
    e.start(4832,0);
    a[1]=(e.status(0)+110)*256; // Leave room to complete a full southward cycle.
    for(let t=0;t<20;t++){
        e.step(x,y,0);
        const phase=Math.min(3,Math.floor(t%18/4));
        assert.equal(e.walk_pose(a[2],a[3]),starts[d]+phase);
    }
}
e.step(0,-1,0);
assert.equal(e.walk_pose(a[2],a[3]),40);
console.log("Passed eight walking cycles and upper-left to forward turn");

e.start(4832,0);
assert.equal(e.kit(3,19),1000);
e.clear_kit();
assert.equal(e.kit(0,0),16500);
assert.equal(e.buy(0),1);
assert.equal(e.buy(21),1);
assert.equal(e.kit(0,0),16335);
let fired=0;
for(let i=0;i<230;i++){
    e.step(0,-1,1);
    if(e.status(4)&1)fired++;
}
assert.equal(fired,100);
assert.equal(e.kit(3,21),0);
console.log("Passed Colt purchase, ammunition depletion and empty trigger");

for(const [x,y] of directions){
    e.start(4832,0);
    e.clear_kit();
    assert.equal(e.buy(13),1);
    assert.equal(e.buy(23),1);
    a[1]=(e.status(0)+110)*256;
    const stock=e.kit(3,23);
    for(let t=0;t<8;t++){
        e.step(x,y,1);
        assert.equal(e.kit(3,23),stock-1-(t>>1));
        assert.equal(a[215],2);
        const distance=Math.hypot(a[208]-a[0],a[209]-a[1])/256;
        assert.ok(Math.abs(distance-(22+10*t))<.003);
        assert.ok(Math.abs(Math.hypot(a[210],a[211])/256-10)<.006);
    }
    assert.equal(a[223],1);
}
console.log("Passed M134 50 Hz travel and 25 Hz fire in eight directions");

// Half of each original 40 ms displacement, including the three launchers.
const travel=[2,2,4,12,12,6,6,6,6,6,8,8,6,10,3,3,3,Math.sqrt(12.5)];
for(const [gun,speed] of travel.entries()){
    e.start(4832,0);e.clear_kit();
    assert.equal(e.buy(gun),1,"weapon "+gun);
    assert.equal(e.buy(18+e.kit(4,gun)),1,"ammo "+gun);
    for(let t=1;t<=4;t++){
        e.step(t===1?-1:0,t===1?-1:0,+(t===1));
        assert.equal(a[212],1);
        assert.ok(Math.abs(Math.hypot(a[208]-a[0],a[209]-a[1])/256-(12+t*speed))<.003);
        assert.ok(Math.abs(Math.hypot(a[210],a[211])/256-speed)<.006);
        assert.equal(a[215]>=16,gun>=14&&gun<=16);
    }
}
console.log("Passed projectile speed and render displacement for all 18 weapons");
