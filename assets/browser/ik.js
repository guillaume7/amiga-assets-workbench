import {planar} from "./planar.js";
const $=id=>document.getElementById(id);
const ctx=document.querySelector("canvas").getContext("2d");
ctx.imageSmoothingEnabled=false;
const base="/library/ik-plus/";
const names=["WHITE","RED","BLUE"],colors=["#fff","#ff6860","#7ccaff"];
const keys=["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","KeyZ","KeyX"];
const held=new Map();
const music=new Audio();
fetch(base+"score.json").then(r=>r.json()).then(score=>{
    if(score.tracks[0]?.player_audio)music.src=base+score.tracks[0].player_audio.file;
});
music.loop=true;music.volume=.42;
import {cues} from "./ik_sound.mjs";
const audio=new AudioContext(),samples=new Map();
let effect,lastStart=0;
async function loadSounds(){
    await Promise.all([...new Set(cues.map(c=>c[0]))].map(async slot=>{
        const response=await fetch(base+"sfx-"+String(slot).padStart(2,"0")+".s8");
        if(!response.ok)throw Error("Missing sample "+slot);
        const pcm=new Int8Array(await response.arrayBuffer());
        const buffer=audio.createBuffer(1,pcm.length,44100);
        const channel=buffer.getChannelData(0);
        for(let i=0;i<pcm.length;i++)channel[i]=pcm[i]/128;
        samples.set(slot,buffer);
    }));
}
function stopEffect(){
    effect?.stop();effect=null;lastStart=0;
}
function trigger(id,period){
    const [slot,fallback]=cues[id-1];
    // Paula channel 3 is monophonic. Keep consecutive fields distinct even
    // when the browser processes several PAL ticks in one animation frame.
    const when=Math.max(audio.currentTime,lastStart+.020/Number($("speed").value));
    effect?.stop(when);
    effect=audio.createBufferSource();
    effect.buffer=samples.get(slot);
    effect.playbackRate.value=3546895/((period||fallback)*effect.buffer.sampleRate);
    effect.connect(audio.destination);
    effect.start(when);lastStart=when;
}
let engine,fighters,arena,title,atlas,bonusAtlas,bombAtlas,paused=false,credits=false,tick=0,tap=0,muted=false;
const water=[];
const sprites=new Map(), shadows=new Map();
const hudColors=["#ccc","#e46","#44e"];
function bitmap(str,x,y,color,small=false){
    const h=small?5:8;
    const font=new Uint8Array(engine.memory.buffer,engine.font_address(+small),64*h);
    ctx.fillStyle=color;
    for(const c of str){
        const index=c.charCodeAt(0)-48;
        if(index>=0&&index<64){
            for(let row=0;row<h;row++){
                const bits=font[index*h+row];
                for(let col=0;col<8;col++)if(bits&(128>>col))ctx.fillRect(x+col,y+row,1,1);
            }
        }
        x+=8;
    }
}
const s=i=>engine.state(i);
function text(str,x,y,size=9,color="#fff"){
    ctx.font="bold "+size+"px monospace";ctx.textAlign="center";
    ctx.fillStyle="#000";ctx.fillText(str,x+1,y+1);
    ctx.fillStyle=color;ctx.fillText(str,x,y);
}
function sprite(id,x,y,dir=1,skin=0){
    const pic=sprites.get(id)[skin];
    ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.scale(dir,1);
    ctx.drawImage(pic,-Math.floor(pic.width/2),-pic.height);ctx.restore();
}
async function loadArt(){
    const response=await fetch(base+"visual.json",{cache:"no-store"});
    const {groups}=await response.json();
    const files=new Map();
    await Promise.all([...new Set(groups.map(g=>g.file))].map(async file=>{
        const r=await fetch(base+file);
        if(!r.ok)throw Error("Missing "+file);
        files.set(file,new Uint8Array(await r.arrayBuffer()));
    }));
    const [stage,sheet,logo]=groups;
    const arenaBytes=files.get(stage.file).slice();
    // $af56 clears plane zero under the fighters before the shadow pass.
    for(let y=192;y<200;y++)for(let x=0;x<160;x+=8)
        arenaBytes.fill(0,y*160+x,y*160+x+2);
    arena=planar(arenaBytes,stage,0);
    const bits=new Uint8Array(engine.memory.buffer,engine.wave_data(),144);
    for(let n=0;n<9;n++){
        const tile=document.createElement("canvas");
        tile.width=64;tile.height=21;
        const c=tile.getContext("2d");
        for(let x=0;x<64;x++){
            const offset=n*16+(x>>3),mask=128>>(x&7);
            const index=2+(bits[offset]&mask?4:0)+(bits[offset+8]&mask?8:0);
            for(let y=0;y<21;y++){
                const masked=y===20&&((x>=18&&x<28)||(x>=36&&x<46));
                c.fillStyle=masked?"#000":stage.rowPalettes[78+y][index];
                c.fillRect(x,y,1,1);
            }
        }
        water.push(tile);
    }
    title=planar(files.get(logo.file),logo,0,undefined,true);
    const ink=title.getContext("2d");
    ink.globalCompositeOperation="source-in";
    ink.fillStyle="#f00";ink.fillRect(0,0,160,120);
    ink.globalCompositeOperation="source-over";
    atlas=planar(files.get(sheet.file),sheet,0,stage.rowPalettes[0],true);
    bonusAtlas=planar(files.get(sheet.file),sheet,0,stage.rowPalettes[160],true);
    bombAtlas=planar(files.get(sheet.file),sheet,0,stage.rowPalettes[160].map((c,i)=>i===1?"#000000":c),true);
    const mask=groups.find(g=>g.label==="Fighter shadow masks");
    for(const g of groups.filter(g=>g.strips)){
        const id=Number(g.label.split(" ").pop());
        topY.set(id,g.screenY);
        shadows.set(id,files.get(mask.file).subarray(mask.offset+80*id,mask.offset+80*(id+1)));
        sprites.set(id,g.paletteMaps.map(map=>planar(files.get(g.file),g,0,
            map.map(index=>index===12?"#eeeeee":index===13?"#ee66ee":stage.rowPalettes[g.screenY][index]),true)));
    }
}
function landscape(){
    floorBits.fill(0);
    ctx.drawImage(arena,0,0);
    for(let y=0;y<21;y++)ctx.drawImage(water[engine.wave_row(y)],0,y,64,1,128,78+y,64,1);
}
function card(end){
    ctx.fillStyle="#000";ctx.fillRect(0,0,320,200);
    if(!end&&s(1)<115){
        ctx.drawImage(title,160,121,160,79,80,54,160,79);
    }else{
        const y=end?5:Math.max(3,45-Math.max(0,s(1)-240));
        if(!end&&s(1)<240){
            const h=Math.min(121,s(1)-115);
            ctx.drawImage(title,0,0,160,h||1,80,y,160,h||1);
            return;
        }
        ctx.drawImage(title,0,0,160,121,80,y,160,121);
        if(end)ctx.drawImage(title,0,121,160,79,80,120,160,79);
        else if(y===3){
            text("INTERNATIONAL KARATE +",160,137,13,"#ffd254");
            text("SYSTEM 3   •   1988",160,152);
        }
    }
    if(!end&&tick>280&&tick%90<65)text("PRESS Z TO START",160,186,10,"#ffe98b");
}
const topY=new Map();
// $af90 ORs the mask into plane zero of the eight floor rows.
const floorBits=new Uint8Array(320*8);
function shade(id,origin,dir){
    const mask=shadows.get(id);
    for(let i=0;i<640;i++){
        if(!(mask[i>>3]&(128>>(i&7))))continue;
        const x=origin+(dir>0?i%80:-1-i%80);
        if(x>=0&&x<320)floorBits[320*Math.floor(i/80)+x]=1;
    }
}
// $b012 and $b404 skew the combined bitplane outwards, one word chain at a time.
const chains=[[],[6],[7,3,0],[7,5,3,1,0],[8,6,4,2,1,0],
    [8,7,5,4,2,1,0],[8,7,6,4,3,2,1,0],[8,7,6,5,4,3,2,1,0]];
function drawFloor(){
    for(let y=1;y<8;y++)for(const word of chains[y]){
        const left=y*320,right=left+320,n=16*(word+1);
        floorBits.copyWithin(left,left+1,left+n);
        floorBits.copyWithin(right-n+1,right-n,right-1);
    }
    const tile=ctx.getImageData(0,192,320,8);
    for(let i=0;i<floorBits.length;i++)if(floorBits[i]){
        const j=4*i,v=tile.data[j];
        tile.data[j]=tile.data[j+1]=tile.data[j+2]=v===102||v===34?51:v===136?0:v;
    }
    ctx.putImageData(tile,0,192);
}
// The display buffer trails the active actor records by a few PAL fields.
const displayQueue=[];
function snapshot(){
    return [0,1,2].map(i=>[engine.pose_id(i),fighters[10*i+3],engine.origin(i)]);
}
function pose(i){
    const [id,dir,x]=(displayQueue[0]??snapshot())[i];
    shade(id,x,dir);
    ctx.save();ctx.translate(x,topY.get(id));
    ctx.scale(dir,1);ctx.drawImage(sprites.get(id)[i],0,0);ctx.restore();
}
function referee(lines){
    // $81ec: $874=17 in the match result scene.
    // $8194 gates the mouth cycle by speech ID. $930 advances every five fields.
    const id=s(0)===2?engine.verdict_pose():engine.referee_pose(tick);
    ctx.drawImage(sprites.get(id)[0],144,topY.get(id));
    const height=22, width=Math.max(116,4+8*Math.max(...lines.map(line=>line.length)));
    const left=160-width/2;
    ctx.fillStyle="#ccc";
    ctx.fillRect(left,117,width,height);
    for(let i=0;i<6;i++)ctx.fillRect(153+i,139+i,7-i,1);
    const small=lines.length!==1;
    ctx.textAlign="left";
    lines.forEach((line,i)=>{
        const x=small?left+2:160-line.length*4;
        const y=small?119+6*i:124;
        const name=names.findIndex(n=>line.startsWith(n+" "));
        bitmap(line,x,y,small?"#000":"#000077",small);
        if(name>=0){
            ctx.fillStyle=["#fff","#e00","#00e"][name];
            bitmap(names[name],x,y,ctx.fillStyle,small);
        }
    });
}
function verdict(){
    const rank=[0,1,2].sort((a,b)=>engine.points_for(b)-engine.points_for(a)||engine.score_for(b)-engine.score_for(a));
    const [a,b,c]=rank.map(i=>names[i]);
    if(s(1)<=365)return [engine.match_over()?"MATCH OVER":"NEXT BONUS"];
    if(engine.points_for(rank[0])===engine.points_for(rank[2]))
        return ["YOU ARE ALL OF","EQUAL ABILITY","SO PLAY ON"];
    if(s(3)<0)return [a+" AND "+b,"ARE EQUAL FIRST",c+" IS OUT"];
    return [a+" WINS",b+" STAYS IN",c+" IS OUT"];
}
function fight(demo=false){
    landscape();
    hud(demo);
    if(!demo)for(let i=0;i<3;i++)pose(i);
    if(s(0)===2&&s(1)<=615)referee(verdict());
}
function hud(demo=false){
    ctx.fillStyle="#000";ctx.fillRect(0,0,320,16);
    for(let i=0;i<3;i++){
        const points=engine.points_for(i);
        for(let j=0;j<6;j++){
            bitmap("<",i*80+j*8,0,j<points?hudColors[i]:"#666");
        }
        const digits=String(engine.score_for(i));
        bitmap(digits,i*80+48-8*digits.length,8,hudColors[i]);

    }
    if(!demo)ctx.drawImage(atlas,144,152,16,16,48,0,16,16);
    ctx.drawImage(atlas,0,165,32,5,256,10,32,5);
    ctx.drawImage(atlas,96,165,32,5,288,10,32,5);
    bitmap("LV",224,0,"#a0e");
    bitmap(String(s(2)).padStart(2,"0"),224,8,"#a0e");
    const seconds=s(0)===1?Math.ceil(s(1)/50):engine.result_seconds();
    bitmap(demo?"DEMO":"TIME=",256,0,demo?"#666":"#48e");
    bitmap(String(seconds).padStart(2," "),304,0,"#48e");
}
function bonus(){
    landscape();
    hud();
    const block=s(2)===1, dir=engine.shield_info(1), fall=engine.fall_pose();
    if(engine.brief()){
        referee(block?["DEFLECT BALLS FOR","100 POINTS EACH","OR AVOID THEM!"]:
            ["KICK BOMBS OFF FOR","100 POINTS EACH","BEFORE THEY BLOWUP"]);

        return;
    }


    if(block&&fall)sprite(fall,160,192);
    else if(block){
        // $c452 writes the actor and shield coordinates separately.
        const id=engine.shield_info(0),origin=engine.shield_info(6)+(dir<0?80:0);
        shade(id,origin,dir);
        ctx.save();ctx.translate(origin,topY.get(id));ctx.scale(dir,1);
        ctx.drawImage(sprites.get(id)[0],0,0);ctx.restore();
        const side=engine.shield_info(4),w=side===1?32:16;
        ctx.drawImage(bonusAtlas,[192,224,208][side],146,w,24,
            engine.shield_info(5),96+engine.shield_info(2),w,24);
    }else pose(0);
    const objects=new Int32Array(engine.memory.buffer,engine.projectiles(),80);
    for(let i=0;i<80;i+=8){
        const x=(objects[i]>>7)-32,y=96+(objects[i+1]>>8);
        const age=objects[i+5],kind=objects[i+6],spin=objects[i+7];
        if(!kind)continue;
        if(kind<=2){
            ctx.drawImage(bonusAtlas,16*spin,39+11*(objects[i+4]%3),16,11,x,y,16,11);
        }else if(kind===5){
            const id=73+Math.floor(age/5);
            ctx.drawImage(sprites.get(id)[0],x-32,topY.get(id));
        }else{
            ctx.drawImage(bombAtlas,256,160,16,10,x,y,16,10);
            const cell=Math.min(35,spin),row=cell<10?0:spin<20?1:spin<27?2:3;
            ctx.drawImage(bonusAtlas,160+16*(cell-[0,10,20,27][row]),92+13*row,16,13,x,y-8,16,13);
        }
    }
}
function scoreBoard(){
    fight(true);
    for(let i=0;i<3;i++)pose(i);
    const read=(ptr,n)=>String.fromCharCode(...new Uint8Array(engine.memory.buffer,ptr,n)).replaceAll("<"," ");
    // Approximate the 50-entry countdown measured at $8fa.
    const start=Math.max(0,Math.min(44,Math.round(50-s(1)/5.35)));

    for(let i=-1;i<6;i++){
        const rank=start+i, value=100-rank;
        const row=i<0?["POS","NAME","BELT","SCORE"]:[
            String(rank+1),read(engine.initials_ptr()+3*rank,3),
            read(engine.belt_ptr(value),8),String(value*100)];
        row.forEach((v,j)=>bitmap(v,[80,120,168,248][j],136+i*8,i<0?"#ccc":"#cc0",true));
    }
}
function draw(){
    if(credits)card(true);
    else if(s(0)===4)scoreBoard();
    else if(!s(0))card(false);
    else if(s(0)===3)bonus();
    else fight();
    if(s(0)&&!credits)drawFloor();
    if(paused&&!credits)text("PAUSED",160,94,18);
}
function sync(){
    $("pause").textContent=paused?"Resume · P":"Pause · P";
    $("credits").textContent=credits?"Close credits":"Credits";
    $("start").textContent=s(0)===0?"Start tournament":"Restart tournament";
    $("message").textContent=s(0)===4&&!credits?"Tournament complete. Press Z to play again.":credits?"Original credits from the Amiga disk.":s(0)===3?
        (s(2)===1?"Aim the shield with arrows, including diagonals. Match the side and height.":"Face the bomb and use down or down-forward for a sweep or low kick."):
        "You wear white. First to six points wins. Use eight directions alone or with Z. Forward walks, up-forward punches, fire + forward kicks.";
    if(paused||muted){music.pause();stopEffect();}
}
function playMusic(){
    if(!paused&&!muted&&audio.state==="suspended")audio.resume().catch(()=>{});
    if(!paused&&!muted&&music.src&&music.paused)music.play().catch(()=>{});
}
function restart(start){
    displayQueue.length=0;stopEffect();accumulator=0;credits=paused=false;held.clear();tap=tick=0;engine.reset();
    if(start){engine.step(16,+$("seconds").value,+$("cpu").value);playMusic();}
    sync();
}
function loop(now){
    const elapsed=Math.min(100,now-last);last=now;
    if(!paused&&!credits){
        accumulator+=elapsed*0.05*Number($("speed").value);
        while(accumulator>=1){
            const phase=engine.state(0);
            let input=tap;tap=0;
            for(const key of held.values())input|=key;
            engine.step(input,+$("seconds").value,+$("cpu").value);
            if(phase!==s(0))displayQueue.length=0;
            if(s(0)){
                displayQueue.push(snapshot());
                if(displayQueue.length>5)displayQueue.shift();
            }
            if(s(7)&&!muted)trigger(s(7),engine.effect_period());
            tick++;accumulator--;
            if(phase!==engine.state(0))sync();
        }
    }
    draw();requestAnimationFrame(loop);
}
let last=0,accumulator=0;
try{
    const response=await fetch("duel.wasm?ik=11");
    engine=(await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
    engine.karate_mode();
    await Promise.all([loadArt(),loadSounds()]);

    $("practice").onclick=()=>{
        restart(false);engine.practice(1);sync();playMusic();
    };
    $("bombs").onclick=()=>{restart(false);engine.practice(2);sync();playMusic();};
    $("sound").onclick=()=>{
        muted=!muted;$("sound").textContent=muted?"Sound off":"Sound on";

        sync();playMusic();
    };
    window.addEventListener("pointerdown",playMusic);
    window.addEventListener("keydown",playMusic);
    fighters=new Int32Array(engine.memory.buffer,engine.roster(),30);
    $("start").onclick=()=>restart(true);
    $("reset").onclick=()=>restart(false);
    $("pause").onclick=()=>{paused=!paused;sync();playMusic();};
    $("credits").onclick=()=>{credits=!credits;sync();};
    for(const select of document.querySelectorAll("select"))select.onchange=()=>select.blur();
    window.onkeydown=e=>{
        if(e.target.tagName==="SELECT")return;
        if(e.code==="KeyP"&&!e.repeat)$("pause").click();
        const i=keys.indexOf(e.code);
        if(i>=0){e.preventDefault();held.set(e.code,1<<i);if(!e.repeat)tap|=1<<i;}
    };
    window.onkeyup=e=>held.delete(e.code);
    window.onblur=()=>{held.clear();tap=0;if([1,3].includes(engine.state(0)))paused=true;sync();};
    document.querySelectorAll(".keys button").forEach((button,i)=>{
        button.onpointerdown=e=>{
            button.setPointerCapture(e.pointerId);
            held.set(e.pointerId,1<<i);tap|=1<<i;
        };
        button.onlostpointercapture=e=>held.delete(e.pointerId);
    });
    restart(false);requestAnimationFrame(loop);
}catch(error){$("message").textContent=error.message;}
