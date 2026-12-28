// Look ahead in an isolated copy of the same WASM build. Only ordinary
// joystick and pilot calls ever reach the live engine.
export function coach(live,module){
    const sim=new WebAssembly.Instance(module).exports;
    const source=new Uint8Array(live.memory.buffer),copy=new Uint8Array(sim.memory.buffer);
    const actor=new Int32Array(sim.memory.buffer,sim.entities(),8);
    let next=0,turn=-1,until=0;
    function rollout(dir,duration){
        copy.set(source);
        let t=0;
        for(;t<48;t++){
            if(t<duration)sim.steer(dir);else sim.pilot();
            if(sim.kit(5,0)>=0)break;
            if(sim.status(2))return sim.status(2)===1?1e7:-1e7;
        }
        const side=sim.crossing(0);
        const offset=side?Math.abs(actor[0]/256-(side<0?144:48)):Math.abs(actor[1]/256-sim.status(0)-152);
        return t*10000-offset*2+sim.status(6)-live.status(6)+live.status(0)-sim.status(0);
    }
    function run(){
        const tick=live.status(5);
        if(tick>=next&&live.kit(5,0)<0){
            let score=rollout(-1,0);
            turn=-1;next=tick+12;
            if(score<479000){
                for(const length of [8,16,24])for(let dir=0;dir<=8;dir++){
                    const value=rollout(dir,length);
                    if(value>score){score=value;turn=dir;until=tick+length;}
                }
                next=turn<0?tick+2:until;
            }
        }
        return turn>=0&&tick<until?live.steer(turn):live.pilot();
    }
    run.reset=()=>{next=until=0;turn=-1;};
    return run;
}

// Free-roaming pilot. Forecast the live navigation policy, then try short
// evasive runs in each compass direction only when a hit is predicted.
export function worldCoach(live,module){
    const sim=new WebAssembly.Instance(module).exports;
    const source=new Uint8Array(live.memory.buffer),copy=new Uint8Array(sim.memory.buffer);
    const directions=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,0]];
    let next=0,turn=8,until=0,progress=-Infinity,last=0,attempt=0;
    function rollout(dir,duration){
        copy.set(source);
        for(let i=0;i<48;i++){
            if(i<duration)sim.free_step(...directions[dir],0,0);
            else sim.free_step(0,0,0,1);
            if(sim.status(4)&4)return i*10000;
            if(sim.status(2))return sim.status(2)===1?1e7:-1;
        }
        return 500000+(sim.free_info(0)-live.free_info(0))*1000-sim.free_info(6)+(sim.status(6)-live.status(6))*10;
    }
    function run(){
        const tick=live.status(5);
        if(tick>=next){
            next=tick+10;until=tick;
            let best=rollout(8,0);
            const position=live.free_info(0)*10000-live.free_info(6);
            if(position>progress){attempt=0;progress=position;last=tick;}
            // A safe trajectory can still oscillate beside a doorway.
            // Compare detours if no closer cell has been reached recently.
            const stuck=tick-last>=90;
            if(stuck){last=tick;attempt++;if(best>=480000)best=480000;}
            if(best<480000||stuck){
                for(const n of (stuck?[48,39,32,24,16,9]:[9,16,24,32]))for(let d=0;d<9;d++){
                    const value=rollout(d,n)+(stuck?((attempt*73+d*13+n*5)%41):0);
                    if(value>best){best=value;turn=d;until=tick+n;}
                }
                next=Math.max(tick+1,until);
            }
        }
        if(tick<until)live.free_step(...directions[turn],0,0);
        else live.free_step(0,0,0,1);
    }
    run.reset=()=>{next=until=last=0;progress=-Infinity;};
    return run;
}
