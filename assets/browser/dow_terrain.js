import {classify} from "./dow_districts.js";
import {surface,planar} from "./planar.js";
const root="/library/dogs-of-war/";
export async function binary(name){
    const r=await fetch(root+name);
    if(!r.ok)throw Error(name);
    return new Uint8Array(await r.arrayBuffer());
}
export async function source(){
    const {missions,groups}=await (await fetch(root+"visual.json")).json();
    const banks=await Promise.all([1,2,3].map(async id=>{
        const file="graphics-"+id+".bin",data=await binary(file);
        const palette=missions.find(m=>m.background===file&&m.sections.length).palette;
        const sheets=Array.from({length:6},(_,i)=>planar(data,{width:64,height:32,offset:28},i,palette));
        const tiles=Array.from({length:210},(_,i)=>planar(data,{width:16,height:16,offset:6172},i,palette,true));
        for(const sheet of sheets)for(let y=0;y<2;y++)for(let x=0;x<4;x++){
            const t=surface(16,16);t.getContext("2d").drawImage(sheet,-16*x,-16*y);tiles.push(t);
        }
        return {tiles,palette,file};
    }));
    return {banks,missions,groups};
}
export function unpack(section){
    const cells=[];
    section.forEach((block,i)=>{
        const x=i%3*4,y=70-2*Math.floor(i/3);
        for(let j=0;j<8;j++)cells[(y+(j>>2))*12+x+j%4]=[210+block.tile*8+j];
        for(const o of block.overlays)cells[(y+o.y/16)*12+x+o.x/16].push(o.tile);
    });
    return cells;
}
export function paint(ctx,tiles,stack,x,y){
    for(const n of stack)ctx.drawImage(tiles[n],x,y);
}

export const names=["Desert · DESBACS","Country · CUNTBACS","Town · TOWN.DAT"];
const grounds=[["Sunlit sand","Dunes","Sand","Dust","Ochre earth","Oasis grass"],
 ["Cobblestones","Meadow","Grass","Lawn","Undergrowth","Timber"],
 ["Masonry","Paving","Park grass","Asphalt","Scalloped paving","Plaza"]];
const families=[
 "9 Grove|10 Well|24 Rock face|27 Boulders|29 Sandbags|33 Stumps|43 Pipeline|48 Barricade|57 Palm canopy|82 Thatch|88 Palisade|98 Tent|109 Hut|114 Jungle|124 Timber fort|128 Rock edge|129 Stone|134 Dust edge|146 Grass edge|152 Trail|165 Bones and rocks|171 Roots|174 Beams|180 Scrub|184 Jungle|188 Railway|189 Scrub|196 Paving|197 Timber|205 Tracks|209 Scatter",
 "20 Masonry|23 Gate|39 Wall|43 Fallen trunk|44 Tree|45 Fence|47 Stone post|61 Cottage|73 Tree canopy|74 Trunk|81 Enclosure|92 Foliage|95 Logs|97 Stone|107 Tree roots|112 Stumps|114 Garden|115 Fence|117 Gravestone|125 Roof|129 Wall|137 Kerb|146 Road|166 Trail edge|171 Grass verge|184 Garden|190 Paved path|193 Flowers|196 Fence|198 Railway|201 Shrubs|203 Footbridge|207 Foliage|209 Deck",
 "5 Red car|11 Grey car|17 Yellow car|30 Bus|35 Green car|38 Van|44 Brown car|49 Wall|51 Roof|52 Tree|77 Building|83 Palisade|87 Fence|91 Garden wall|94 Vehicle|95 Railing|102 Tree|105 Roof detail|109 Hedge|113 Street furniture|120 Wall|126 Kerb|136 Road marking|141 Verge|147 Wall|150 Barrier|153 Flower box|167 Rubble|169 Storefront|173 Paving|174 Manhole|177 Steps|178 Crossing|186 Pavement|193 Garden|198 Street debris|204 Grass verge|209 Paving"
].map(s=>s.split("|").map(p=>[parseInt(p),p.slice(p.indexOf(" ")+1)]));
export function label(b,t){
    if(t>=210)return grounds[b][(t-210)>>3];
    return t?families[b].find(([end])=>t<=end)[1]:"Empty overlay";
}
// Explicit source rectangles from the decoded strips. Coordinates use
// top-down display order rather than the bottom-up scroll stream.
const key=[
 ["Reed hut",5,0,2,20,4,5],["Tent",7,2,4,17,3,3],["Palm",5,0,8,45,2,2],["Sandbag barrier",7,0,6,56,4,1],["Timber wall",5,0,0,41,7,1],["Pipeline bend",5,1,2,65,2,2],["Fire pit",5,1,4,29,1,2],
 ["Pipe junction",5,1,0,63,7,3],["Rail track",5,2,0,18,6,2],
 ["Headstone",9,0,2,49,1,2],["Cottage",1,2,5,17,4,4],["Tree",1,0,2,40,2,2],
 ["Enclosure corner",0,0,9,34,3,5],["Rail line",1,1,0,16,6,2],["Village wall",0,0,0,16,5,2],["Fence",1,0,0,39,4,1],["Stone path",9,0,0,51,6,1],["Paved road",0,0,4,34,5,6],
 ["Red car",2,3,1,13,2,3],["Grey car",2,0,7,53,2,3],["Yellow car",2,3,4,12,2,3],
 ["Green car",2,3,9,15,2,2],["Bus",2,0,7,38,3,11],["Shops",2,1,0,18,9,5],
 ["Brown car",2,1,6,60,2,3],["Hedge",4,0,0,17,4,1],["Brick storefront",2,2,5,44,5,2],["Manhole",2,0,6,42,1,1],["STOP",3,1,5,17,2,1],["SLOW",2,0,2,33,2,1],["Zebra crossing",3,1,4,26,4,3]
];
const districts=[
 ["Hut compound",5,0,17,12],["Pumping station",5,1,60,12],["Jungle fringe",5,3,0,14],
 ["Desert encampment",7,2,14,16],["Sandstone pass",7,1,14,18],["Rail crossing",7,2,40,8],
 ["Cemetery",9,0,48,13],["Walled garden",0,3,22,12],["Farmhouse",1,2,15,10],
 ["Village square",9,1,31,14],["Country crossroads",0,0,15,18],["Forest camp",1,3,10,12],
 ["Parking court",2,3,10,14],["Bus depot",4,3,7,14],["High street",2,1,16,14],
 ["Pedestrian crossing",3,1,16,16],["Town garden",4,1,18,16],["Motorway",2,0,32,18],
 ["Station approach",11,1,4,16],["Memorial rows",9,0,61,11],["Churchyard",9,2,24,12],["Garden cottages",9,1,46,14],["Canal bend",6,1,16,14],["Fruit garden",6,3,44,14],["Bus stands",4,3,4,12],["Shopping arcade",3,2,54,14],["Tree court",3,3,16,14],["Parking bays",11,1,42,14],["Tent village",7,2,51,14],["Jungle gateway",5,3,8,14],["Pipeline works",5,1,56,16]
];
export function region(src,x,y,w,h,object=false){
    const cells=[];
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const stack=src.cells[(y+j)*src.w+x+i];
        cells.push(stack.slice(object?1:0));
    }
    return {w,h,cells,bank:src.bank,ref:[src.id,src.section,x,y]};
}
export function catalog(missions){
    const sources=[],objects=[],areas=[],usage=names.map(()=>Array(258).fill(0));
    missions.forEach((m,id)=>m.sections.forEach((s,section)=>{
        const bank=+m.background[9]-1,cells=unpack(s);
        cells.forEach(stack=>stack.forEach(t=>usage[bank][t]++));
        sources.push({id,section,bank,cells,w:12,h:72,specials:s.flatMap((c,i)=>c.specials.map(code=>({i,code})))});
    }));
    const find=(id,j)=>sources.find(s=>s.id===id&&s.section===j);
    key.forEach(([name,id,j,...box])=>objects.push({name,...region(find(id,j),...box,true)}));
    districts.forEach(([name,id,j,y,h])=>areas.push({name,...region(find(id,j),0,y,12,h)}));
    // Resolve every matching source occurrence, independent of the ground
    // beneath the object. Preserve extras like shadows or flowers.
    for(const obj of objects){
        obj.locations=[];
        for(const strip of sources.filter(s=>s.bank===obj.bank)){
            for(let y=0;y<=72-obj.h;y++)for(let x=0;x<=12-obj.w;x++){
                const match=obj.cells.every((stack,i)=>{
                    const actual=strip.cells[(y+(i/obj.w|0))*12+x+i%obj.w];
                    return stack.every(t=>actual.includes(t));
                });
                if(match)obj.locations.push([strip.id,strip.section,x,y]);
            }
        }
    }
    for(const area of areas){
        const [id,j,x,y]=area.ref;
        area.contains=objects.flatMap(obj=>obj.locations.filter(([a,b,u,v])=>
            id===a&&j===b&&u>=x&&v>=y&&u+obj.w<=x+area.w&&v+obj.h<=y+area.h
        ).map(([, ,u,v])=>({name:obj.name,x:u-x,y:v-y})));
    }
    const groups=new Map();
    for(const src of sources){
        const {cells,bank}=src;
        // Flood-fill each overlay family separately, preserving stacked
        // details and transparent holes. Keep every observed location.
        const byFamily=new Map();
        cells.forEach((stack,i)=>stack.slice(1).forEach(t=>{
            const name=label(bank,t);
            if(!byFamily.has(name))byFamily.set(name,new Set());
            byFamily.get(name).add(i);
        }));
        for(const [name,set] of byFamily)while(set.size){
            const q=[set.values().next().value];set.delete(q[0]);
            for(const i of q)for(const n of [i-12,i+12,i-1,i+1])
                if(Math.abs(n%12-i%12)<=1&&set.delete(n))q.push(n);
            const xs=q.map(i=>i%12),ys=q.map(i=>i/12|0),x=Math.min(...xs),y=Math.min(...ys);
            const w=Math.max(...xs)-x+1,h=Math.max(...ys)-y+1;
            const part=Array.from({length:w*h},()=>[]);
            for(const i of q)part[((i/12|0)-y)*w+i%12-x]=cells[i].slice(1).filter(t=>label(bank,t)===name);
            const hash=JSON.stringify([bank,w,part]);
            if(!groups.has(hash))groups.set(hash,{name,w,h,bank,cells:part,locations:[]});
            groups.get(hash).locations.push([src.id,src.section,x,y]);
        }
    }
    const candidates=[...groups.values()].sort((a,b)=>b.locations.length-a.locations.length);
    const book={sources,objects,areas,candidates,usage};
    classify(book,region,label);
    return book;
}
export function atlas(book,worlds){
    return {
        version:1,names,
        format:"16 px. Row-major cells. Each array starts with ground 210–257, followed by ordered overlays 0–209. Object stamps exclude ground. Source coordinates are zero-based [mission slot, strip, x, y].",
        labels:names.map((_,b)=>Array.from({length:258},(_,i)=>label(b,i))),
        ...book,
        worlds:worlds.map(({name,bank,seed,lots})=>({name,bank,seed,lots}))
    };
}
