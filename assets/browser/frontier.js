import {historical} from "./dow_history.js";
import {town} from "./dow_growth.js";
import {fitStreet,neighborhood} from "./dow_parcels.js";
let proposal=null;
import {source,catalog,paint,region,label,names,binary,atlas} from "./dow_terrain.js";
import {W,H,paintWorld,generate,check,solid,put,ground,themes,deploy} from "./dow_worlds.js";
import {surface,planar} from "./planar.js";
import {infantry} from "./dow_units.js";
import {worldCoach} from "./dow_coach.mjs?v=22";

const $=id=>document.getElementById(id),ctx=id=>$(id).getContext("2d");
const msg=text=>$("message").textContent=text,storage="dow-frontier-1";
const button=(text,action)=>{const b=document.createElement("button");b.textContent=text;b.onclick=action;return b;};
const option=(id,text,value)=>$(id).add(new Option(text,value));
const cell=(el,ev,w,h)=>{
    const r=el.getBoundingClientRect();
    return [Math.max(0,Math.min(w-1,Math.floor(w*(ev.clientX-r.left)/r.width))),
        Math.max(0,Math.min(h-1,Math.floor(h*(ev.clientY-r.top)/r.height)))];
};
const rect=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0])+1,Math.abs(a[1]-b[1])+1];
const terrain=surface(16*W,16*H),g=terrain.getContext("2d");
let worlds,w,index=0,book,banks,brush,tool,strip,units,actors,engine,e,a,prev,drive;
let history=[],guard=-1,drag=false,hover=null,active=false,auto=false,paused=false,series=false;
function refresh(){
    w=worlds[index];
    const historic=Array.isArray(w.growth?.events);
    $("traces").disabled=!historic;
    $("record").textContent=historic?w.growth.events.length+" development events":"";
    if(historic&&w.growth.transport){
        const {footpath,paved}=w.growth.transport;
        const trades=w.lots.filter(l=>l.use==="shop"||l.use==="market garden").length;
        $("record").textContent+=` · ${footpath} path / ${paved} street tiles · ${(w.growth.courts||[]).length} courts · ${trades} businesses · ${w.growth.events.filter(e=>e.kind==="transfer").length} transfers`;
    }
    if(historic)$("epoch").value=w.growth.stage;
    paintWorld(g,banks[w.bank].tiles,w);
    $("undo").disabled=!history.length;
    renderMap();
}
function mark(c,p,text,color){
    const x=p[0]*16+8,y=p[1]*16+8;
    c.fillStyle="#101811";c.fillRect(x-9,y-9,18,18);c.fillStyle=color;c.fillRect(x-8,y-8,16,16);
    c.fillStyle="#07140d";c.font="bold 13px monospace";c.textAlign="center";c.fillText(text,x,y+5);
}
function renderMap(){
    const c=ctx("map");c.drawImage(terrain,0,0);
    if($("traces").checked&&!$("traces").disabled){
        const colors=["#ffbc71","#70e2fb","#bc9bff","#95f188"];
        c.save();c.globalAlpha=.44;
        for(const lot of w.lots)if(Array.isArray(lot.plot)){
            c.fillStyle=colors[lot.center];
            for(const i of lot.plot)c.fillRect(i%W*16,(i/W|0)*16,16,16);
        }
        c.fillStyle="#4effdc";
        for(const court of w.growth.courts||[])for(const i of court.patch)
            c.fillRect(i%W*16,(i/W|0)*16,16,16);
        c.strokeStyle="#ffeda0";c.lineJoin="round";
        for(const r of w.growth.routes){
            c.lineWidth=1+r.trips;c.beginPath();
            for(const i of r.path)c.lineTo(i%W*16+8,(i/W|0)*16+8);
            c.stroke();
        }
        c.restore();
        for(const l of w.lots)if(l.orientation)
            mark(c,[l.door%W,l.door/W|0],({E:"→",W:"←",S:"↓"})[l.orientation],l.use==="shop"||l.use==="market garden"?"#ffd274":"#eaffff");
        for(const e of w.growth.events)if(e.kind==="transfer")
            mark(c,[e.x+1,e.y],"↔",colors[e.to]);
        for(const e of w.growth.events)if(e.kind==="redevelop")
            mark(c,[e.x,e.y],"R","#ffbd75");
    }
    if($("collision").checked){
        c.fillStyle="#fa36597a";
        w.cells.forEach((s,i)=>{if(solid(s))c.fillRect(i%W*16,(i/W|0)*16,16,16);});
    }
    w.guards.forEach(({route},i)=>{
        c.beginPath();c.strokeStyle=guard===i?"white":"#ff9569ce";c.lineWidth=2;
        for(const [x,y] of route)c.lineTo(x*16+8,y*16+8);
        c.closePath();c.stroke();
        route.forEach(([x,y])=>{c.fillStyle=c.strokeStyle;c.fillRect(x*16+5,y*16+5,6,6);});
        mark(c,route[0],"+",guard===i?"white":"#ff8569");
    });
    mark(c,w.start,"S","#83f3c4");mark(c,w.exit,"E","#8fcbff");
    w.sites.forEach((p,i)=>mark(c,p,i+1,"#ffdb68"));
    if($("traces").checked&&!$("traces").disabled){
        c.save();c.textAlign="left";c.textBaseline="alphabetic";c.font="bold 14px monospace";
        w.growth.centers.forEach(({x,y,name},i)=>{
            c.fillStyle="#101811";c.fillRect(x*16-46,y*16-30,122,20);
            c.fillStyle=["#ffbc71","#70e2fb","#bc9bff","#95f188"][i];
            c.fillText(name,x*16-42,y*16-15);
        });
        c.restore();
    }
    if(proposal){
        c.save();c.globalAlpha=.88;
        brush.cells.forEach((s,i)=>paint(c,banks[index].tiles,s,16*(proposal.x+i%brush.w),16*(proposal.y+(i/brush.w|0))));
        for(const i of proposal.links)paint(c,banks[index].tiles,[186],16*(i%W),16*(i/W|0));
        c.restore();c.strokeStyle="#ffcf60";c.lineWidth=2;
        c.strokeRect(proposal.x*16,proposal.y*16,brush.w*16,brush.h*16);
    }else if(hover){
        const [x,y]=hover,part=tool==="Stamp"&&brush;
        if(part?.format==="atlas-parcel-v1"){
            c.save();c.globalAlpha=.78;
            part.cells.forEach((s,i)=>paint(c,banks[index].tiles,s,16*(x+i%part.w),16*(y+(i/part.w|0))));
            c.restore();
        }
        c.strokeStyle="#fff";c.lineWidth=2;c.strokeRect(16*x,16*y,16*(part?part.w:1),16*(part?part.h:1));
    }
}
const hints={
    Stamp:"Pick a tile or a complete structure, then place it on the map.",
    Erase:"Remove the top layer. Bare terrain returns to the local ground.",
    Start:"Place the player on clear ground.",Exit:"Choose an extraction point on clear ground.",
    Beacon:"Add the next objective. Click an existing number to remove it.",
    Patrol:"Click clear terrain to start a patrol, then add waypoints. Select Patrol again for a new guard. Click + to extend a route.",
    Remove:"Click a patrol point to remove its guard or a beacon to remove it.",
    Pick:"Pick the top tile of a cell to paint it elsewhere."
};
function cancelFit(){
    proposal=null;$("applyFit").hidden=$("cancelFit").hidden=true;
}
function mode(name){
    cancelFit();
    $("fit").hidden=name!=="Stamp"||brush?.format!=="atlas-parcel-v1";
    $("growth").hidden=$("district").hidden=$("fit").hidden;
    tool=name;guard=-1;
    for(const b of $("tools").children)b.classList.toggle("active",b.textContent===name);
    msg(hints[name]);
    renderMap();
}
function checkpoint(){
    if(history.length>=36)history.shift();
    history.push(structuredClone(w));$("undo").disabled=false;
}
function edit(p,layer=false){
    const [x,y]=p,k=y*W+x,s=w.cells[k],same=q=>q[0]===x&&q[1]===y;
    if(tool==="Pick"){choose(micro(s.at(-1)));return;}
    if(tool==="Stamp"){
        if(brush?.format==="atlas-parcel-v1"){
            const trial={...w,cells:w.cells.slice()};
            if(!put(trial,brush,x,y))return msg("Place the entire parcel inside the map.");
            try{check(trial);}catch(err){return msg(err.message);}
            for(const [u,v] of brush.ports){
                const row=y+v+(v===0?-1:1);
                if(row<0||row>=H||solid(trial.cells[row*W+x+u]))return msg("Leave open ground outside each gate.");
            }
            try{
                for(const [u,v] of brush.ports)check({...trial,exit:[x+u,y+v]});
            }catch{ return msg("Connect each parcel gate to the walkable map."); }
            checkpoint();
            msg("Parcel placed · Undo restores the previous terrain.");
        }
        if(layer&&brush?.w===1&&brush.h===1&&brush.cells[0][0]<210&&s.length<64)s.push(...brush.cells[0]);
        else if(!brush||!put(w,brush,x,y))return msg("Choose a stamp that fits inside the map.");
    }else if(tool==="Erase"){
        if(s.length>1)s.pop();else s[0]=ground(themes[index].ground,x,y);
    }else if(tool==="Remove"){
        w.guards=w.guards.filter(g=>!g.route.some(same));w.sites=w.sites.filter(q=>!same(q));
    }else if(solid(s))return msg("Blocked tile. Check Collision to see obstacles.");
    else if(tool==="Start")w.start=p;
    else if(tool==="Exit")w.exit=p;
    else if(tool==="Beacon"){
        if(w.sites.some(same))w.sites=w.sites.filter(q=>!same(q));
        else if(w.sites.length<12)w.sites.push(p);else return msg("Maximum 12 beacons.");
    }else if(tool==="Patrol"){
        const hit=w.guards.findIndex(g=>same(g.route[0]));
        if(hit>=0)guard=hit;
        else if(guard<0){
            if(w.guards.length===24)return msg("Maximum 24 patrols.");
            guard=w.guards.push({kind:w.guards.length%2,route:[p]})-1;
        }else if(w.guards[guard].route.length<12)w.guards[guard].route.push(p);
        else return msg("Maximum 12 waypoints per patrol.");
        msg("Patrol "+(guard+1)+" · "+w.guards[guard].route.length+" points. Click Patrol again to start another.");
    }
    if(tool==="Stamp"||tool==="Erase"){
        if(w.roads){
            const edits=new Set(w.edits);
            if(tool==="Erase")edits.add(k);
            else brush.cells.forEach((stack,i)=>{
                if(stack[0]>=210)edits.add(k+i%brush.w+W*(i/brush.w|0));
            });
            w.edits=[...edits];
        }
        w.lots=(w.lots||[]).filter(l=>tool==="Stamp"&&brush.format==="atlas-parcel-v1"?!brush.cells.some((s,i)=>s.length&&x+i%brush.w>=l.x&&x+i%brush.w<l.x+l.w&&y+(i/brush.w|0)>=l.y&&y+(i/brush.w|0)<l.y+l.h):l.x+l.w<=x||l.y+l.h<=y||l.x>=x+(tool==="Stamp"?brush.w:1)||l.y>=y+(tool==="Stamp"?brush.h:1));
        if(tool==="Stamp"&&(brush.ref||brush.format==="atlas-parcel-v1"))w.lots.push({name:brush.name,x,y,w:brush.w,h:brush.h,source:brush.ref});
    }
    refresh();
}
function micro(i){return {name:i+" · "+label(index,i),bank:index,cells:[[i]],w:1,h:1};}
function choose(item){
    brush=item;mode("Stamp");
    const ref=item.ref||item.locations?.[0];
    $("locate").hidden=!ref||item.name==="Strip capture";
    if(ref)$("locate").onclick=()=>{
        $("shelf").selectedIndex=4;library();
        $("source").value=String(book.sources.findIndex(s=>s.id===ref[0]&&s.section===ref[1]));
        selectStrip();drawStrip([ref[2],ref[3],item.w,item.h]);
        $("strip").scrollTop=Math.max(0,ref[3]*$("original").clientWidth/12-60);
        $("locate").hidden=true;
        $("inspect").textContent=item.name+" · outlined in gold. Drag a new rectangle to copy it.";
    };
    $("inspect").textContent=item.name+" · "+item.w+"×"+item.h+
        (ref?" · slot "+ref[0]+" / strip "+(ref[1]+1)+" / "+ref[2]+","+ref[3]:"")+
        (item.locations?" · "+item.locations.length+" occurrences":"")+
        (item.category?" · "+item.category+" · "+item.contexts.join(", "):"")+
        (item.members?" · "+item.members.length+" groups · "+(item.locations?"inferred object":item.inferred?"inferred district":"mapped district"):"");
}
function thumbnail(item){
    const t=surface(item.w*16,item.h*16),c=t.getContext("2d");
    item.cells.forEach((s,i)=>paint(c,banks[index].tiles,s,i%item.w*16,(i/item.w|0)*16));
    const scale=Math.min(3,78/t.width,64/t.height);
    t.style.width=Math.max(1,Math.round(t.width*scale))+"px";return t;
}
function drawStrip(box){
    const c=ctx("original");
    strip.cells.forEach((s,i)=>paint(c,banks[index].tiles,s,i%12*16,(i/12|0)*16));
    if(box){c.strokeStyle="#ffda59";c.lineWidth=1;c.strokeRect(...box.map(v=>v*16));}
}
function selectStrip(){
    strip=book.sources[+$("source").value];drawStrip();
    $("inspect").textContent="Drag a rectangle across the original 12 × 72 strip to capture a district, including its ground.";
}
function library(){
    const tab=$("shelf").selectedIndex,q=$("query").value.toLowerCase();
    $("cards").replaceChildren();$("cards").hidden=tab>=4;$("strip").hidden=tab!==4;
    $("query").hidden=tab>=4;$("preview").hidden=tab!==5;
    $("inspect").textContent="";$("locate").hidden=true;
    if(tab===4){
        $("source").replaceChildren();
        book.sources.forEach((s,j)=>{if(s.bank===index)option("source","Slot "+s.id+" · strip "+(s.section+1),j);});
        selectStrip();return;
    }
    if(tab===5){
        const c=$("preview");c.width=8*24;c.height=2*4*28;
        units[index].forEach((unit,b)=>unit.walk.forEach((cycle,d)=>cycle.forEach((img,j)=>ctx("preview").drawImage(img,d*24,(4*b+j)*28))));
        $("inspect").textContent="North clockwise to northwest. Two uniforms, four phases. North and diagonals are inferred.";return;
    }
    const list=[book.objects,book.areas,Array.from({length:258},(_,i)=>micro(i)),book.candidates][tab];
    for(const item of list.filter(s=>s.bank===index&&[s.name,s.category,s.zone,...(s.contexts||[])].join(" ").toLowerCase().includes(q))){
        const b=button(item.name,()=>{choose(item);$("cards").querySelector(".active")?.classList.remove("active");b.classList.add("active");});
        if(tab===2)b.title=book.usage[index][item.cells[0][0]]+" placements";
        b.prepend(thumbnail(item));b.title ||= item.w+" × "+item.h;$("cards").append(b);
    }
    $("cards").scrollTop=0;
    $("inspect").textContent=tab===3?"Search by family, shape or district. Only template matches identify exact objects.":$("cards").childElementCount+" items · "+names[index];
}
function selectWorld(i){
    cancelFit();index=i;w=worlds[i];history=[];hover=null;$("world").selectedIndex=i;
    $("epochs").hidden=index===0;
    $("urban").hidden=index!==2;
    $("title").textContent=w.name;$("bank").textContent=names[i].toUpperCase()+"  /  60 × 58";
    $("seed").value=w.seed||1;brush=book.objects.find(p=>p.bank===i);
    $("query").value="";refresh();library();mode("Stamp");
    $("counts").textContent=book.usage[i].filter(Boolean).length+" observed micro tiles · "+
        book.sources.filter(s=>s.bank===i).length+" original strips · "+
        book.candidates.filter(s=>s.bank===i).length+" detected groups. Source atlas includes every layer, coordinates and placement count.";
}
function download(name,data){
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}));
    a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function loadWorlds(data){
    if(data?.version!==1||!Array.isArray(data.worlds)||data.worlds.length!==3)throw Error("Expected three Frontier worlds.");
    data.worlds.forEach((m,i)=>{
        if(m.growth?.events!==undefined&&(!Array.isArray(m.growth.events)||!Array.isArray(m.growth.routes)||
            !m.growth.routes.every(r=>Array.isArray(r.path)&&r.path.every(i=>Number.isInteger(i)&&i>=0&&i<W*H))||
            !Array.isArray(m.growth.centers)||m.growth.centers.some(c=>!c)||m.growth.events.some(e=>!e)))
            throw Error("Invalid settlement history");
        if(m.growth?.courts!==undefined&&(!Array.isArray(m.growth.courts)||
            !m.growth.courts.every(c=>Array.isArray(c?.patch)&&c.patch.every(j=>Number.isInteger(j)&&j>=0&&j<W*H))))
            throw Error("Invalid courtyard footprint");
        if(check(m).bank!==i||!Array.isArray(m.lots))throw Error("Invalid world order");
    });
    return data.worlds;
}
function bind(){
    for(const name of Object.keys(hints))$("tools").append(button(name,()=>mode(name)));
    $("world").onchange=()=>selectWorld($("world").selectedIndex);
    $("shelf").onchange=()=>{$("query").value="";library();};
    $("source").onchange=selectStrip;$("query").oninput=library;
    $("zoom").oninput=()=>{$("map").style.width=$("zoom").value*100+"%";};
    $("collision").onchange=renderMap;
    $("undo").onclick=()=>{cancelFit();if(history.length){guard=-1;worlds[index]=history.pop();refresh();}};
    $("traces").onchange=renderMap;
    $("evolve").onclick=()=>{
        const seed=Math.max(1,Math.min(999999,Math.floor(+$("seed").value)||1));
        const next=historical(book,index,seed,+$("epoch").value);
        checkpoint();worlds[index]=next;guard=-1;hover=null;cancelFit();refresh();
        msg("Seed "+seed+" · parcel colors follow centers, R marks redevelopment. Undo restores the previous map.");
    };
    $("town").onclick=()=>{
        const seed=Math.max(1,Math.min(999999,Math.floor(+$("seed").value)||1));
        const next=town(book,seed,+$("phase").value);
        checkpoint();worlds[index]=next;guard=-1;hover=null;cancelFit();refresh();
        msg("Market town · stage "+next.growth.stage+" · seed "+seed+". Undo restores the previous map.");
    };
    $("generate").onclick=()=>{cancelFit();
        checkpoint();worlds[index]=generate(book,index,Math.max(1,Math.floor(+$("seed").value)||1));
        guard=-1;refresh();msg("New layout · seed "+w.seed);
    };
    $("map").onpointerdown=ev=>{
        if(proposal)return msg("Apply or cancel the street preview first.");
        const el=$("map");el.setPointerCapture(ev.pointerId);
        if(tool!=="Pick"&&!(tool==="Stamp"&&brush?.format==="atlas-parcel-v1"))checkpoint();
        hover=cell(el,ev,W,H);drag=tool==="Erase"||tool==="Stamp"&&brush?.w===1&&brush.h===1;
        edit(hover,ev.shiftKey);
    };
    $("map").onpointermove=ev=>{
        const p=cell($("map"),ev,W,H);
        if(hover&&p[0]===hover[0]&&p[1]===hover[1])return;
        hover=p;
        const stack=w.cells[p[1]*W+p[0]];
        $("pos").textContent=p.join(", ")+" · "+stack.join(" → ")+" · "+label(index,stack.at(-1));
        if(drag)edit(p,ev.shiftKey);else renderMap();
    };
    $("map").onpointerup=$("map").onpointercancel=()=>{drag=false;};
    $("map").onpointerleave=()=>{hover=null;renderMap();};
    let anchor;
    const el=$("original");
    el.onpointerdown=ev=>{el.setPointerCapture(ev.pointerId);anchor=cell(el,ev,12,72);};
    el.onpointermove=ev=>{if(anchor)drawStrip(rect(anchor,cell(el,ev,12,72)));};
    el.onpointerup=ev=>{
        if(!anchor)return;
        const box=rect(anchor,cell(el,ev,12,72));anchor=null;drawStrip(box);
        if(box[3]>H)return msg("Select at most 58 rows for this world.");
        choose({name:"Strip capture",...region(strip,...box)});
    };
    $("save").onclick=()=>{try{
        worlds.forEach(check);localStorage.setItem(storage,JSON.stringify({version:1,worlds}));msg("Campaign saved in this browser.");
    }catch(err){msg(err.message);}};
    $("export").onclick=()=>download("frontier.json",{version:1,worlds});
    $("atlas").onclick=()=>download("terrain-atlas.json",atlas(book,worlds));
    $("png").onclick=()=>{
        const canvas=surface(16*16,17*16),c=canvas.getContext("2d");
        banks[index].tiles.forEach((t,i)=>c.drawImage(t,i%16*16,(i>>4)*16));
        const a=document.createElement("a");a.download="tiles-"+index+".png";a.href=canvas.toDataURL();a.click();
    };
    $("district").onclick=()=>{
        try{
            const next=neighborhood(book,brush,Math.max(1,Math.min(999999,Math.floor(+$("seed").value)||1)),+$("growth").value);
            checkpoint();worlds[index]=next;guard=-1;hover=null;cancelFit();refresh();
            msg("New neighborhood · seed "+next.seed+". Change Seed and rebuild for another layout. Undo restores the previous map.");
        }catch(err){msg(err.message);}
    };
    $("fit").onclick=()=>{
        proposal=fitStreet(w,brush);
        if(!proposal)return msg("No clear approach within ten tiles. Try a smaller parcel or one entrance.");
        $("applyFit").hidden=$("cancelFit").hidden=false;
        msg("Preview at "+proposal.x+", "+proposal.y+" · "+proposal.links.length+" connecting tiles. "+
            (proposal.displaced?"Existing structures or paving will be replaced.":"Clear footprint."));
        renderMap();
    };
    $("cancelFit").onclick=()=>{cancelFit();renderMap();msg("Preview cancelled.");};
    $("applyFit").onclick=()=>{
        const {x,y,links}=proposal;
        cancelFit();
        edit([x,y]);
        for(const i of links)w.cells[i]=[w.cells[i][0],186];
        refresh();
    };
    $("import").onchange=async ev=>{
        try{
            const data=JSON.parse(await ev.target.files[0].text());
            if(data?.format==="atlas-parcel-v1"){
                const {bank,w:width,h:height,cells,ports,name}=data;
                if(bank!==1||typeof name!=="string"||name.length>80||
                    !Number.isInteger(width)||width<1||width>W||!Number.isInteger(height)||height<2||height>H||
                    !Array.isArray(cells)||cells.length!==width*height||cells.some(s=>!Array.isArray(s)||s.length>64||
                        s.some((t,j)=>!Number.isInteger(t)||t<(j?0:210)||t>=(j?210:258)))||
                    !Array.isArray(ports)||!ports.length||ports.length>width*2||ports.some(p=>!Array.isArray(p)||p.length!==2||
                        !Number.isInteger(p[0])||p[0]<0||p[0]>=width||![0,height-1].includes(p[1])||!cells[p[1]*width+p[0]].length||solid(cells[p[1]*width+p[0]])))
                    throw Error("Invalid ATLAS country parcel.");
                if(index!==bank)throw Error("Select The Orchard before importing this stamp.");
                const offsets=data.offsets;
                if(offsets!==undefined&&(!Array.isArray(offsets)||offsets.length>16||
                    offsets.some(o=>!o||!Number.isInteger(o.span)||o.span<1||o.span>5)))
                    throw Error("Invalid street offsets.");
                const networks=data.networks;
                if(networks!==undefined&&(!Array.isArray(networks)||networks.length>16||networks.some(n=>
                    !n||!Array.isArray(n.nodes)||!Array.isArray(n.centers)||n.nodes.length!==n.centers.length||n.nodes.length>32||
                    n.nodes.some(id=>typeof id!=="string")||n.centers.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isInteger)))))
                    throw Error("Invalid network history.");
                choose({format:data.format,bank,name,w:width,h:height,cells,ports,offsets,networks});
                msg("ATLAS stamp ready · hover to preview, click to place.");
            }else{
                worlds=loadWorlds(data);selectWorld(0);msg("Campaign loaded. Save to keep it.");
            }
        }
        catch(err){msg(err.message);}finally{ev.target.value="";}
    };
}

const keys=new Set(),game=ctx("screen"),radar=ctx("radar");
game.scale(3,3);game.imageSmoothingEnabled=false;
const sound=[3,4,5].map(i=>new Audio("/library/dogs-of-war/sfx-"+i+".wav"));
sound.forEach(s=>s.volume=.16);
let muted=false,last=0,acc=0,delay=0,finished=false;
function status(){
    $("pause").textContent=paused?"Resume":"Pause";
    $("auto").textContent=auto?"Autopilot on":"Autopilot off";
    $("auto").classList.toggle("main",auto);
}
function launch(i,carry){
    if(i!==index)selectWorld(i);
    deploy(e,w,carry);drive.reset();
    active=true;finished=paused=false;keys.clear();delay=0;last=performance.now();acc=0;
    $("editor").hidden=true;$("game").hidden=false;
    for(const id of ["watch","test","world"])$(id).hidden=true;
    $("back").hidden=false;$("result").textContent=series?"Campaign · "+(i+1)+" / 3":"Map playtest";
    status();drawGame(1);
}
function begin(all){
    try{
        if(all)worlds.forEach(check);else check(w);
        series=auto=all;launch(all?0:index,false);
    }catch(err){msg(err.message);}
}
function control(){
    const down=(...codes)=>codes.some(k=>keys.has(k));
    const x=+down("ArrowRight","KeyD")-down("ArrowLeft","KeyA");
    const y=+down("ArrowDown","KeyS")-down("ArrowUp","KeyW");
    const shoot=+down("Space","KeyZ");
    if(auto&&!x&&!y&&!shoot)drive();
    else{drive.reset();e.free_step(x,y,shoot,0);}
    const bits=e.status(4);
    if(!muted)sound.forEach((s,i)=>{if(bits&(1<<i)){s.currentTime=0;s.play().catch(()=>{});}});
    if(e.status(2)){
        const win=e.status(2)===1;
        if(win&&series&&index<2)delay=110;
        else finished=true;
        $("result").textContent=!win?"Mission failed · Return to editor to retry":delay?"Sector secured · Next up, "+worlds[index+1].name:series?"Campaign complete":"Mission complete";
    }
}
function drawGame(f){
    const lerp=(p,q)=>(p+(q-p)*f)/256;
    const cx=lerp(e.free_info(4),e.free_info(2)),cy=lerp(e.free_info(5),e.free_info(3));
    const current=e.free_info(0),dest=e.free_info(1),goal=[dest%W,dest/W|0];
    game.drawImage(terrain,-cx,-cy);
    game.save();game.translate(-cx,-cy);
    mark(game,goal,current<w.sites.length?current+1:"E","#ffe782");
    game.restore();
    for(let i=120;i>=0;i--){
        const k=i*8;if(!a[k+4])continue;
        const x=lerp(prev[2*i],a[k])-cx,y=lerp(prev[2*i+1],a[k+1])-cy;
        const d=a[k+2],frame=a[k+3],type=a[k+6],age=a[k+7];
        if(x< -18||y< -18||x>210||y>218)continue;
        if(i>=26){
            game.beginPath();game.moveTo(x-d/440,y-frame/440);game.lineTo(x,y);
            game.lineWidth=3;game.strokeStyle="#291626";game.stroke();
            game.lineWidth=1.6;game.strokeStyle=type?"#ff326c":"#ffe580";game.stroke();continue;
        }
        if(i){
            const unit=units[index][(type-3)%2];
            const sprite=type>=5?unit.fall[Math.min(4,age/5|0)]:unit.walk[d][frame];
            game.drawImage(sprite,x-12,y-14);
            if(type>=5&&age<9){
                game.fillStyle="#df2c27";
                for(let j=0;j<5;j++)game.fillRect(x+Math.cos(j*2)*age,y+Math.sin(j*2)*age,2,2);
            }
        }else{
            if(e.status(3)%8>4)continue;
            const pose=frame===4?[32,39,35,36,33,37,34,38][d]:e.walk_pose(d,frame)-40;
            game.drawImage(actors[index][pose],x-16,y-12);
            game.fillStyle="#ffdb59";game.fillRect(x-3,y-17,7,1);
        }
    }
    const destX=goal[0]*16+8-cx,destY=goal[1]*16+8-cy;
    if(destX<6||destX>186||destY<6||destY>194){
        const angle=Math.atan2(destY-100,destX-96);
        game.save();game.translate(Math.min(184,Math.max(8,destX)),Math.min(192,Math.max(8,destY)));
        game.rotate(angle);game.beginPath();game.moveTo(5,0);game.lineTo(-4,-4);game.lineTo(-4,4);
        game.closePath();game.fillStyle="#ffde6b";game.fill();game.restore();
    }
    radar.drawImage(terrain,0,0,360,348);
    radar.fillStyle="#ffda59";radar.fillRect(goal[0]*6-2,goal[1]*6-2,10,10);
    radar.strokeStyle="#fff";radar.lineWidth=1.5;radar.strokeRect(cx*.375,cy*.375,72,75);
    for(let i=0;i<25;i++)if(a[i*8+4]&&a[i*8+6]<5){
        radar.fillStyle=i?"#ff775e":"#7ffff4";radar.fillRect(a[i*8]/256*.375-2,a[i*8+1]/256*.375-2,5,5);
    }
    const gun=e.kit(1,0);
    $("hud").textContent="Lives "+a[4]+"    Score "+e.status(1)+"\nBeacons "+current+" / "+w.sites.length+
        "    Kills "+e.status(6)+"\n"+(gun===13?"M134":"SA80")+" · "+e.kit(3,18+e.kit(4,gun))+" rounds";
}
function loop(time){
    if(active&&!paused&&!finished){
        acc+=Math.max(0,Math.min(100,time-last));
        while(acc>=20&&!finished){
            acc-=20;
            if(delay){if(!--delay)launch(index+1,true);}
            else control();
        }
        drawGame(finished||delay?1:acc/20);
    }
    last=time;requestAnimationFrame(loop);
}
function bindGame(){
    $("back").onclick=()=>{
        active=false;keys.clear();$("back").hidden=$("game").hidden=true;
        for(const id of ["editor","watch","test","world"])$(id).hidden=false;
        refresh();
    };
    $("auto").onclick=()=>{auto=!auto;drive.reset();status();};
    $("pause").onclick=()=>{paused=!paused;keys.clear();status();};
    $("audio").onclick=()=>{muted=!muted;$("audio").textContent=muted?"Sound off":"Sound on";};
    $("test").onclick=()=>begin(false);$("watch").onclick=()=>begin(true);
    window.onkeydown=ev=>{
        if(!active||! /^(Arrow(Left|Right|Up|Down)|Key[WASDZXP]|Space)$/.test(ev.code))return;
        ev.preventDefault();keys.add(ev.code);
        if(!ev.repeat&&ev.code==="KeyP")$("pause").click();
        if(!ev.repeat&&ev.code==="KeyX")e.change_weapon();
    };
    window.onkeyup=ev=>keys.delete(ev.code);
    window.onblur=()=>{keys.clear();if(active&&!auto){paused=true;status();}};
}
async function boot(){
    const [{missions,banks:terrainBanks},wasm,body]=await Promise.all([
        source(),fetch("shooter.wasm?v=22").then(r=>r.arrayBuffer()),binary("graphics-0.bin")
    ]);
    banks=terrainBanks;book=catalog(missions);
    engine=await WebAssembly.instantiate(wasm);e=engine.instance.exports;drive=worldCoach(e,engine.module);
    a=new Int32Array(e.memory.buffer,e.entities(),149*8);
    prev=new Int32Array(e.memory.buffer,e.previous(),242);
    units=await Promise.all(banks.map((b,i)=>infantry(i,b.palette)));
    actors=banks.map(b=>Array.from({length:40},(_,i)=>planar(body,{width:32,height:25,offset:0x191c},i,b.palette,true)));
    const params=new URLSearchParams(location.search),seed=Number(params.get("seed"));
    const preview=Number.isInteger(seed)&&seed>0&&seed<=999999;
    const era=Number(params.get("era"));
    worlds=themes.map((_,i)=>preview&&i&&[1,2,3].includes(era)?historical(book,i,seed,era):generate(book,i,preview?seed:1));
    try{const saved=localStorage.getItem(storage);if(saved&&!preview)worlds=loadWorlds(JSON.parse(saved));}catch(err){console.warn(err);}
    worlds.forEach((s,i)=>option("world",s.name,i));
    bind();bindGame();selectWorld(Math.max(0,["desert","orchard","town"].indexOf(params.get("map"))));
    if(preview)msg("Seed "+seed+" preview · Save replaces the local campaign.");
    requestAnimationFrame(loop);
}
boot().catch(err=>{msg(err.message);console.error(err);});
