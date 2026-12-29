import {W,H,solid,put,check,ground} from "./dow_worlds.js";

// Measure the straight approach from each opening before changing the map.
// Rank short approaches, intact streets and proximity to existing houses.
export function fitStreet(world,part){
    const street=s=>s[0]>=210&&s[0]<218||s.includes(185)||s.includes(186);
    const homes=world.lots.filter(l=>l.name==="Cottage"||l.name==="Garden cottages");
    const options=[];
    for(let y=1;y+part.h<H;y++)for(let x=0;x+part.w<=W;x++){
        const links=[];
        let ok=true;
        for(const [u,v] of part.ports){
            const dy=v===0?-1:1;
            let found=false;
            for(let d=1;d<=10;d++){
                const row=y+v+d*dy;
                if(row<0||row>=H)break;
                const i=row*W+x+u,s=world.cells[i];
                if(solid(s))break;
                if(street(s)){found=true;break;}
                links.push(i);
            }
            if(!found){ok=false;break;}
        }
        if(!ok)continue;
        // Never bisect a recorded building or compound at a recessed edge.
        const covers=(u,v)=>u>=x&&u<x+part.w&&v>=y&&v<y+part.h&&
            part.cells[(v-y)*part.w+u-x].length>0;
        let buildings=0;
        for(const lot of world.lots){
            if(lot.x+lot.w<=x||lot.y+lot.h<=y||lot.x>=x+part.w||lot.y>=y+part.h)continue;
            if(!Number.isInteger(lot.w)||!Number.isInteger(lot.h)||lot.w>W||lot.h>H){ok=false;break;}
            let covered=0;
            for(let j=0;j<lot.h;j++)for(let i=0;i<lot.w;i++)
                if(covers(lot.x+i,lot.y+j))covered++;
            if(!covered)continue;
            if(!["Tree","Fence"].includes(lot.name)){
                if(covered!==lot.w*lot.h){ok=false;break;}
                buildings++;
            }
        }
        if(!ok)continue;
        let displaced=0;
        for(let i=0;i<part.cells.length;i++){
            if(!part.cells[i].length)continue;
            const s=world.cells[(y+(i/part.w|0))*W+x+i%part.w];
            if(street(s))displaced+=5;
            if(solid(s))displaced++;
        }
        const near=Math.min(20,...homes.map(l=>Math.hypot(l.x-(x+part.w/2),l.y-(y+part.h))));
        options.push({x,y,links,displaced,buildings,score:buildings*150+displaced*10+links.length*3+near});
    }
    options.sort((a,b)=>a.score-b.score);
    for(const option of options){
        const {x,y}=option,trial={...world,cells:world.cells.slice()};
        put(trial,part,x,y);
        try{
            check(trial);
            for(const [u,v] of part.ports)check({...trial,exit:[x+u,y+v]});
            return option;
        }catch{continue;}
    }
    return null;
}

// A new block starts at the gates. The north and south street positions
// follow the parcel depth, while house thresholds sit three rows off paving.
export function neighborhood(book,part){
    if(part.w>34||part.h>31)throw Error("Choose a smaller parcel.");
    const cells=Array.from({length:W*H},(_,i)=>[ground(2,i%W,i/W|0)]);
    const lots=[],guards=[],world={name:"The Orchard",bank:1,seed:1,cells,lots,guards,
        start:[29,55],exit:[30,2],sites:[]};
    const x=Math.floor((W-part.w)/2),y=Math.floor((H-part.h)/2);
    const north=y-2,south=y+part.h+1;
    const west=x-3,east=x+part.w+2;
    const add=(u,v,t)=>cells[v*W+u].push(t);
    function stamp(name,u,v){
        const p=book.objects.find(o=>o.bank===1&&o.name===name);
        if(!put(world,p,u,v))throw Error("Missing country stamp "+name);
        lots.push({x:u,y:v,w:p.w,h:p.h,name,source:p.ref});
    }
    function lane(a,b,v){
        for(let u=a;u<=b;u++)add(u,v,185);
    }
    function avenue(u,a,b){
        for(let v=a;v<=b;v++)add(u,v,186);
    }
    put(world,part,x,y);
    lots.push({x,y,w:part.w,h:part.h,name:part.name});
    for(const v of [north,south])lane(0,W-1,v);
    for(const u of [west,east])avenue(u,north,south);
    const gate=x+part.ports[0][0];
    avenue(gate,south-1,H-1);
    avenue(gate,0,north);
    if(part.ports.some(p=>p[1]===0))add(gate,north+1,186);
    for(const [u,v] of part.ports)check({...world,exit:[x+u,y+v]});
    world.start=[gate,H-3];world.exit=[gate,2];
    // Plant paired streets in the margins left by the main compound.
    function garden(u,v){
        // A three-sided planting court. The open aisle faces the lane.
        for(let i=0;i<6;i++)add(u-2+i,v-7,i===0?77:i===5?78:45);
        for(let j=2;j<=6;j++){add(u-2,v-j,75);add(u+3,v-j,76);}
        stamp("Tree",u-1,v-6);
        for(let j=2;j<=6;j++)add(u+1,v-j,186);
        for(let j=2;j<=5;j++)add(u+2,v-j,j%2?192:199);
        add(u+1,v-1,186);
    }
    function house(u,v){
        const variant=(u+Math.floor(v/3))%5;
        if(variant===0)return garden(u,v);
        if(variant===1||variant===3){
            // Shorten the repeated bays of 9.1, rows 53–58. Keep
            // the two threshold stacks and their continuous apron.
            const facade=book.sources.find(s=>s.id===9&&s.section===1);
            for(let j=0;j<6;j++)for(let i=0;i<6;i++){
                const stack=facade.cells[(53+j)*12+5+(i===5?6:i)];
                cells[(v-6+j)*W+u-2+i]=stack.slice();
            }
            lots.push({x:u-2,y:v-6,w:6,h:6,name:"Paired cottages"});
            return;
        }
        stamp("Cottage",u,v-6);
        for(let i=0;i<4;i++){add(u+i,v-2,202);add(u+i,v-1,203);}
        stamp("Tree",u-2,v-(variant===2?6:4));
        for(let j=0;j<4;j++)add(u+j,v-7,45);
        add(u-1,v-2,192);add(u-1,v-1,199);
    }
    for(const v of [north,H-2]){
        if(v>south&&v-7<=south)continue;
        if(v!==north)lane(0,W-1,v);
        for(let u=4;u<=W-6;u+=9)if(gate<u-2||gate>u+3)house(u,v);
    }
    for(const [lo,hi] of [[0,west],[east+1,W]]){
        const u=lo+3;
        for(let v=north+9;v<=south;v+=10){
            if(v!==south)lane(lo?east:0,lo?W-1:west,v);
            for(let col=u;col+4<hi;col+=8)house(col,v);
        }
    }
    // Place small orchards only on unoccupied ground beyond the streets.
    for(const [top,bottom] of [[0,north-8],[south+2,H-10]]){
        for(let v=top+1;v+1<=bottom;v+=4)for(let u=1;u<W-2;u+=4){
            if(Math.abs(u-gate)<3||((u+v*3)%11)<2)continue;
            stamp("Tree",u,v);
            add(u+2,v+1,192);
        }
    }
    for(const [u,v] of [[west,south],[east,south],[east,north],[west,north]]){
        world.sites.push([u,v]);
        guards.push({kind:guards.length%2,route:[[u-2,v],[u+2,v]]});
    }
    for(const v of [north,south])for(const u of [gate-5,gate+5])
        guards.push({kind:1,route:[[u-1,v],[u+1,v]]});
    return check(world);
}
