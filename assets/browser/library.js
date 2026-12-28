import {surface,planar,gray} from "./planar.js";
const $ = id => document.getElementById(id);
const view = $("view"), controls = $("controls"), detail = $("detail");
const bytes = new Map();
let game, groups, score, visual, context, run = 0, selection = 0, timer;
function node(tag, text) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
}
function url(file) { return "/library/" + game + "/" + encodeURIComponent(file); }
async function get(file, json=false) {
    const path = url(file);
    if (json) {
        const reply = await fetch(path, {cache: "no-store"});
        if (!reply.ok) throw Error("Could not open " + file);
        return reply.json();
    }
    if (!bytes.has(path)) bytes.set(path, fetch(path).then(async r => {
        if (!r.ok) throw Error("Could not open " + file);
        return new Uint8Array(await r.arrayBuffer());
    }).catch(err => {bytes.delete(path); throw err;}));
    return bytes.get(path);
}
function options(select, labels) {
    select.replaceChildren(...labels.map((s,i) => new Option(s,String(i))));
}
function menu(title, labels, change) {
    const label = node("label",title), select = node("select");
    options(select,labels); label.append(select); controls.append(label);
    select.onchange = () => change(+select.value);
    return select;
}
function button(label, fn) {
    const b=node("button",label); b.onclick=fn; controls.append(b); return b;
}
function showCanvas(canvas) {
    canvas.style.width=Math.min(850,Math.max(canvas.width,canvas.width*3))+"px";
    view.replaceChildren(canvas);
}
async function graphics(g,id) {
    const data=await get(g.file); if(id!==selection) return;
    let frame=0, palette=g.palette ?? null;
    const draw=()=>{
        const pose=g.poseFrames?.[frame] ?? g;
        showCanvas(planar(data,pose,g.poseFrames?0:frame,palette,!!pose.strips));
        detail.textContent=g.file+" · "+g.width+" × "+g.height+" · "+(g.strips?"3-plane strips":"frame "+(frame+1)+" / "+g.count)
            +" · "+(g.rowPalettes?.length?"static Copper scanline palette":palette?"palette preview":"grayscale indices");
    };
    if(g.paletteMaps) {
        const arena=visual.groups.find(group=>group.rowPalettes?.length);
        const setColors=i=>{
            palette=i?g.paletteMaps[i-1].map(n=>arena.rowPalettes[Math.min(g.screenY,199)][n]):null;
            draw();
        };
        const skin=menu("Fighter palette",["Grayscale",...g.paletteMaps.map((_,i)=>g.category==="Referee"?"Referee":"Fighter "+(i+1))],setColors);
        skin.selectedIndex=1;setColors(1);
    }
    if(game==="dogs-of-war" && !g.palette) {
        const palettes=visual.missions;
        menu("Colors",["Grayscale",...palettes.map(m=>m.label)],i=>{palette=i?palettes[i-1].palette:null;draw();});
    }
    if(g.count>1) {
        const s=menu("Frame",Array.from({length:g.count},(_,i)=>String(i)),i=>{frame=i;draw();});
        const play=button("Cycle frames",()=>{
            if(timer){clearInterval(timer);timer=null; play.textContent="Cycle frames";return;}
            play.textContent="Pause";timer=setInterval(()=>{frame=(frame+1)%g.count;s.value=String(frame);draw();},140);
        });
    }
    draw();
}
async function mission(m,id) {
    if(!m.sections.length){view.textContent=m.issue;detail.textContent=m.file;return;}
    const data=await get(m.background);if(id!==selection)return;
    let section=0, reversed=true;
    const draw=()=>{
        const cells=m.sections[section], canvas=surface(192,Math.ceil(cells.length/3)*32);
        const ctx=canvas.getContext("2d"),cache=new Map();
        function tile(index,small) {
            const key=index+":"+small;
            if(!cache.has(key))cache.set(key,planar(data,small?{width:16,height:16,offset:6172}:{width:64,height:32,offset:28},index,m.palette,small));
            return cache.get(key);
        }
        cells.forEach((c,i)=>{
            const x=i%3*64,y=(reversed?Math.ceil(cells.length/3)-1-Math.floor(i/3):Math.floor(i/3))*32;
            ctx.drawImage(tile(c.tile,false),x,y);
            for(const o of c.overlays)ctx.drawImage(tile(o.tile,true),x+o.x,y+o.y);
        });
        canvas.style.width="384px";canvas.style.maxHeight="none";
        view.replaceChildren(canvas);
        detail.textContent=m.file+" · "+m.background+" · "+cells.length+" cells · scenery and static overlays";
    };
    menu("Section",m.sections.map((_,i)=>String(i+1)),i=>{section=i;draw();});
    menu("First stream row",["Bottom","Top"],i=>{reversed=!i;draw();});
    draw();
}
function timeline(track) {
    const canvas=surface(780,192), ctx=canvas.getContext("2d");
    const end=track.events.reduce((m,e)=>Math.max(m,e.start+e.duration),1);
    ctx.fillStyle="#182c27";ctx.fillRect(0,0,780,192);
    for(let i=0;i<4;i++){ctx.strokeStyle="#475c51";ctx.strokeRect(0,48*i,780,48);}
    const colors=["#9ee3c0","#f1b878","#87bded","#e29faf"];
    for(const e of track.events) {
        ctx.fillStyle=colors[e.channel];
        const dy=Math.max(0,Math.min(42,Math.log2(Math.max(100,e.period)/100)*9));
        ctx.fillRect(e.start/end*779,48*e.channel+dy,Math.max(1,e.duration/end*779),3);
    }
    return {canvas,end};
}
async function pcm(ctx,sample) {
    const raw=await get(sample.file);
    let initial=raw.subarray(sample.offset,sample.offset+sample.length),repeat;
    if(sample.repeat_length){
        if(sample.repeat_file) repeat=(await get(sample.repeat_file)).subarray(sample.repeat_offset,sample.repeat_offset+sample.repeat_length);
        else repeat=raw.subarray(sample.repeat_offset,sample.repeat_offset+sample.repeat_length);
    }
    const buffer=ctx.createBuffer(1,initial.length+(repeat?.length??0),32000);
    const arr=buffer.getChannelData(0);
    for(let i=0;i<arr.length;i++){
        const b=i<initial.length?initial[i]:repeat[i-initial.length];
        arr[i]=(b<128?b:b-256)/128;
    }
    return {buffer,loop:!!repeat,loopStart:initial.length/32000};
}
async function music(track,id) {
    const {canvas,end}=timeline(track);showCanvas(canvas);
    if(track.player_audio){
        const audio=node("audio");audio.controls=true;audio.preload="metadata";
        audio.src=url(track.player_audio.file);controls.append(audio);
        detail.textContent=track.events.length+" note events · original 68000 player · nominal "+
            track.player_audio.assumed_hz+" calls/s · frame-sampled Paula mix";
        return;
    }
    const rate=node("input");rate.type="number";rate.min=1;rate.max=240;rate.value=50;
    const label=node("label","Audition steps/s");label.append(rate);controls.append(label);
    const slider=node("input");slider.type="range";slider.min=0;slider.max=end;slider.value=0;
    const seek=node("label","Start step · 0");seek.append(slider);controls.append(seek);
    slider.oninput=()=>{seek.firstChild.data="Start step · "+slider.value;};
    const stop=()=>{if(context){context.close();context=null;}};
    button("Audition 15 seconds",async()=>{
        try {
            stop();const speed=rate.valueAsNumber;
            if(!rate.checkValidity() || !Number.isFinite(speed))throw Error("Choose a rate from 1 to 240.");
            const ctx=new AudioContext();context=ctx; await ctx.resume();
            const start=+slider.value,span=speed*15;
            const notes=track.events.filter(e=>e.start+e.duration>start && e.start<start+span && e.sample!=null && e.period>0);
            const patches=new Map();
            for(const s of score.samples.filter(s=>notes.some(n=>n.sample===s.id))) {
                if(ctx!==context || id!==selection)return;
                patches.set(s.id,await pcm(ctx,s));
            }
            if(ctx!==context || id!==selection)return;
            const t=ctx.currentTime+0.04, gain=ctx.createGain();gain.gain.value=0.16;gain.connect(ctx.destination);
            for(const event of notes){
                const patch=patches.get(event.sample); if(!patch) continue;
                const src=ctx.createBufferSource();src.buffer=patch.buffer;src.loop=patch.loop;
                src.loopStart=patch.loopStart;src.loopEnd=patch.buffer.duration;
                src.playbackRate.value=3546895/event.period/32000;
                src.connect(gain);const noteStart=Math.max(start,event.start);
                src.start(t+(noteStart-start)/speed);
                src.stop(t+(Math.min(start+span,event.start+event.duration)-start)/speed);
            }
            detail.textContent=notes.length+" note events in the selected window · PAL period audition, fixed gain and selectable tempo";
        } catch(e){detail.textContent=e.message;stop();}
    }); button("Stop",stop);
    detail.textContent=track.events.length+" note events · four lanes · "+track.time_unit;
}
async function render(){
    const id=++selection;
    if(timer){clearInterval(timer);timer=null;}
    if(context){context.close();context=null;}
    const cat=$("category").selectedOptions[0]?.textContent;
    const g=groups?.get(cat)?.[+$("asset").value];if(!g)return;
    controls.replaceChildren();view.replaceChildren();detail.textContent="";
    $("title").textContent=g.label;
    $("description").textContent=g.description ?? "";
    try {
        if(Array.isArray(g.previews)){
            if(g.previews.length){
                let fullSize;
                if(g.previews.every(file => file.endsWith(".png"))){
                    fullSize=node("a","Open full-size image");fullSize.target="_blank";
                    fullSize.rel="noopener";controls.append(fullSize);
                }
                const display=i=>{
                    const file=g.previews[i], audio=file.endsWith(".wav");
                    const element=node(audio?"audio":"img");
                    if(audio)element.controls=true;else element.alt=g.label;
                    element.src=url(file);view.replaceChildren(element);
                    if(fullSize)fullSize.href=element.src;
                };
                display(0);
                if(g.previews.length>1){
                    const frames=menu("Decoded frame",g.previews.map((_,i)=>String(i+1)),display);
                    if(fullSize){
                        const cycle=button("Cycle frames",()=>{
                            if(timer){clearInterval(timer);timer=null;cycle.textContent="Cycle frames";return;}
                            cycle.textContent="Pause";
                            timer=setInterval(()=>{
                                frames.selectedIndex=(frames.selectedIndex+1)%g.previews.length;
                                display(frames.selectedIndex);
                            },180);
                        });
                    }
                }
            } else view.textContent="Source bytes available below.";
            detail.textContent=g.sources?.length ? g.sources.map(s=>`Disk ${s.disk+1} · ${s.source} · offset 0x${s.offset.toString(16)} · ${s.length} bytes`).join(" / ") : "";
        } else if(cat==="Missions")await mission(g,id);
        else if(cat==="Music")await music(g,id);
        else if(cat==="Sound effects"){
            const audio=node("audio");audio.controls=true;audio.src=url(g.wav_preview.file);
            view.append(audio);detail.textContent=g.wav_preview.file+" · PAL period "+g.wav_preview.period+" · "+g.wav_preview.rate_hz+" Hz";
        } else await graphics(g,id);
        if(id===selection && view.querySelector("canvas") && cat!=="Music"){
            button("Save current image",()=>{
                const canvas=view.querySelector("canvas");
                if(!canvas)return;
                canvas.toBlob(blob=>{
                    if(!blob)return;
                    const link=node("a");link.href=URL.createObjectURL(blob);
                    link.download=game+"-"+g.label.replace(/[^a-z0-9]+/gi,"-")+".png";
                    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
                });
            });
        }
        if(id===selection && g.file){
            const source=node("a","Source bytes");
            source.href=url(g.file);source.download=g.file;controls.append(source);
            for(const download of g.downloads ?? []){
                const link=node("a",download.label);link.href=url(download.file);
                link.download=download.file;controls.append(link);
            }
            if(g.previews?.length===1 && g.previews[0].endsWith(".wav")){
                const link=node("a","Download WAV");link.href=url(g.previews[0]);
                link.download=g.previews[0];controls.append(link);
            }
        }
    } catch(e){if(id===selection)detail.textContent=e.message;}
}
function selectCategory(){
    const list=groups.get($("category").selectedOptions[0].textContent);
    options($("asset"),list.map(x=>x.label));$("asset").selectedIndex=0;render();
}
async function load(id,format){
    const sequence=++run; ++selection;game=id;
    if(timer){clearInterval(timer);timer=null;}
    if(context){context.close();context=null;}
    $("error").textContent="";$("title").textContent="Loading…";view.replaceChildren();controls.replaceChildren();
    $("description").textContent="";detail.textContent="";$("category").replaceChildren();$("asset").replaceChildren();
    try{
        if(format==="media"){
            const catalog=await get("game.json",true);
            if(sequence!==run)return;
            groups=new Map();
            for(const item of catalog.assets){
                if(!groups.has(item.category))groups.set(item.category,[]);
                groups.get(item.category).push(item);
            }
            if(groups.size){
                const categories=[...groups.keys()];
                options($("category"),categories);
                const query=new URLSearchParams(location.search);
                const desired=categories.indexOf(query.get("collection"));
                if(id===query.get("game") && desired>=0)$("category").selectedIndex=desired;
                selectCategory();
            }
            else {
                $("title").textContent=catalog.title;
                view.textContent="No standard media found. Inspect the disk inventory for a custom loader or packed assets.";
            }
            const inventory=node("a","Disk inventory");
            inventory.href=url("inspection.json");$("description").after(inventory);inventory.id="inventory";
            return;
        }
        const [manifest,v,s]=await Promise.all([get("manifest.json",true),get("visual.json",true),get("score.json",true)]);
        if(sequence!==run)return;visual=v;score=s;groups=new Map();
        function add(k,obj){if(!groups.has(k))groups.set(k,[]);groups.get(k).push(obj);}
        for(const g of v.groups)add(g.category,g);
        for(const m of v.missions)add("Missions",m);
        for(const t of s.tracks)add("Music",{...t,description:t.player_audio?"The chart shows decoded note-on periods. Audio runs the recovered player with a nominal PAL clock.":"Note-on periods by channel. Audition uses the recovered samples at a selectable tempo."});
        const sfx=manifest.sfx ?? manifest.resources.filter(r=>r.wav_preview);
        sfx.forEach((r,i)=>add("Sound effects",{...r,label:r.file==="presentation.s8"?"Presentation effect":"Effect slot "+i}));
        options($("category"),[...groups.keys()]);selectCategory();
    }catch(e){if(sequence!==run)return;$("title").textContent="Library unavailable";
        $("error").textContent=e.message+". Serve the recovery collection with scripts/serve_workbench.py.";
        const link=node("a","Open the local collection");link.href="http://127.0.0.1:8001/";view.append(link);}
}
$("category").onchange=selectCategory;$("asset").onchange=render;
async function openLibrary(){
    try {
        const reply=await fetch("/library/index.json");
        if(!reply.ok)throw Error("Could not load the collection index.");
        const games=await reply.json();
        const menu=$("games");
        for(const game of games)menu.add(new Option(game.title,game.id));
        menu.onchange=()=>{
            const game=games[menu.selectedIndex];
            $("editor").hidden=!game.editor;
            $("editor").href=game.editor||"";
            $("flow").hidden=!game.disassembly;
            $("flow").href="/library/"+game.id+"/disassembly.json";
            $("inventory")?.remove();
            $("emulate").hidden=!game.disks;

            $("emulate").href="/play.html?game="+game.id;
            $("custom").hidden=!game.engine;
            $("custom").href=game.engine||"";
            $("hybrid").hidden=game.id!=="ik-plus"||!game.disks||!game.engine;
            $("hybrid").href=$("emulate").href+"&wasm=1";
            load(game.id,game.format);
        };
        const requested=new URLSearchParams(location.search).get("game");
        if(games.some(g=>g.id===requested))menu.value=requested;
        if(games.length)menu.onchange();
        else {
            document.querySelector(".desk").hidden=true;
            document.querySelector("nav").hidden=true;
            document.querySelector("details").open=true;
        }
    }catch(e){$("title").textContent="Library unavailable";$("error").textContent=e.message+" Launch scripts/serve_workbench.py with your collection directory.";}
}
openLibrary();
