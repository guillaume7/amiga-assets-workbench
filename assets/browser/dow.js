import {coach} from "./dow_coach.mjs?v=18";
let drive,view,campaign=false,brief=0,briefText="";
import {guards} from "./dow_guards.js";
const squads=guards();
import {planar,surface} from "./planar.js";
const $=id=>document.getElementById(id),ctx=$("screen").getContext("2d");
// Keep the source art pixel sharp while allowing one-third-pixel motion.
ctx.scale(3,3);ctx.imageSmoothingEnabled=false;
const base="/library/dogs-of-war/",keys=new Set(),cache=new Map();
async function load(path){
    if(!cache.has(path))cache.set(path,fetch(path).then(async r=>{
        if(!r.ok)throw Error(path);
        return path.endsWith("json")?r.json():new Uint8Array(await r.arrayBuffer());
    }));
    return cache.get(path);
}
// Integrated loudness of the local WAVs. Aim for -22 LUFS music and
// -23 LUFS effects so sustained fire leaves the soundtrack audible.
const musicLUFS={0:-18.5,1:-19.6,5:-19.2};
const effects=[-6.3,-6,-13.6,-8.2,-6.4,-10.9,-4.3,-5.9,-9.8].map((level,n)=>{
    const sound=new Audio(base+"sfx-"+n+".wav");
    sound.volume=10**((-23-level)/20);
    return sound;
});
let flames,rounds,shopArt,crossTiles,largeGuns,smallGuns,gunRecords;
let e,data,objects,map,actors,targets,infantry,blasts,debris,turret,playing=false,muted=false,ready=false,serial=0;
const music=new Audio();
music.loop=true;

function syncMusic(){
    const track=$("music").value;
    if(!track||!playing||muted){music.pause();return;}
    music.volume=10**((-22-musicLUFS[track])/20);
    const url=base+"player-"+track+".wav";
    if(music.getAttribute("src")!==url)music.src=url;
    music.play().catch(err=>{
        if(err.name!=="AbortError")console.warn("Music playback failed",err);
    });
}
function watch(enabled){
    campaign=enabled;brief=0;
    $("notice").classList.remove("brief");
    $("mission").disabled=$("restart").disabled=enabled;
    $("watch").textContent=enabled?"■ Exit campaign":"▶ Watch all 10 missions";
    if(enabled){
        $("pilot").checked=$("autoShop").checked=$("patrols").checked=true;
        $("mission").selectedIndex=0;
    }
    setup(enabled);
}
function pause(){
    music.pause();
    playing=false;keys.clear();
    $("go").textContent="Resume";
    $("notice").textContent="PAUSED";
}
function toggle(){
    if(!ready||$("store").open)return;
    if(playing)return pause();
    if(campaign&&e.status(2))return watch(true);
    if(e.status(2)===1){
        $("mission").selectedIndex=($("mission").selectedIndex+1)%$("mission").length;
        return setup(true);
    }
    if(e.status(2))return setup(true);
    playing=true;syncMusic();$("notice").textContent=brief?briefText:"";$("go").textContent="Pause";
}
async function setup(run=false){
    if(!campaign||!$("mission").selectedIndex){music.pause();music.currentTime=0;}
    $("shop").disabled=true;
    const token=++serial;
    ready=playing=false;keys.clear();$("go").disabled=true;
    const index=Number($("mission").value),m=data.missions[index];
    const number=$("mission").selectedIndex+1;
    $("operation").textContent=campaign?"CAMPAIGN  /  "+number+" OF 10":"FIELD OPERATIONS  /  "+String(index+1).padStart(2,"0");
    const [bg,bank,mission,manifest]=await Promise.all([load(base+m.background),load(base+"graphics-0.bin"),load(base+m.file),load(base+"manifest.json")]);
    if(token!==serial)return;
    const soldiers=await load(base+manifest.resources.find(r=>r.file===m.file).small_graphic);
    if(token!==serial)return;
    const mask=new Uint8Array(e.memory.buffer,e.obstacles(),12*288);
    mask.fill(0);
    infantry=Array.from({length:34},(_,i)=>planar(soldiers,{width:16,height:22,planes:3,offset:0},i,m.palette.slice(8),true));
    shopArt=planar(await load(base+"shop.bin"),{width:320,height:200,offset:0},0,data.missions[0].palette);
    if(token!==serial)return;
    const cells=m.sections.flat(),tiles=new Map();
    map=surface(192,Math.ceil(cells.length/3)*32+224);
    const c=map.getContext("2d");
    function tile(n,small=false){
        const id=n+":"+small;
        if(!tiles.has(id))tiles.set(id,planar(bg,small?{width:16,height:16,offset:6172}:{width:64,height:32,offset:28},n,m.palette,small));
        return tiles.get(id);
    }
    crossTiles=m.sections.map(rows=>tile(rows.at(-1).tile));
    for(let y=map.height-256;y<map.height;y+=32)for(let x=0;x<192;x+=64)c.drawImage(tile(cells[0].tile),x,y);
    cells.forEach((cell,i)=>{
        const x=i%3*64,y=map.height-256-32-32*Math.floor(i/3);
        c.drawImage(tile(cell.tile),x,y);
        for(const o of cell.overlays){
            c.drawImage(tile(o.tile,true),x+o.x,y+o.y);
            if(y>=0&&o.tile<=125)mask[((y+o.y)>>4)*12+((x+o.x)>>4)]=1;
        }
    });
    const frame=(g,n)=>planar(bank,data.groups[g],n,m.palette,true);
    // $318e and $3804 use the unshifted 9-row, three-plane bank at $481ca.
    flames=Array.from({length:12},(_,i)=>planar(bank,{width:16,height:16,offset:0x18f68,planes:4},i,m.palette,true));
    rounds=Array.from({length:29},(_,i)=>planar(bank,{width:16,height:9,offset:0x1894a,planes:3},i,m.palette.slice(8),true));
    largeGuns=Array.from({length:6},(_,i)=>frame(1,i));
    smallGuns=Array.from({length:6},(_,i)=>frame(5,i));
    targets=Array.from({length:12},(_,i)=>frame(6,i));
    actors=Array.from({length:92},(_,i)=>frame(0,i));
    blasts=Array.from({length:5},(_,i)=>frame(4,i));
    debris=Array.from({length:11},(_,i)=>frame(3,i));
    turret=frame(1,0);
    $("portrait").getContext("2d").drawImage(frame(2,index),0,0);
    const body=mission.subarray(28);
    new Uint8Array(e.memory.buffer,e.mission_data(),body.length).set(body);
    e.load_mission(body.length);
    e.patrols(+$("patrols").checked);
    drive.reset();e.auto_shop(+$("autoShop").checked);
    if(campaign){
        if(!e.campaign_start(map.height,index))throw Error("Invalid campaign transition");
        const cost=e.outfit();
        brief=number===1?100:160;
        briefText=(number===1?"CAMPAIGN START":"MISSION "+(number-1)+" COMPLETE")+
            "\nDeploying to mission "+number+" / 10\nArmoury $"+cost+" · Balance $"+e.kit(0,0)+
            "\nSA80 × "+e.kit(3,19)+" · M134 × "+e.kit(3,23)+"\n"+objects[4]+" lives · "+e.status(1)+" points";
        $("notice").classList.add("brief");
    }else e.start(map.height,index);
    $("watch").disabled=false;
    gunRecords=new Int32Array(e.memory.buffer,e.guns_ptr(),132);
    $("shop").disabled=false;
    ready=true;$("go").disabled=false;$("notice").textContent="START MISSION  ▸";
    $("go").textContent="Start mission";draw();if(run)toggle();
}
const aim=[32,39,35,36,33,37,34,38];
// Hostile shots retain the Amiga's 25 Hz timing. The first update only
// spawns them, so never interpolate backwards past the enemy's muzzle.
function tracer(k,cam,secondHalf){
    const enemy=objects[k+6]!==0,style=objects[k+7];
    const rocket=!enemy&&style>=16,bright=!enemy&&style===2;
    const back=enemy?(style>0?1-(secondHalf+renderFraction)/2:0):1-renderFraction;
    const dx=objects[k+2]/256,dy=objects[k+3]/256;
    const x=(objects[k]+view[1])/256-dx*back+.5,y=objects[k+1]/256-cam-dy*back+.5;
    const speed=Math.hypot(dx,dy)||1;
    if(!enemy&&style===3){
        const age=23-objects[k+5]+renderFraction;
        ctx.drawImage(flames[Math.min(11,Math.floor(age/2))],x-8,y-8);
        return;
    }
    if(!enemy&&style===4){
        const age=27-objects[k+5]+renderFraction;
        const [start,duration,height]=age<14?[0,14,16]:age<23?[14,9,7]:[23,5,3];
        const t=(age-start)/duration,h=4*height*t*(1-t);
        ctx.fillStyle="#130c0acc";ctx.beginPath();
        ctx.ellipse(x,y+2,3,1.4,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="#241e17";ctx.beginPath();
        ctx.arc(x,y-h,3,0,Math.PI*2);ctx.fill();
        ctx.drawImage(rounds[24],x-4,y-h-4);
        ctx.fillStyle=age%4<2?"#fff8b6":"#ff8020";ctx.fillRect(x+1,y-h-3,2,2);
        return;
    }
    const tail=Math.min(10,Math.max(3,speed*(bright||enemy ? .86 : .46)))/speed;
    ctx.save();
    ctx.lineCap="round";
    ctx.beginPath();
    ctx.moveTo(x-dx*tail,y-dy*tail);
    ctx.lineTo(x,y);
    ctx.strokeStyle=enemy?"#450827":bright?"#ec6716bb":"#2a171999";
    ctx.lineWidth=enemy?3.2:bright?2.6:2;
    ctx.stroke();
    ctx.strokeStyle=enemy?"#ff235c":bright?"#ffdb68":"#ffe6a4";
    ctx.lineWidth=enemy?2:bright?1.5:.85;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x,y,enemy?1.25:bright?1.15:.8,0,Math.PI*2);
    ctx.fillStyle=enemy?"#ff9bb7":"#ffffeb";
    ctx.fill();
    if(rocket){
        ctx.imageSmoothingEnabled=true;
        ctx.drawImage(rounds[style],x-4.5,y-4.5);
    }
    ctx.restore();
}
function draw(){
    const secondHalf=1-(e.status(5)&1);
    e.view(Math.round((secondHalf+renderFraction)*128));
    const cam=view[0]/256,offsetX=view[1]/256;
    const side=e.crossing(0);
    if(side){
        const tile=crossTiles[e.crossing(2)>>1],offset=(-side*2*e.crossing(1)+offsetX)%16;
        for(let y=0;y<200;y+=32)for(let x=offset-16;x<192;x+=16)
            ctx.drawImage(tile,0,0,16,32,x,y,16,32);
        for(let i=0;i<132;i+=6)if(gunRecords[i+5]){
            const op=gunRecords[i];
            ctx.drawImage(op<240?largeGuns[op-234]:smallGuns[op-240],gunRecords[i+1]+offsetX,gunRecords[i+2]);
        }
    }else ctx.drawImage(map,0,-cam);
    $("heading").textContent=side?(side<0?"← Move west":"Move east →"):"↑ Advance north";
    $("shop").disabled=!!brief||!!e.status(2);
    drawKit();
    if(targets[e.objective(0)]){
        const x=e.objective(1),y=e.objective(2)+e.status(0)-cam;
        ctx.drawImage(targets[e.objective(0)],x,y);
        ctx.strokeStyle="#ffe65a";ctx.strokeRect(x+.5,y+.5,31,24);
    }
    for(let i=148;i>=0;i--){
        const k=i*8;if(!objects[k+4])continue;
        const x=i<26?view[2+i*2]/256:objects[k]/256+offsetX;
        const y=i<26?view[3+i*2]/256:objects[k+1]/256-cam;
        const d=objects[k+2],f=objects[k+3],type=objects[k+6];
        if(i>=121){
            const image=(type?debris:blasts)[f];
            ctx.drawImage(image,x-image.width/2,y-image.height/2);
            continue;
        }
        if(i>=26){tracer(k,cam,secondHalf);continue;}
        if(!i&&e.kit(5,0)>=0){
            ctx.drawImage(actors[e.kit(5,0)],x-16,y-12);continue;
        }
        if(type===2){ctx.drawImage(turret,x-16,y-16);continue;}
        if(!i&&e.status(3)%8>4)continue;
        if(type>=3&&$("patrols").checked){
            const set=squads[i&1][d],age=objects[k+7];
            const sprite=type===4?set.fall[Math.min(6,Math.floor(age/2))]:set.walk[(age>>1)&7];
            ctx.drawImage(sprite,x-16,y-13);continue;
        }
        if(type>=3){ctx.drawImage(infantry[f]??actors[40+f],x-8,y-11);continue;}
        const id=i?e.walk_pose(d,f):f===4?aim[d]:e.walk_pose(d,f)-40;
        ctx.drawImage(actors[id],x-16,y-12);
        if(!i){
            if(e.flash_pose()>=0){
                const angle=d*Math.PI/4;
                ctx.drawImage(rounds[e.flash_pose()],x-4+Math.round(13*Math.sin(angle)),y-4-Math.round(13*Math.cos(angle)));
            }
            ctx.fillStyle="#ffdb59";ctx.fillRect(x-3,y-17,7,1);ctx.fillRect(x-1,y-16,3,1);
        }
    }
    const pct=Math.floor(100*(1-cam/e.status(7)));
    $("distance").textContent=pct+"%";$("progress").value=pct;
    $("score").textContent=String(e.status(1)).padStart(6,"0");
    $("hp").textContent="▮".repeat(objects[4])+"·".repeat(6-objects[4]);
    $("mode").textContent=playing&&e.kit(5,0)>=0?"SOLDIER DOWN":playing&&e.kit(1,0)>=0&&!e.kit(3,18+currentPack())?"EMPTY · X TO SWITCH":playing&&e.objective(0)>=0?"REACH THE MARKED OBJECTIVE":!playing?"STANDBY":objects[3]===4?"FIRING · POSITION LOCKED":"MOBILE";
}
const held=(...codes)=>codes.some(k=>keys.has(k));
let padStart=false;
function input(){
    const pad=Array.from(navigator.getGamepads?.()??[]).find(Boolean);
    const button=n=>pad?.buttons[n]?.pressed;
    if(button(9)&&!padStart)toggle();
    padStart=button(9);
    const nw=held("KeyQ","Numpad7"),ne=held("KeyE","Numpad9");
    const sw=held("Numpad1"),se=held("Numpad3");
    let x=+(ne||se||held("KeyD","ArrowRight","Numpad6")||!!button(15))
        -+(nw||sw||held("KeyA","ArrowLeft","Numpad4")||!!button(14));
    let y=+(sw||se||held("KeyS","ArrowDown","Numpad2")||!!button(13))
        -+(nw||ne||held("KeyW","ArrowUp","Numpad8")||!!button(12));
    // Radial dead zone and eight equal 45-degree sectors.
    const [u=0,v=0]=pad?.axes??[];
    if(!x&&!y&&Math.hypot(u,v)>.35){
        const angle=Math.round(Math.atan2(v,u)*4/Math.PI)*Math.PI/4;
        x=Math.round(Math.cos(angle));y=Math.round(Math.sin(angle));
    }
    return [x,y,+(held("Space","KeyZ")||!!button(0)||!!button(7))];
}
const products=["Colt .45","Browning HP","SA80","HKMP5","Uzi","Steyr AUG","AKM","M16","M16 + M203","RPK","L7A2","HK21","M60","M134 Minigun","RPG-7","LAW","MAW","Flame thrower","APG","5.54","7.62",".45 ACP","9mm PAR","Minigun","MAW","View","RPG-7","M203","Gas","Exit"];
let selection=0;
function icon(canvas,id){
    const c=canvas.getContext("2d");
    c.clearRect(0,0,64,23);
    if(id>=0)c.drawImage(shopArt,id%5*64,Math.floor(id/5)*23,64,23,0,0,64,23);
}
function currentPack(){return e.kit(7,0)?9:e.kit(4,e.kit(1,0));}
function drawKit(){
    const gun=e.kit(1,0),pack=gun<0?-1:18+currentPack();
    icon($("ammoIcon"),pack);
    $("funds").textContent="$"+e.kit(0,0)+" left · $"+e.orders(1)+" auto-spent";
    $("ammo").textContent=gun<0?"No weapon":(e.kit(7,0)?"M203":products[gun])+" · "+e.kit(3,pack);
}
function selectItem(i){
    selection=i;
    const gun=i<18,owned=e.kit(3,i),price=e.kit(2,i),kind=e.kit(4,i);
    $("balance").textContent="$"+e.kit(0,0)+" available";
    $("item").textContent=products[i];$("cost").textContent=gun&&owned?"Owned":"$"+price;
    $("info").textContent=gun?(i===8?"G switches to M203 grenades · "+e.kit(3,27)+" left. ":"")+"Uses "+products[18+kind]+" · "+e.kit(3,18+kind)+" rounds in stock":kind+" per pack · "+owned+" in stock";
    $("purchase").textContent=gun&&owned?"Equip":"Buy";
    $("feedback").textContent="Select a weapon or ammunition pack.";
    Array.from($("stock").children).forEach((el,j)=>{
        el.classList.toggle("active",j===i);el.classList.toggle("owned",j<18&&!!e.kit(3,j));
    });
}
function bindShop(){
    let resume=false;
    $("shop").onclick=()=>{
        if(!ready||e.status(2))return;
        resume=playing;
        if(resume)pause();
        $("resetKit").hidden=campaign||!!e.status(5);
        playing=false;keys.clear();$("stock").replaceChildren();
        products.forEach((name,i)=>{
            const button=document.createElement("button"),canvas=surface(64,23);
            icon(canvas,i);button.append(canvas);button.title=name;button.setAttribute("aria-label",name);
            button.onclick=()=>i===29?$("exitShop").click():i===25?selectItem(Math.max(0,e.kit(1,0))):selectItem(i);
            $("stock").append(button);
        });
        selectItem(Math.max(0,e.kit(1,0)));
        $("feedback").textContent=e.status(5)?"Mission paused. Buy ammunition or switch weapons.":"Quick start includes an SA80 and 1,000 rounds. Clear kit for a full refund.";
        $("store").showModal();
    };
    $("resetKit").onclick=()=>{e.clear_kit();selectItem(0);};
    $("purchase").onclick=()=>{
        const ok=e.buy(selection);selectItem(selection);
        $("feedback").textContent=ok?(selection<18?"Equipped "+products[selection]:"Ammunition added"):"Insufficient credits or full stock";
    };
    $("exitShop").onclick=()=>{
        if(e.kit(1,0)===8&&!e.kit(3,18+currentPack()))e.grenade(!!e.kit(3,27));
        if(!campaign&&!e.status(5)&&(e.kit(1,0)<0||!e.kit(3,18+currentPack()))){
            $("feedback").textContent="Equip a weapon and buy matching ammunition.";return;
        }
        drive.reset();$("store").close();
        if(resume)toggle();
    };
    $("store").oncancel=ev=>{ev.preventDefault();$("exitShop").click();};
}

let last=0,acc=0,renderFraction=0;
function loop(now){
    const state=$("store").open?[0,0,0]:input();acc+=Math.min(100,now-last);last=now;
    while(acc>=20){
        acc-=20;if(!playing)continue;
        if(brief){
            if(!--brief){$("notice").textContent="";$("notice").classList.remove("brief");}
            continue;
        }
        const auto=$("pilot").checked&&!state.some(Boolean);
        if(auto){
            const action=drive();
            $("decision").textContent=["Recovering","Evading","Engaging","Moving","Holding"][action];
        }else{
            $("decision").textContent=$("pilot").checked?"Manual override":"";
            drive.reset();e.step(...state);
        }
        if(!muted)for(const [bit,slot] of [[1,e.kit(6,1)],[2,4],[4,5],[8,6]]){
            if(e.status(4)&bit){const a=effects[slot];if(a&&(slot!==8||a.paused)){a.currentTime=0;a.play().catch(()=>{});}}
        }
        if(e.status(2)){
            if(campaign&&e.status(2)===1&&$("mission").selectedIndex+1<$("mission").length){
                $("mission").selectedIndex++;
                setup(true).catch(err=>{$("notice").textContent=err.message;music.pause();});
                break;
            }
            playing=false;music.pause();keys.clear();
            if(campaign){
                $("notice").textContent=(e.status(2)===1?"CAMPAIGN COMPLETE":"CAMPAIGN OVER")+
                    "\n"+e.status(1)+" points · "+e.status(6)+" kills\n"+objects[4]+" lives · $"+e.kit(0,0);
                $("go").textContent="Watch again";$("decision").textContent="";break;
            }
            $("notice").textContent=e.status(2)===1?"MISSION COMPLETE":"KILLED IN ACTION";
            $("go").textContent=e.status(2)===1?"Next mission":"Retry";
        }
    }
    const received=Array.from(keys,k=>k.replace(/^(Arrow|Key)/,"")).join(" + ")||"—";
    if($("received").textContent!==received)$("received").textContent=received;
    if(playing)renderFraction=acc/20;
    if(ready)draw();requestAnimationFrame(loop);
}
try{
    data=await load(base+"visual.json");
    const tracks=(await load(base+"score.json")).tracks;
    for(const option of [...$("music").options]){
        if(option.value&&!tracks.some(t=>t.id===Number(option.value)&&t.player_audio))option.remove();
    }
    $("music").disabled=$("music").length===1;
    const engine=await WebAssembly.instantiate(await load("shooter.wasm?v=21"));
    e=engine.instance.exports;
    drive=coach(e,engine.module);
    objects=new Int32Array(e.memory.buffer,e.entities(),149*8);
    view=new Int32Array(e.memory.buffer,e.view(256),54);
    $("watch").onclick=()=>watch(!campaign);
    data.missions.forEach((m,i)=>{if(m.sections.length)$("mission").add(new Option(m.label,i));});
    $("mission").onchange=()=>{$("mission").blur();setup();};$("go").onclick=$("notice").onclick=toggle;
    $("autoShop").onchange=()=>{drive.reset();e.auto_shop(+$("autoShop").checked);$("autoShop").blur();};
    $("pilot").onchange=()=>{drive.reset();$("pilot").blur();$("decision").textContent="";};
    $("patrols").onchange=()=>{drive.reset(); $("patrols").blur();e.patrols(+$("patrols").checked); };
    $("restart").onclick=()=>setup(true);
    $("music").onchange=()=>{$("music").blur();syncMusic();};
    $("sound").onclick=()=>{muted=!muted;syncMusic();
        if(muted)for(const effect of effects)effect.pause();
        $("sound").textContent=muted?"Sound off":"Sound on";};
    window.onkeydown=ev=>{
        if($("store").open||ev.target.tagName==="SELECT")return;
        if(ev.code==="KeyG"&&!ev.repeat)e.grenade(!e.kit(7,0));
        if(ev.code==="KeyX"&&!ev.repeat)e.change_weapon();
        if(ev.code==="KeyP"&&!ev.repeat)toggle();
        if(!/^(Arrow(Up|Down|Left|Right)|Key[WASDZQEG]|Numpad[12346789]|Space)$/.test(ev.code))return;
        ev.preventDefault();keys.add(ev.code);
        if(ready&&!playing&&$("notice").textContent.startsWith("START"))toggle();
    };
    window.onkeyup=ev=>keys.delete(ev.code);
    window.onblur=()=>{if(playing&&!campaign)pause();keys.clear();};
    bindShop();await setup();requestAnimationFrame(loop);
}catch(err){$("notice").textContent="Cannot load "+err.message;}
