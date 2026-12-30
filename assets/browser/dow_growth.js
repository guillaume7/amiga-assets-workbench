import {W,H,ground,put,check} from "./dow_worlds.js";

// The road through the market remains fixed. Shorter branches terminate at
// its kerbs. Infill occupies the back of a block before the outskirts grow.
export function town(book,seed=1,stage=3){
    let state=Math.imul(seed,2654435761)>>>0;
    const roll=n=>Math.floor((state=(Math.imul(state,1664525)+1013904223)>>>0)*n/4294967296);
    const spine=26+roll(7),upper=13+roll(3),lower=39+roll(3);
    const cells=Array.from({length:W*H},(_,i)=>[ground(2,i%W,i/W|0)]);
    const lots=[],guards=[],sites=[],world={name:"Last Tram",seed,bank:2,cells,lots,guards,sites,
        start:[spine,H-3],exit:[spine,2],growth:{stage,spine,upper,lower}};
    const tile=(x,y,n,...layers)=>{cells[y*W+x]=[ground(n,x,y),...layers];};
    function fill(x,y,w,h,n){
        for(let v=y;v<y+h;v++)for(let u=x;u<x+w;u++)tile(u,v,n);
    }
    function stamp(name,x,y){
        const p=book.objects.find(o=>o.bank===2&&o.name===name);
        if(!put(world,p,x,y))throw Error("Invalid placement: "+name);
        lots.push({x,y,w:p.w,h:p.h,name,source:p.ref});
    }
    function shop(x,y,id){
        const j=id===2?2:0,sx=id===2?5:6,sy=id===2?42:63;
        const src=book.sources.find(s=>s.id===id&&s.section===j);
        for(let v=0;v<4;v++)for(let u=0;u<5;u++)
            cells[(y+v)*W+x+u]=src.cells[(sy+v)*12+sx+u].slice();
        lots.push({name:"Shop",x,y,w:5,h:4,source:[id,j,sx,sy]});
    }
    function tree(x,y){
        // Complete two-row canopy in 2.1, (10,36).
        for(let i=0;i<4;i++)cells[(y+(i>>1))*W+x+i%2].push(96+i);
        lots.push({x,y,w:2,h:2,name:"Tree",source:[2,1,10,36]});
    }
    // 3.1 has a four-cell carriageway and a 4 × 3 crossing.
    fill(spine-5,0,10,H,1);
    for(let y=0;y<H;y++){
        tile(spine-3,y,1,181);tile(spine+2,y,1,182);
        for(let x=spine-2;x<spine+2;x++)tile(x,y,3);
    }
    function arm(y,left,r){
        const a=left?0:spine+2,b=left?spine-3:W-1;
        for(let u=a;u<=b;u++){
            tile(u,y-r-1,1,180);tile(u,y+r+1,1,179);
            for(let v=y-r;v<=y+r;v++)tile(u,v,3,...(r===2&&v===y&&u%2===0?[129]:[]));
        }
    }
    arm(upper,true,2);arm(lower,false,2);
    // Square and sheltered green share a pavement. Keep a clear arcade.
    fill(spine-19,upper+4,15,17,5);
    stamp("Shops",spine-17,upper+5);
    fill(spine-17,upper+12,9,7,2);
    for(const x of [spine-17,spine-12]){
        stamp("Hedge",x,upper+12);stamp("Hedge",x,upper+18);
    }
    fill(spine-13,upper+12,1,7,1);
    tree(spine-16,upper+14);tree(spine-11,upper+14);
    stamp("Zebra crossing",spine-2,upper+11);
    fill(spine+5,lower-10,15,7,1);
    shop(spine+6,lower-9,11);shop(spine+13,lower-9,2);
    if(stage>=2){
        arm(upper+6,false,1);arm(lower-2,true,1);
        for(const [a,b,y] of [[1,spine-5,upper-4],[spine+5,W-1,upper+4],[1,spine-19,lower-4],[spine+5,W-1,lower+11]]){
            fill(a,y-7,b-a,7,1);
            let u=a+roll(3);
            while(u+5<=b){
                if(b-u>=10&&roll(3)===0){
                    stamp("Shops",u,y-6);u+=10+roll(3);
                }else{
                    shop(u,y-6,roll(2)?2:11);u+=6+roll(4);
                }
            }
        }
        stamp("Zebra crossing",spine-2,upper-4);
    }
    if(stage>=3){
        // A terminal on the west spur and a service yard behind the shops.
        fill(2,lower+1,spine-7,H-lower-2,4);
        stamp("Bus",3,lower+3);stamp("Bus",8,lower+4);
        fill(13,lower+3,spine-20,10,2);
        for(let y=lower+4;y<=lower+10;y+=5)tree(14,y);
        for(let u=3;u<=9;u++)tile(u,lower,3);
        // Keep a public passage through the small northern park.
        fill(spine+5,5,W-spine-5,2,4);
        fill(47,7,2,upper-10,4);
        for(let u=spine+7;u<W-2;u+=6){
            tree(u,2);
            if(u+1<47||u>48)tree(u,9);
        }
        fill(spine+6,upper+9,W-spine-8,lower-upper-20,1);
        fill(spine+5,upper+9,2,lower-upper-20,1);
        for(let v=upper+9;v<upper+12;v++)tile(spine+2,v,3);
        for(let x=spine+7;x<W-4;x+=4)stamp(["Grey car","Yellow car","Red car","Brown car"][roll(4)],x,upper+10);
        for(let x=2;x<spine-23;x+=4)stamp("Hedge",x,upper+6);
    }
    sites.push([spine+10,lower],[spine-6,upper+11],[6,upper],[spine,upper-5]);
    for(const [x,y] of [[spine,48],[spine,35],[spine,25],[spine,12],[spine,6],[9,upper],[18,upper],[45,lower],[53,lower]]){
        const vertical=x===spine;
        guards.push({kind:guards.length%2,route:vertical?[[x-1,y-2],[x+1,y+2]]:[[x-2,y-1],[x+2,y+1]]});
    }
    return check(world);
}
