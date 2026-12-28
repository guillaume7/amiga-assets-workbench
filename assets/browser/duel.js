const $ = id => document.getElementById(id);
const ctx = document.querySelector("canvas").getContext("2d");
const names = ["YOU","CORAL","JADE"], colors = ["#fff0c8","#ff6553","#53dfc0"];
const ink = "#211733", gold = "#ffc473";
const keys = ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","KeyZ","KeyX"];
const held = new Map();
let engine, fighters, tick=0, paused=false, credits=false, tap=0;
const rect=(x,y,w,h,color)=>{
    ctx.fillStyle=color;
    ctx.fillRect(Math.round(x),Math.round(y),w,h);
};
function line(x,y,a,b,w,color){
    ctx.strokeStyle=color;
    ctx.lineWidth=w;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();
}
function text(str,x,y,size,color=colors[0]){
    ctx.textAlign="center";ctx.font="bold "+size+"px monospace";
    ctx.fillStyle=ink;ctx.fillText(str,x+1,y+2);
    ctx.fillStyle=color;ctx.fillText(str,x,y);
}
function backdrop(){
    const sky=["#31204d","#533067","#87416f","#b64b6a","#db6267","#f67e61","#ffa962","#ffc578"];
    sky.forEach((c,i)=>rect(0,i*20,480,21,c));
    for(let i=-38;i<=38;i++){
        const w=Math.round(Math.sqrt(38*38-i*i));
        if(i<10||i%5)rect(240-w,103+i,2*w,1,"#ffdf95");
    }
    for(let i=0;i<15;i++){
        const x=(i*67+tick*.12)%560-60;
        rect(x,42+i*17%74,12+i*3,2,"#fdb08f77");
    }
    for(let layer=0;layer<2;layer++)for(let x=0;x<480;x+=2){
        const y=125+19*layer+Math.sin(x*.044+layer*2)*10+Math.sin(x*.103)*4-Math.abs(x-240)*.12;
        rect(x,y,2,170-y,layer?"#42254c":"#904067");
    }
    rect(0,153,480,50,"#633561");
    for(let i=0;i<160;i++){
        const x=(i*179+7*Math.sin(tick*.04+i))%480;
        rect(x,154+i*29%48,4+i%22,1,Math.abs(x-230)<22+i%37?"#ffac72":"#a25879");
    }
    for(const x of [38,442]){
        for(const y of [65,90,115]){
            rect(x-12,y,24,30,ink);
            for(let i=0;i<11;i++)rect(x-2*i,y+i,4*i+1,2,ink);
            rect(x-26,y+10,52,3,ink);
            for(let k=-8;k<=8;k+=8)rect(x+k,y+15,3,6,gold);
        }
        rect(x,41,2,28,ink);
    }
    rect(0,201,480,69,"#492339");
    for(let i=0;i<7;i++){
        rect(0,202+i*10,480,8,i%2?"#984954":"#ae5655");
        for(let x=-90;x<480;x+=117)rect(x+43*(i%3),202+i*10,2,8,ink);
    }
    rect(0,201,480,2,gold);
    for(let i=0;i<25;i++)rect((i*71+tick*.46)%480,(i*39+tick*.31)%201,3,1,"#ffd2a3");
}
function fighter(x,y,dir,color,move=0,time=0,stun=0,guard=0,dead=false){
    ctx.save();ctx.translate(x,y);ctx.scale(dir,1);
    rect(-23,-2,46,5,"#38183199");
    if(dead){rect(-24,-7,42,7,color);rect(16,-9,10,9,ink);ctx.restore();return;}
    const bob=Math.round(Math.sin(tick*.09+x)*1.5);
    const kick=move===2&&time>=16&&time<=25;
    const punch=move===1&&time>=8&&time<=16;
    const limb=(x,y,a,b,w)=>{
        line(x,y,a,b,w+3,ink);line(x,y,a,b,w,color);
    };
    limb(0,-21,-9,-14,8);limb(-9,-14,-13,-3,7);
    limb(0,-21,12,kick?-30:-15,8);
    limb(12,kick?-30:-15,kick?42:16,kick?-29:-3,7);
    rect(-21,-4,12,5,ink);rect(kick?40:11,kick?-34:-4,11,5,ink);
    ctx.translate(stun?-5:0,bob);
    rect(-10,-43,20,24,ink);rect(-8,-42,16,19,color);
    line(-7,-41,4,-25,3,ink);rect(-11,-26,23,4,ink);
    rect(-7,-57,16,16,ink);rect(-5,-52,14,9,"#d98761");
    rect(-8,-54,18,3,color);rect(5,-50,3,2,ink);
    rect(-18,-54,11,2,color);rect(-21,-52,6,2,color);
    limb(5,-38,guard?13:17,guard?-44:-32,6);
    limb(guard?13:17,guard?-44:-32,punch?37:19,guard?-53:punch?-36:-42,6);
    rect(punch?34:16,guard?-55:punch?-40:-46,7,7,ink);
    limb(-7,-38,-14,-29,6);limb(-14,-29,2,guard?-46:-33,6);
    if(stun>5)text("✦",14,-57,16,gold);
    ctx.restore();
}
function draw(){
    backdrop();
    const s=engine.state, phase=credits?4:s(0);
    const seconds=Math.ceil(s(1)/60);
    if(phase===0){
        text("DUSK DOJO",240,91,44);
        text("THREE FIGHTERS   ◆   ONE ROOFTOP",240,112,11,gold);
        colors.forEach((c,i)=>fighter(118+122*i,226,i===2?-1:1,c));
        if(tick%90<70)text("PRESS Z TO BEGIN",240,255,12);
    }else if(phase===4){
        rect(76,38,328,192,"#20162eed");
        text("DUSK DOJO",240,70,26,gold);
        if(!credits){
            const scores=names.map((n,i)=>fighters[i*10+9]);
            const top=Math.max(...scores);
            text(names.filter((_,i)=>scores[i]===top).join(" + ")+(scores.filter(v=>v===top).length>1?" TIE":" WINS"),240,96,16);
            text("Round wins "+scores.join(" / ")+"   Lanterns "+s(4),240,117,11);
        }
        text("Design, code & pixel art",240,148,11);
        text("Codex  ×  Amiga Workbench",240,166,13,gold);
        text(credits?"CLOSE CREDITS TO RETURN":"Z  /  PLAY AGAIN",240,209,11);
    }else if(phase===3){
        text("CATCH THE LANTERNS   "+seconds,240,31,16);
        const x=125+s(5)*115,y=36+3*(59-s(1)%60);
        if(s(1)%60>5){rect(x-8,y,16,19,"#e04544");rect(x-4,y,8,19,gold);rect(x-6,y-3,12,3,ink);}
        for(let i=0;i<3;i++)rect(96+115*i,201,58,4,i===s(6)?gold:ink);
        fighter(125+s(6)*115,254,1,colors[0],0,0,0,1);
        text("←  →    CAUGHT "+s(4),240,60,11);
    }else{
        rect(0,0,480,39,ink);
        names.forEach((n,i)=>{
            const [x,h,,dir,hp,move,time,stun,guard,wins]=fighters.subarray(10*i);
            const left=12+i*162;
            text(n+"  "+wins,left+65,15,11,colors[i]);
            rect(left,22,130,7,"#513653");rect(left,22,Math.round(hp*1.3),7,colors[i]);
            fighter(x,228-h,dir,colors[i],move,time,stun,guard,!hp);
        });
        text("ROUND "+s(2)+" / 3    "+(phase===1?seconds:""),240,57,12);
        if(phase===2)text(s(3)<0?"DRAW":names[s(3)]+" WIN"+(s(3)?"S":""),240,110,24);
    }
    if(paused&&!credits){rect(0,0,480,270,"#191527aa");text("PAUSED",240,135,22);}
}
function sync(){
    $("pause").textContent=paused?"Resume · P":"Pause · P";
    $("credits").textContent=credits?"Close credits":"Credits";
    $("start").textContent=engine.state(0)===0?"Start tournament":"Restart tournament";
    $("message").textContent=credits?"":engine.state(0)===3?"Tap left or right to catch each lantern in its lane.":"You wear ivory. Face the nearest opponent automatically. Win rounds by surviving or having the most health.";
}
function restart(start){
    credits=paused=false;held.clear();tap=0;engine.reset();
    if(start)engine.step(16,+$("seconds").value,+$("cpu").value);
    sync();
}
function loop(now){
    const elapsed=Math.min(100,now-last);last=now;
    if(!paused&&!credits){
        accumulator+=elapsed*0.06*Number($("speed").value);
        while(accumulator>=1){
            const phase=engine.state(0);
            let input=tap;tap=0;
            for(const key of held.values())input|=key;
            engine.step(input,+$("seconds").value,+$("cpu").value);
            tick++;accumulator--;
            if(phase!==engine.state(0))sync();
        }
    }
    draw();requestAnimationFrame(loop);
}
let last=0,accumulator=0;
try{
    const response=await fetch("duel.wasm");
    engine=(await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
    fighters=new Int32Array(engine.memory.buffer,engine.roster(),30);
    $("start").onclick=()=>restart(true);
    $("reset").onclick=()=>restart(false);
    $("pause").onclick=()=>{paused=!paused;sync();};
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
