import {readFileSync as read} from "node:fs";
const root=process.argv[2],{plan,trace}=JSON.parse(read(root+"/dow-field/report.json"));
const {instance:{exports:e}}=await WebAssembly.instantiate(read((process.argv[2]||".local/library")+"/dogs-of-war/shooter.wasm"));
const b=read(root+"/dogs-of-war/mission-00.bin").subarray(28);
new Uint8Array(e.memory.buffer,e.mission_data(),b.length).set(b);
const mask=new Uint8Array(e.memory.buffer,e.obstacles(),12*288);
const cells=JSON.parse(read(root+"/dogs-of-war/visual.json")).missions[0].sections.flat();
cells.forEach((c,i)=>{for(const o of c.overlays)if(o.tile<=125)mask[(284-2*Math.floor(i/3)+o.y/16)*12+i%3*4+o.x/16]=1;});
e.load_mission(b.length);e.start(4832,0);
const a=new Int32Array(e.memory.buffer,e.entities(),149*8);
const addresses=plan.watch.flatMap(([p,n])=>Array.from({length:n},(_,i)=>p+i));
const total=[0,0,0,0,0],first=[];
let count=0;
for(const r of trace){
    if(r[0]<=7000||r[0]>7273)continue;
    const byte=p=>r[2+addresses.indexOf(p)],w=p=>byte(p)*256+byte(p+1);
    e.step(0,-1,0);count++;
    const expected=[[w(0x362),w(0x364)],[w(0x306),byte(0x1e3e)],[w(0x1e42)-0xab14],w(0x49c)?[w(0x498),w(0x49a),w(0x4a0)]:[]];
    const actual=[[(a[0]>>8)+52,(a[1]>>8)-e.status(0)-11],[223+4608-e.status(0),e.dispatch_state(1)],[e.dispatch_state(0)],a[12]?[(a[8]>>8)+92,(a[9]>>8)-e.status(0)+89,a[11]]:[]];
    expected.push([w(0x366)]);actual.push([e.walk_pose(a[2],a[3])]);
    expected.forEach((v,i)=>{if(JSON.stringify(v)===JSON.stringify(actual[i]))total[i]++;else first[i]??=[r[0],v,actual[i]];});
}
console.log({count,total,first:JSON.stringify(first)});
if(count!==273||first.length)process.exitCode=1;
const gun=JSON.parse(read(root+"/dow-gun/report.json"));
const index=2+gun.plan.watch.flatMap(([p,n])=>Array.from({length:n},(_,i)=>p+i)).indexOf(0x1098);
e.start(4832,0);
let samples=0,errors=0;
for(const r of gun.trace){
    if(r[0]<=7000||r[0]>7191)continue;
    // Isolate hostile fire, without the custom player's return fire.
    e.step(0,r[0]<=7090?-1:0,0);
    if(r[0]<7141)continue;
    const w=i=>r[index+i]*256+r[index+i+1];
    const expected=[w(0),w(2),w(4),w(6),+!!w(8),w(12)];
    const actual=[(a[208]>>8)+100,(a[209]>>8)-e.status(0)+100,a[210]>>8,a[211]>>8,a[212],Math.max(0,a[213])];
    if(!expected.every((v,i)=>actual[i]===v)){
        if(!errors)console.log(r[0],expected,actual);
        errors++;
    }
    samples++;
}
console.log({samples,errors});
if(samples!==51||errors)process.exitCode=1;
// Exercise the real mission branch of the controls even with a weapon cooldown.
e.start(4832,0);
const anchor=a.slice(0,2);
for(const [d,[x,y]] of [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]].entries()){
    for(let i=0;i<6;i++){
        e.step(x,y,1);
        if(a[0]!==anchor[0]||a[1]!==anchor[1]||a[2]!==d)throw Error("Aim lock");
    }
}
e.step(1,0,0);
if(a[0]<=anchor[0]||(e.status(4)&1))throw Error("Release");
// Isolate the final trigger and contact rectangle from navigation and damage.
const maps=JSON.parse(read(root+"/dogs-of-war/visual.json")).missions;
let tested=0;
for(const [id,m] of maps.entries()){
    if(!m.sections.length)continue;
    const body=read(root+"/dogs-of-war/"+m.file).subarray(28);
    new Uint8Array(e.memory.buffer,e.mission_data(),body.length).set(body);
    e.load_mission(body.length);e.start(4832,id);
    mask.fill(0);
    for(let i=0;i<20000&&e.objective(0)<0;i++){
        a[4]=6;
        const side=e.crossing(0);e.step(side,side?0:-1,0);
    }
    if(e.objective(0)<0||e.objective(0)>11)throw Error("Missing target "+id);
    const x=e.objective(1),y=e.objective(2)+e.status(0);
    for(const [i,c] of m.sections.flat().entries())for(const o of c.overlays){
        if(o.tile<=125)mask[(284-2*Math.floor(i/3)+o.y/16)*12+i%3*4+o.x/16]=1;
    }
    const queue=[287*12+6],seen=new Set(queue);
    let ok=false;
    for(const tile of queue){
        const tx=tile%12,ty=Math.floor(tile/12);
        if(tx*16+8>x&&tx*16+8<=x+32&&ty*16+8>=y-19+5&&ty*16+8<=y+31+5)ok=true;
        for(const v of [tile-12,tile+12,tile-1,tile+1]){
            if(v>=0&&v<mask.length&&Math.abs(v%12-tx)<=1&&!mask[v]&&!seen.has(v)){
                seen.add(v);queue.push(v);
            }
        }
    }
    if(!ok)throw Error("Unreachable target grid "+id);
    // The target may spawn during a fall. Finish the current life before contact.
    for(let i=0;i<64&&e.kit(5,0)>=0;i++)e.step(0,0,0);
    if(e.kit(5,0)>=0)throw Error("Stuck death animation "+id);
    a[0]=(x+16)*256;a[1]=(y+11)*256;
    for(let i=0;i<2;i++)e.step(0,0,0);
    if(e.status(2)!==1||e.status(1)!==2000)throw Error("Objective contact "+id);
    tested++;
}
console.log({objectives:tested});
