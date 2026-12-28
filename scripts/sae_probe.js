window.captures=[];
window.elapsed=0;
let startTime, buttons=0, previous=-1, overhead=0;
window.probe=frame=>{
    if(frame===previous||window.failure)return;
    if(previous<0 && plan.paula){
        window.paula=[];
        for(const reg of ["LCH","LCL","LEN","PER","VOL"]){
            const name="AUDx"+reg, write=SAER.audio[name];
            SAER.audio[name]=function(channel,value){
                if(previous>=plan.paula && paula.length<100000)
                    paula.push([harnessFrames(),channel,reg,value]);
                return write.apply(this,arguments);
            };
        }
    }
    previous=frame;
    const now=performance.now();
    startTime??=now;
    try{
        for(const [code,down] of plan.keyboard?.[frame]??[])
            SAER.input.keyPress(new KeyboardEvent(down?"keydown":"keyup",{code}),down);
        const next=plan.inputs[frame]??buttons;
        for(const bit of [1,2,4,8,16,32]){
            if((next^buttons)&bit){
                const type=bit<16?SAEC_Input_Event_JoystickMove:SAEC_Input_Event_Press;
                SAER.input.registerEvent(1,type,bit<16?bit:bit>>4,Boolean(next&bit));
            }
        }
        buttons=next;
        if(plan.trace && frame>=plan.trace){
            const row=[frame,buttons];
            for(const [address,length] of plan.watch){
                if(address<0||length<1||length>4096||address+length>524288)throw Error("Invalid trace range");
                for(let i=0;i<length;i++)row.push(SAER_Memory_get8(address+i));
            }
            (window.traceRows??=[]).push(row);
        }
        if(!plan.frames.includes(frame))return;
        const ram={};
        for(const [address,length] of plan.watch??[]){
            if(address<0||length<1||length>4096||address+length>524288)throw Error("Invalid chip RAM range");
            ram[address.toString(16)]=Array.from({length},(_,i)=>SAER_Memory_get8(address+i).toString(16).padStart(2,"0")).join("");
        }
        elapsed=now-startTime-overhead;
        captures.push({frame,buttons,ram,pc:SAER_CPU_getPC(),png:document.querySelector("#myVideo canvas").toDataURL()});
        overhead+=performance.now()-now;
    }catch(error){window.failure=String(error);}
};
window.recordPC=regs=>{
    const f=harnessFrames();
    if(f<(plan.trace||0))return;
    // Controlled practice experiments only. Change the mode selector once,
    // leaving the disk and the bonus routine itself untouched.
    if(plan.ikPractice && regs.instruction_pc===0xb4a && !window.practiceFrame &&
       SAER_Memory_get8(0x678)===3){
        SAER_Memory_put8(0x678,plan.ikPractice==="balls"?5:7);
        window.practiceFrame=f;
    }
    const rows=window.instructions??=[];
    if(rows.length>=30000)return;
    const row=[f,regs.instruction_pc,SAER_Memory_get32(regs.a[7]),...regs.d,SAER_Memory_get32(regs.a[7]+4)];
    for(const [a,n] of plan.pcWatch??[]){
        if(a<0||n<1||n>128||a+n>524288)throw Error("Invalid PC watch");
        for(let i=0;i<n;i++)row.push(SAER_Memory_get8(a+i));
    }
    rows.push(row);
};
