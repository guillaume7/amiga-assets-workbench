const el=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const id=query.get("game");
const hybrid=id==="ik-plus" && query.get("wasm")==="1";
const status=el("status");
const media=i=>"/play/"+id+"/"+i+".adf";
async function setupVideo(){
    const response=await fetch("duel.wasm?pal=1");
    const {instance:{exports:core}}=await WebAssembly.instantiate(await response.arrayBuffer());
    const input=new Uint8Array(core.memory.buffer,core.pal_buffer(),720*568*4);
    const output=new ImageData(new Uint8ClampedArray(core.memory.buffer,core.pal_frame(),320*200*4),320);
    const display=el("screen").getContext("2d");
    // Hook only the emulator's presentation canvas. Other canvases retain their original presentation.
    const put=CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.putImageData=function(image,...args){
        if(!el("myVideo").contains(this.canvas)||image.width!==720||image.height!==568)
            return put.call(this,image,...args);
        input.set(image.data);
        core.pal_frame();
        el("myVideo").hidden=true;
        el("screen").hidden=false;
        put.call(display,output,0,0);
    };
}
function controls(){
    const keys=["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","KeyZ"];
    const held=new Map();
    function change(source,index,down){
        if(harnessState.phase!=="running")return;
        const mask=()=>Array.from(held.values()).reduce((a,b)=>a|b,0);
        const before=mask();
        if(down)held.set(source,1<<index);else held.delete(source);
        const after=mask();
        for(const bit of [1,2,4,8,16])if((before^after)&bit)
            SAER.input.registerEvent(1,bit===16?SAEC_Input_Event_Press:SAEC_Input_Event_JoystickMove,
                bit===16?1:bit,Boolean(after&bit));
    }
    for(const event of ["keydown","keyup"])window.addEventListener(event,e=>{
        const i=keys.indexOf(e.code);
        if(i<0||e.target===el("disk")&&event==="keydown")return;
        e.preventDefault();e.stopImmediatePropagation();
        change(e.code,i,event==="keydown");
    },true);
    document.querySelectorAll("#keys button").forEach((b,i)=>{
        b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);change(e.pointerId,i,true);};
        b.onlostpointercapture=e=>change(e.pointerId,i,false);
    });
    const release=()=>{for(const key of held.keys())change(key,0,false);};
    window.addEventListener("blur",release);
    let paused=false,muted=false;
    el("pause").onclick=()=>{release();sae.pause(paused=!paused);el("pause").textContent=paused?"Resume":"Pause";};
    el("mute").onclick=()=>{sae.mute(muted=!muted);el("mute").textContent=muted?"Unmute":"Mute";};
    el("disk").onchange=e=>{swapDisk(media(e.target.value),0);e.target.blur();};
}
async function boot(){
    const games=await (await fetch("/library/index.json")).json();
    const game=games.find(g=>g.id===id);
    if(!game?.disks)throw Error("Game disk, SAE or Kickstart unavailable");
    document.title=el("game").textContent=game.title;
    el("back").href="/?game="+id;
    el("restart").onclick=()=>location.reload();
    if(hybrid){
        el("mode").textContent="C/WASM display · SAE logic & Paula";
        await setupVideo();
    }
    for(let i=0;i<game.disks;i++)el("disk").add(new Option("DF0 · Disk "+(i+1),i));
    el("disk").hidden=game.disks<2;
    const modules="prototypes utils dms config roms memory autoconf expansion events gayle ide filesys hardfile dongle input serpar custom blitter copper playfield video audio cia disk rtc m68k cpu amiga harness";
    // Load after window.load so the test harness cannot auto-start with arbitrary URL parameters.
    if(document.readyState!=="complete")await new Promise(resolve=>window.addEventListener("load",resolve,{once:true}));
    for(const name of modules.split(" "))await new Promise((resolve,reject)=>{
        const script=document.createElement("script");
        script.src="/sae/"+name+".js";script.onload=resolve;
        script.onerror=()=>reject(Error("Cannot load SAE "+name));document.head.append(script);
    });
    const settings={video:"canvas",compat:"1",fast:"0",chip:"512",slow:"512",audio:"1",
        rom:"/play/kick.rom",adf:media(0),df1:game.disks>1?media(1):""};
    window.param=(name,fallback)=>Object.hasOwn(settings,name)?settings[name]:fallback;
    controls();
    init();
    const timer=setInterval(()=>{
        status.textContent=harnessState.error||("A500 · "+harnessState.phase);
        if(harnessState.error)clearInterval(timer);
        el("disk").disabled=el("pause").disabled=el("mute").disabled=harnessState.phase!=="running";
    },300);
}
boot().catch(error=>status.textContent=error.message);
