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
export function neighborhood(book,part,seed=1,stage=3){
    let state=Math.imul(seed,2654435761)>>>0;
    function roll(n){
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        return Math.floor(state*n/4294967296);
    }
    if(part.w>34||part.h>31)throw Error("Choose a smaller parcel.");
    const cells=Array.from({length:W*H},(_,i)=>[ground(2,i%W,i/W|0)]);
    const lots=[],guards=[],world={name:"The Orchard",bank:1,seed,cells,lots,guards,
        start:[29,55],exit:[30,2],sites:[]};
    const x=Math.floor((W-part.w)/2)+roll(7)-3,y=Math.floor((H-part.h)/2)+roll(5)-2;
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
    add(gate,south-1,186);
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
    // Keep the full visible facades. Alternate two- and three-step
    // thresholds. A road may serve more than one front door.
    const houses=[
        ["Cottage",1,2,5,17,4,4,2],
        ["Long house",9,0,3,16,7,4,1],
        ["Paired cottages",9,1,5,53,7,4,2],
        ["Slate house",9,3,3,58,6,5,1]
    ];
    let last=-1;
    function frontage(lo,hi,v){
        let u=lo+roll(3),previous=null;
        while(hi-u>=4){
            const available=houses.filter((p,i)=>p[5]<=hi-u&&i!==last);
            if(!available.length)break;
            if(hi-u>=12&&roll(5)===0){
                garden(u+2,v);u+=7;previous=null;continue;
            }
            const p=available[roll(available.length)];
            last=houses.indexOf(p);
            const [name,id,j,sx,sy,width,depth,apron]=p;
            const source=book.sources.find(s=>s.id===id&&s.section===j);
            const top=v-apron-depth;
            for(let row=0;row<depth;row++)for(let col=0;col<width;col++)
                cells[(top+row)*W+u+col]=source.cells[(sy+row)*12+sx+col].slice();
            for(let col=0;col<width;col++){
                add(u+col,v-1,apron===1?195:203);
                if(apron===2)add(u+col,v-2,202);
            }
            lots.push({x:u,y:top,w:width,h:depth+apron,name,source:[id,j,sx,sy]});
            if(previous!==null&&u-previous===1){
                // Bridge the one-square gap at the front. A single
                // divider ends before the shared pedestrian surface.
                add(previous,v-1,203);
                for(let row=v-6;row<=v-3;row++)add(previous,row,76);
            }
            previous=u+width;
            const gap=1+roll(4);
            if(gap>=3&&previous+2<hi){
                stamp("Tree",previous+1,v-4);
                add(previous,v-1,192);
                add(previous,v-2,199);
            }
            u=previous+gap;
        }
    }
    // The wider side gets a long green bounded by footpaths (9.1:6).
    // First reserve the common and its approach. Subdivide only what remains.
    const left=west>=W-east-1;
    const edge=left?west:east,sign=left?-1:1;
    const breadth=Math.min(7,Math.max(4,(left?west:W-east-1)-7));
    const outer=edge+sign*(breadth+1);
    const lo=Math.min(edge,outer),hi=Math.max(edge,outer);
    const end=Math.min(south,north+24);
    avenue(outer,north,end);
    if(end!==south)lane(lo,hi,end);
    const green={name:"Village green",x:lo+1,y:north+1,w:breadth,h:end-north-1};
    lots.push(green);
    // Keep an open centre. Offset a few trees and plant the perimeter.
    for(let v=north+2;v<end-2;v+=5+roll(3)){
        const u=roll(2)?lo+1:hi-2;
        stamp("Tree",u,v);
        add(u===lo+1?hi-1:lo+1,v+1,192);
    }
    for(let u=lo+1;u<hi;u+=2)add(u,end-1,199);
    // Reciprocal links in 6.1 include offsets of four and five tiles.
    // Terminate at the cross street and resume on a different alignment.
    const offsets=part.offsets?.length?part.offsets:[{span:1},{span:4},{span:5}];
    // Keep offsets from a single observed component together. The
    // flanking junctions continue in their original north/south order.
    const networks=(part.networks||[]).filter(n=>offsets.some(o=>n.nodes.includes(o.source)));
    const network=networks[roll(networks.length)];
    const chain=network?offsets.filter(o=>network.nodes.includes(o.source))
        .sort((a,b)=>network.centers[network.nodes.indexOf(a.source)][1]-network.centers[network.nodes.indexOf(b.source)][1]):[];
    const approach=chain.at(-1)||offsets[roll(offsets.length)],departure=chain[0]||offsets[roll(offsets.length)];
    const entry=gate+sign*approach.span,exit=gate-sign*departure.span;
    avenue(entry,south,H-1);
    avenue(exit,0,north);
    world.start=[entry,H-3];world.exit=[exit,2];
    world.growth={network:network?.nodes,stage,entry,exit,approach,departure,green:[green.x,green.y,green.w,green.h]};
    // The first houses face the public path. Preserve the north outlet.
    if(left)frontage(Math.max(1,lo-5),Math.min(exit-1,hi+6),north);
    if(!left)frontage(Math.max(exit+2,lo-5),Math.min(W-1,hi+6),north);
    const sideLo=left?east+1:0,sideHi=left?W:west;
    const gaps=network?.centers.slice(1).map((p,i)=>Math.abs(p[1]-network.centers[i][1])).filter(d=>d>=8&&d<=12)||[];
    const pitch=()=>gaps.length?gaps[roll(gaps.length)]:9+roll(3);
    const first=north+Math.min(south-north,pitch());
    function branch(v){
        if(v!==south)lane(left?east:0,left?W-1:west,v);
        frontage(sideLo+1,sideHi-1,v);
    }
    branch(first);
    if(stage>=2){
        // Extend the market frontage on the opposite side of the outlet.
        if(left)frontage(exit+2,W-1,north);
        else frontage(1,exit-1,north);
        const outerLo=left?1:outer+1,outerHi=left?outer-1:W-1;
        for(let v=north+9;v<=end;v+=10){
            if(v!==south)lane(left?0:outer,left?outer:W-1,v);
            frontage(outerLo,outerHi,v);
        }
        for(let v=first+pitch();v<=south;v+=pitch())branch(v);
    }
    if(stage>=3){
        const lower=H-2-roll(3);
        if(lower-7>south){
            lane(0,W-1,lower);
            frontage(1,entry-1,lower);
            frontage(entry+2,W-1,lower);
        }
        for(const [top,bottom,axis] of [[0,north-8,exit],[south+2,lower-8,entry]]){
            for(let v=top+roll(2);v+1<=bottom;v+=3+roll(2)){
                const limit=W-2-roll(7);
                for(let u=1+roll(6);u<limit;u+=4){
                    if(Math.abs(u-axis)<3||roll(6)===0)continue;
                    stamp("Tree",u,v);
                    if(roll(2))add(u+2,v+1,192);
                }
            }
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
