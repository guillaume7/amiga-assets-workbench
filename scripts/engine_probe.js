// Installed before the game loads. Only advance requestAnimationFrame on demand.
let pending=new Map(), serial=0, clock=0;
window.requestAnimationFrame=callback=>{pending.set(++serial,callback);return serial;};
window.cancelAnimationFrame=id=>pending.delete(id);
window.engineReady=()=>pending.size>0;
window.playTrace=plan=>{
    const canvas=document.querySelector(plan.canvas??"canvas");
    let keys=0,elapsed=0;
    const captures=[];
    for(let frame=1;frame<=plan.frames.at(-1);frame++){
        const next=plan.inputs[frame]??keys;
        plan.keys.forEach((code,index)=>{
            const bit=1<<index;
            if(code&&((keys^next)&bit)){
                window.dispatchEvent(new KeyboardEvent(next&bit?"keydown":"keyup",{code}));
            }
        });
        keys=next;
        const callbacks=pending;
        pending=new Map();
        clock+=20;
        const start=performance.now();
        for(const callback of callbacks.values())callback(clock);
        elapsed+=performance.now()-start;
        if(plan.frames.includes(frame)){
            captures.push({frame,buttons:keys,png:canvas.toDataURL()});
        }
    }
    return {elapsed,captures};
};
