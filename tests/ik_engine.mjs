// Run with node tests/ik_engine.mjs after building duel.wasm.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const bytes=readFileSync((process.argv[2]||".local/library")+"/ik-plus/duel.wasm");
const {instance:{exports:e}}=await WebAssembly.instantiate(bytes);
e.karate_mode();
e.reset();
e.step(16,30,2);
const cues=[];
for(let f=1;f<=98;f++){
    e.step(0,30,2);
    if(e.state(7))cues.push([f,e.state(7)]);
}
assert.deepEqual(cues,[[8,4],[92,5],[98,6]]);
assert.equal(e.state(1),1500);
e.step(0,30,2);
assert.equal(e.state(1),1499);
const src=new Uint32Array(e.memory.buffer,e.pal_buffer(),720*568);
for(let i=0;i<src.length;i++)src[i]=i;
const dst=new Uint32Array(e.memory.buffer,e.pal_frame(),320*200);
for(let i=0;i<dst.length;i++)
    assert.equal(dst[i],(53+2*Math.floor(i/320))*720+43+2*(i%320));

// Up, up-forward, forward, down-forward, down, down-back, back, up-back.
for(const [i,key] of [4,6,2,10,8,9,1,5].entries()){
    const mirror=(key&12)|((key&1)<<1)|((key&2)>>1);
    for(const fire of [0,16]){
        assert.equal(e.command(key|fire,0),i+1+fire/2);
        assert.equal(e.command(mirror|fire,1),i+1+fire/2);
    }
}
e.reset();e.step(16,30,2);
for(let f=3051;f<=3258;f++){
    e.step(f>=3130&&f<3170?6:f>=3190&&f<3240?18:0,30,2);
    const pose=new Map([[3058,48],[3083,49],[3108,48],[3128,0],[3133,15],
        [3138,20],[3173,15],[3178,0],[3193,13],[3198,7],[3203,14],
        [3243,7],[3248,13],[3253,0]]);
    if(pose.has(f))assert.equal(e.pose_id(0),pose.get(f),"PAL frame "+f);
}
assert.equal(e.origin(0),46);
for(const mode of [1,2]){
    e.practice(mode);
    assert.equal(e.brief(),125);
    for(let n=0;n<125;n++)e.step(0,30,2);
    assert.equal(e.brief(),0);
    for(let frame=0;frame<(mode===2?840:480);frame++){
        e.step(frame%40<20?10:0,30,2);
        assert.ok(e.pose_id(0)<85);
        assert.ok([24,35,34,58].includes(e.shield_info(0)));
    }
    assert.equal(e.state(0),1);
}

// Opening sequence and seeded random arithmetic, independent of browser timing.
e.ik_seed(0,0x1b5b,0xb0c9,0xeff1);
assert.deepEqual([e.ik_random(2),e.ik_random(2)],[6252,58401]);
e.reset();
for(let frame=3050;frame<=4695;frame++){
    const input=frame<3062||frame>=3450&&frame<3460?16:
        frame>=3750&&frame<3790?2:frame>=3840&&frame<3860?18:0;
    e.step(input,30,2);
    if(frame===3900)assert.deepEqual([0,1,2].map(e.pose_id),[43,6,22]);
    if(frame===4100){
        assert.equal(e.state(0),2);
        assert.equal(e.match_over(),1);
        assert.deepEqual([0,1,2].map(e.score_for),[0,2200,200]);
        assert.deepEqual([0,5,10,15].map(e.referee_pose),[70,71,72,71]);
    }
}
assert.equal(e.state(0),4);
const ascii=(ptr,n)=>String.fromCharCode(...new Uint8Array(e.memory.buffer,ptr,n));
assert.equal(ascii(e.initials_ptr(),9),"WHYNOTTRY");
assert.equal(ascii(e.belt_ptr(100),8),"YELLOW<1");
for(let n=0;n<1200;n++)e.step(0,30,2);
assert.equal(e.state(0),0);

// Left approach followed by down-left must actually propel the lit bomb.
e.practice(2);
while(e.brief())e.step(0,30,2);
for(let f=0;f<=60;f++)e.step(f<51?1:9,30,2);
const bomb=new Int32Array(e.memory.buffer,e.projectiles(),8);
assert.equal(e.pose_id(0),21);
assert.equal(bomb[6],4);
assert.ok(bomb[2]<0 && bomb[3]<0);
assert.equal(e.state(4),1);
assert.equal(e.score_for(0),100);
