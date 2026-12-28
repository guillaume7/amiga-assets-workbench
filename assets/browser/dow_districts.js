// Structural role and context are separate. A piece of fence may appear
// both in a cemetery and on a farm. Keep each occurrence in the index.
const roles={
    Transport:"Red car|Grey car|Green car|Brown car|Yellow car|Van|Vehicle|Bus",
    Circulation:"Road|Road marking|Crossing|Kerb|Pavement|Paving|Paved path|Trail|Trail edge|Railway|Tracks|Footbridge|Deck|Steps|Verge|Grass verge|Dust edge|Grass edge",
    Architecture:"Roof|Roof detail|Cottage|Tent|Building|Hut|Timber fort|Thatch|Storefront|Masonry",
    Boundary:"Gate|Wall|Garden wall|Hedge|Fence|Railing|Enclosure|Stone post|Palisade|Barricade|Sandbags|Barrier",
    Planting:"Tree|Tree canopy|Tree roots|Grove|Shrubs|Trunk|Palm canopy|Flowers|Flower box|Garden|Jungle|Foliage|Scrub|Roots|Stumps|Fallen trunk",
    Utilities:"Pipeline|Well|Manhole|Street furniture",
    Memorial:"Gravestone",
    Geology:"Stone|Rock edge|Rock face|Boulders",
    Detail:"Rubble|Bones and rocks|Beams|Timber|Logs|Street debris|Scatter"
};
const role=new Map(Object.entries(roles).flatMap(([k,v])=>v.split("|").map(n=>[n,k])));
const rules=[
    ["Burial ground",/Gravestone/,1],["Rail corridor",/Railway/,3],
    ["Oil works",/Pipeline/,3],["Bus terminal",/^Bus$/,6],
    ["Market street",/Storefront/,2],["Car park",/car$|Van|Vehicle/,8],
    ["Camp",/Tent|Timber fort|Hut/,6],["Village",/Cottage|Roof/,6],
    ["Town block",/Building/,6],["Road junction",/Crossing/,3],
    ["Enclosed garden",/Hedge|Garden wall|Enclosure/,6],
    ["Park",/Garden|Flowers|Shrubs|Tree canopy|Foliage/,7],
    ["Rock pass",/Rock face|Rock edge/,6],["Woodland",/Tree|Jungle|Grove|Palm/,5],
    ["Roadway",/Road|Kerb|Pavement/,6],["Fortification",/Wall|Palisade|Sandbags|Barricade/,6],
    ["Footpaths",/Trail|Paved path/,5]
];
export function classify(book,region,label){
    const {sources,objects,areas,candidates}=book;
    const index=new Map(),templates=new Map();
    const signature=o=>JSON.stringify([o.bank,o.w,o.cells]);
    for(const o of objects)templates.set(signature(o),o.name);
    for(const src of sources){
        const ids=src.cells.map(()=>[]);
        index.set(src.id*4+src.section,ids);
        src.groups=ids;
    }
    candidates.forEach((g,i)=>{
        const family=g.name,exact=templates.get(signature(g)),count=g.cells.filter(s=>s.length).length;
        const form=exact?"template":count===1?"detail":g.h===1?"horizontal run":g.w===1?"vertical run":
            count===g.w*g.h?"panel":count<g.w*g.h/2?"outline":"cluster";
        const category=role.get(family);
        if(!category)throw Error("Unclassified family "+family);
        Object.assign(g,{id:i+1,family,category,form,contexts:[],name:(exact||family)+" · "+form+" #"+(i+1)});
        for(const [id,j,x,y] of g.locations){
            const ids=index.get(id*4+j);
            g.cells.forEach((s,k)=>{if(s.length)ids[(y+(k/g.w|0))*12+x+k%g.w].push(g.id);});
        }
    });
    // Reassemble adjacent pieces with compatible uses, e.g. roof, walls
    // and storefront. Separate vehicles by colour and keep roads out.
    const compounds=new Map();
    for(const src of sources){
        const layers=new Map();
        src.groups.forEach((ids,k)=>ids.forEach(id=>{
            const g=candidates[id-1];
            const key=g.category==="Transport"?g.family:
                g.category==="Architecture"?"Building":
                /Tree|Trunk|Palm|Roots|Grove/.test(g.family)?"Tree":
                ["Pipeline","Gravestone","Hedge","Garden wall","Railway","Barricade"].includes(g.family)?g.family:null;
            if(!key)return;
            if(!layers.has(key))layers.set(key,new Map());
            const cells=layers.get(key);
            if(!cells.has(k))cells.set(k,[]);
            cells.get(k).push(id);
        }));
        for(const [type,layer] of layers){
            const left=new Set(layer.keys());
            while(left.size){
                const queue=[left.values().next().value];left.delete(queue[0]);
                for(const k of queue)for(const n of [k-1,k+1,k-12,k+12])
                    if(Math.abs(k%12-n%12)<=1&&left.delete(n))queue.push(n);
                if(queue.length<2)continue;
                const xs=queue.map(k=>k%12),ys=queue.map(k=>k/12|0);
                const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x+1,h=Math.max(...ys)-y+1;
                if(w>12||h>16)continue;
                const obj=region(src,x,y,w,h,true);
                obj.cells=obj.cells.map((stack,i)=>{
                    const ids=layer.get((y+(i/w|0))*12+x+i%w);
                    return ids&&queue.includes((y+(i/w|0))*12+x+i%w)?
                        stack.filter(t=>ids.some(id=>candidates[id-1].family===label(src.bank,t))):[];
                });
                const sig=signature(obj);
                if(templates.has(sig))continue;
                if(!compounds.has(sig))compounds.set(sig,{...obj,name:type+" · "+w+"×"+h+" #"+(compounds.size+1),
                    inferred:true,locations:[],members:[...new Set(queue.flatMap(k=>layer.get(k)))]});
                compounds.get(sig).locations.push(obj.ref);
            }
        }
    }
    objects.push(...compounds.values());
    for(const area of areas)for(const o of compounds.values()){
        const [id,j,x,y]=area.ref;
        for(const [m,s,u,v] of o.locations)if(id===m&&s===j&&u>=x&&v>=y&&u+o.w<=x+area.w&&v+o.h<=y+area.h)
            area.contains.push({name:o.name,x:u-x,y:v-y});
    }
    function annotate(a){
        const [id,j,x,y]=a.ref,ids=index.get(id*4+j);
        const members=new Set();
        a.cells.forEach((_,k)=>ids[(y+(k/a.w|0))*12+x+k%a.w].forEach(i=>members.add(i)));
        a.members=[...members];
        const stats={};
        for(const stack of a.cells)for(const t of stack.slice(1)){
            const f=label(a.bank,t);stats[f]=(stats[f]||0)+1;
        }
        a.features=stats;
        a.zone=rules.find(([,re,n])=>Object.entries(stats).reduce((s,[f,v])=>s+(re.test(f)?v:0),0)>=n)?.[0]
            ||label(a.bank,a.cells[0][0]);
        if(a.bank===2&&a.zone==="Village")a.zone="Town block";
        if(!a.inferred&&a.name)a.zone=a.name;
        for(const i of members){
            const c=candidates[i-1].contexts;
            if(!c.includes(a.zone))c.push(a.zone);
        }
    }
    areas.forEach(annotate);
    // Exhaustive coverage, including otherwise unlabelled open terrain.
    for(const src of sources){
        // Minimise cross-boundary components over the entire strip.
        // Prefer cuts through bare ground to slicing a roof or a vehicle.
        const cost=Array(73).fill(Infinity),next=[];
        cost[72]=0;
        for(let y=71;y>=0;y--)for(let h=9;h<=16&&y+h<=72;h++){
            const end=y+h;
            let loss=cost[end]+(12-h)**2;
            if(end<72)for(let x=0;x<12;x++){
                const k=end*12+x;
                for(const id of src.groups[k])if(src.groups[k-12].includes(id)){
                    const kind=candidates[id-1].category;
                    loss+=["Transport","Architecture","Memorial"].includes(kind)?100:kind==="Circulation"?1:6;
                }
            }
            if(loss<cost[y]){cost[y]=loss;next[y]=end;}
        }
        for(let y=0;y<72;y=next[y]){
            const a=region(src,0,y,12,next[y]-y);
            annotate(a);
            a.name=a.zone+" · "+src.id+"."+(src.section+1)+"."+y;
            a.inferred=true;
            a.contains=objects.flatMap(o=>o.locations.filter(([m,j,x,v])=>m===src.id&&j===src.section&&v>=y&&v+o.h<=y+12)
                .map(([, ,x,v])=>({name:o.name,x,y:v-y})));
            areas.push(a);
        }
        delete src.groups;
    }
}
