
export const W=60,H=58;
export function solid(stack){return stack.some(t=>t>0&&t<=125);}
export const themes=[
    {name:"Dust Line",ground:0,road:4,trim:134,scatter:[154,155,156,158,168,173,174,175,179]},
    {name:"The Orchard",ground:2,road:0,trim:185,scatter:[148,150,151,154,180,181,183,192,193]},
    {name:"Last Tram",ground:2,road:3,trim:179,scatter:[139,140,188,189,190,192,193,194,201]}
];
export function ground(n,x,y){return 210+n*8+4*(y%2)+x%4;}
export function put(world,stamp,x,y){
    if(x<0||y<0||x+stamp.w>W||y+stamp.h>H||world.bank!==stamp.bank)return false;
    stamp.cells.forEach((s,i)=>{
        if(!s.length)return;
        const k=(y+(i/stamp.w|0))*W+x+i%stamp.w;
        if(s[0]>=210)world.cells[k]=s.slice();
        else world.cells[k]=[world.cells[k][0],...s];
    });
    return true;
}
export function generate(book,bank,seed=1){
    const t=themes[bank],cells=[],sites=[],guards=[],lots=[],world={name:t.name,bank,seed,cells,sites,guards,lots};
    let state=(seed+bank*3167)>>>0;
    function roll(n){state=(Math.imul(state,1664525)+1013904223)>>>0;return Math.floor(state*n/4294967296);}
    // Share junctions between routes. Move the village centre and river-like
    // bends independently, so changing the seed changes actual street geometry.
    const flip=roll(100000)%2,city=bank===2;
    const node=(x,y,j=2)=>[flip?59-x:x,y].map(v=>v+roll(j*2+1)-j);
    const start=[19,54],end=[40,3],a=node(21,43),b=node(34,31),c=node(25,16),
        d=node(9,24),f=node(49,17),h=node(48,43),k=node(11,7),m=node(31,49);
    const roads=world.roads=[];
    function street(width,...points){
        const path=[points[0]];
        for(let i=1;i<points.length;i++){
            const [x,y]=points[i-1],[u,v]=points[i];
            if(city&&Math.abs(u-x)>4&&Math.abs(y-v)>4){
                const bend=Math.min(Math.abs(u-x),Math.abs(y-v),5);
                if(Math.abs(u-x)>Math.abs(y-v))path.push([u-Math.sign(u-x)*bend,y],[u,y+Math.sign(v-y)*bend]);
                else path.push([x,v-Math.sign(v-y)*bend],[x+Math.sign(u-x)*bend,v]);
            }
            path.push(points[i]);
        }
        roads.push({width,path});
    }
    street(city?5:3,[19,59],start,a,b,c,end,[40,-2]);
    street(city?4:2,a,node(10,38),d,k,c);
    street(city?4:2,c,f,node(52,30),h,m,a);
    street(city?3:1.6,b,roll(2)?h:f);
    street(city?3:1.6,d,roll(2)?b:c);
    street(2,k,[k[0]<30?-2:61,6]);
    street(2,h,[h[0]<30?-2:61,49]);
    world.start=start;world.exit=end;
    sites.push(d,h,f,k);
    const dist=[],busy=new Set();
    // Subdivide rural legs with a shallow lateral bow. Preserve junctions
    // and use the exact same sampled centreline for routing and rendering.
    function bow([x,y],[u,v]){
        const amplitude=(roll(2)?1:-1)*Math.min(.11,2/Math.hypot(u-x,v-y));
        return Array.from({length:6},(_,i)=>{
            const q=(i+1)/6,t=4*q*(1-q)*amplitude;
            return [x+q*(u-x)-t*(v-y),y+q*(v-y)+t*(u-x)];
        });
    }
    function reserve(x,y,r){
        for(let j=y-r;j<=y+r;j++)for(let i=x-r;i<=x+r;i++)busy.add(j*W+i);
    }
    for(const p of [start,end,...sites])reserve(...p,2);
    // Keep lanes open for patrols even at narrow points in a bend.
    const posts=[a,b,c,d,f,h,k,m];
    for(const {path} of roads.slice(0,3))for(let i=1;i<path.length;i++){
        const [x,y]=path[i-1],[u,v]=path[i];
        if(Math.hypot(u-x,v-y)>10&&posts.length<16)posts.push([Math.round((x+u)/2),Math.round((y+v)/2)]);
    }
    for(const [x,y] of posts)reserve(x,y,2);
    if(!city)for(const r of roads){
        const p=r.path;
        r.path=[p[0],...p.slice(1).flatMap((point,i)=>bow(p[i],point))];
    }
    const segments=roads.flatMap(({path,width})=>path.slice(1).map(([u,v],i)=>{
        const [x,y]=path[i];return {x,y,dx:u-x,dy:v-y,r:width/2};
    }));
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        let edge=Infinity;
        for(const {x:u,y:v,dx,dy,r} of segments){
            const s=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)));
            edge=Math.min(edge,Math.hypot(x-u-s*dx,y-v-s*dy)-r);
        }
        dist.push(edge);
        const base=city?1:t.ground;
        cells.push([ground(edge<=0?t.road:base,x,y)]);
        if(edge<.85)busy.add(y*W+x);
    }
    const source=[...book.objects,...book.areas].filter(o=>o.bank===bank);
    // Smaller enclosed plots for narrow blocks. Use whole gravestones
    // and hedges, leaving the central aisle and both gates open.
    function courtyard(name,w,h){
        const plot={name,w,h,bank,cells:Array.from({length:w*h},(_,i)=>
            [ground(2,i%w,i/w|0)])};
        const insert=(kind,x,y)=>{
            const o=source.find(s=>s.name===kind);
            o.cells.forEach((s,i)=>plot.cells[(y+(i/o.w|0))*w+x+i%o.w].push(...s));
        };
        for(let y=0;y<h;y++)plot.cells[y*w+(w>>1)]=bank===1?[ground(2,w>>1,y),185]:[ground(4,w>>1,y)];
        if(bank===1){
            for(let y=1;y<h-1;y+=3)for(const x of [1,3,5,7])insert("Headstone",x,y);
        }else{
            for(const y of [0,h-1])for(const x of [0,5])insert("Hedge",x,y);
            for(const x of [1,2,6,7])for(const y of [1,h-2])plot.cells[y*w+x].push(190);
        }
        source.push(plot);
    }
    // Fit each frontage into the nearest free parcel in its neighbourhood.
    // Prefer long strips of facing buildings to isolated square lots.
    function parcel(name,anchor,reach,front=false,pad=0){
        const part=source.find(o=>o.name===name),{w,h}=part;
        let best=Infinity,at;
        for(let y=1;y<=H-h-1;y++)for(let x=1;x<=W-w-1;x++){
            const d=Math.hypot(x+w/2-anchor[0],y+h/2-anchor[1]);
            if(d>reach)continue;
            const score=d+(front?Math.abs(dist[(y+h)*W+x+(w>>1)]-1)*3:0);
            if(score>=best)continue;
            let ok=true;
            for(let j=y-pad;j<y+h+pad&&ok;j++)for(let i=x-pad;i<x+w+pad;i++)
                if(busy.has(j*W+i)){ok=false;break;}
            if(ok){best=score;at=[x,y];}
        }
        if(!at)return;
        const [x,y]=at;
        put(world,part,x,y);
        for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)busy.add(j*W+i);
        lots.push({name,x,y,w,h,source:part.ref});
        return at;
    }
    const west=flip?53:6;
    if(bank===1){
        courtyard("Memorial garden",9,7);
        parcel("Cemetery",[west,47],80)||parcel("Memorial garden",[west,47],80);
        parcel("Garden cottages",c,26);
        parcel("Walled garden",f,24);
        for(const p of [c,b,b,a,d,c,f,b,k,h,a,m])parcel("Cottage",p,12,true,1);
        for(const p of [d,d,k,a,m,h,f,b,c])parcel("Fence",p,10);
        // Orchard rows with an open aisle between each pair.
        for(let y=2;y<57;y+=4)for(let x=2;x<58;x+=4)
            if(Math.hypot(x-f[0],y-f[1])<17)parcel("Tree",[x,y],1);
        for(let i=0;i<42;i++)parcel("Tree",[roll(W),roll(H)],4);
    }else if(city){
        courtyard("Pocket park",9,6);
        parcel("Town garden",f,50)||parcel("Pocket park",f,80);
        parcel("Parking court",h,50);
        parcel("Bus",a,20);
        for(const p of [b,c,c,d,a,b,m,k,f,h,d,m])parcel("Shops",p,15,true);
        for(const p of [...posts,...posts])parcel("Brick storefront",p,10,true);
        for(const p of posts)parcel(["Red car","Grey car","Yellow car","Green car","Brown car"][roll(5)],p,9,true,1);
        for(let i=0;i<14;i++)parcel("Hedge",[roll(W),roll(H)],5);
    }else{
        parcel("Hut compound",d,40);
        parcel("Pumping station",f,50);
        for(const p of [f,h,b])parcel("Pipe junction",p,10);
        for(const p of [a,m,d,k,b,c])parcel("Reed hut",p,12,true,1);
        for(const p of [h,h,h,k,k,k,a,a,b])parcel("Tent",p,10,true,1);
        for(const p of posts)parcel("Sandbag barrier",p,8);
        for(let i=0;i<48;i++)parcel("Palm",[roll(W),roll(H)],4);
    }
    if(bank===1){
        // Front walks join the nearest existing path without passing
        // through a building, tree or grave. Neighbours can share a walk.
        const walks=new Set();
        for(const lot of lots.filter(l=>l.name==="Cottage")){
            const door=(lot.y+lot.h)*W+lot.x+1;
            if(solid(cells[door]))continue;
            const prev=new Map([[door,-1]]),queue=[door];
            for(const i of queue){
                if(dist[i]<=0||walks.has(i)){
                    const path=[];
                    for(let n=i;n>=0;n=prev.get(n)){path.push([n%W,n/W|0]);walks.add(n);busy.add(n);}
                    if(path.length>1)roads.push({width:.75,path});
                    break;
                }
                for(const n of [i+W,i-1,i+1,i-W])if(n>=0&&n<W*H&&Math.abs(n%W-i%W)<=1&&!prev.has(n)&&!solid(cells[n])){
                    prev.set(n,i);queue.push(n);
                }
            }
        }
    }
    for(let i=0;i<cells.length;i++)if(!busy.has(i)&&dist[i]>1&&roll(20)===0)
        cells[i].push(t.scatter[roll(t.scatter.length)]);
    for(const [x,y] of posts){
        const shape=guards.length%4;
        const route=shape===0?[[x-2,y-2],[x+2,y+2]]:
            shape===1?[[x-2,y-1],[x+1,y-1],[x+2,y],[x+1,y+1],[x-2,y+1]]:
            shape===2?[[x-2,y-2],[x+2,y-2],[x-2,y+2],[x+2,y+2]]:
            [[x-2,y],[x,y-2],[x+2,y],[x,y+2]];
        if(roll(2))route.reverse();
        guards.push({kind:roll(2),route});
    }
    return world;
}
export function check(w){
    if(!w||!Number.isInteger(w.bank)||!themes[w.bank]||typeof w.name!=="string"||
        !Array.isArray(w.cells)||w.cells.length!==W*H||w.cells.some(s=>!Array.isArray(s)||!s.length||s.length>64||s[0]<210||s.some((t,i)=>!Number.isInteger(t)||t<0||t>=(i?210:258))))throw Error("Invalid terrain");
    const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&p[0]>=0&&p[0]<W&&p[1]>=0&&p[1]<H&&!solid(w.cells[p[1]*W+p[0]]);
    if(w.roads!==undefined&&(!Array.isArray(w.roads)||w.roads.length>64||w.roads.some(r=>
        !Number.isFinite(r.width)||r.width<=0||r.width>12||!Array.isArray(r.path)||r.path.length>128||
        r.path.some(p=>!Array.isArray(p)||p.length!==2||!p.every(v=>Number.isFinite(v)&&Math.abs(v)<128)))))
        throw Error("Invalid road network");
    if(w.edits!==undefined&&(!Array.isArray(w.edits)||w.edits.some(i=>!Number.isInteger(i)||i<0||i>=W*H)))throw Error("Invalid terrain edits");
    if(!Array.isArray(w.sites)||w.sites.length>12||![w.start,w.exit,...w.sites].every(point))throw Error("Move start, exit and beacons onto clear ground");
    if(!Array.isArray(w.guards)||w.guards.length>24||w.guards.some(g=>![0,1].includes(g.kind)||!Array.isArray(g.route)||!g.route.length||g.route.length>12||!g.route.every(point)))throw Error("A patrol point is blocked or invalid");
    const q=[w.start[1]*W+w.start[0]],seen=new Set(q);
    for(const i of q)for(const j of [i-W,i+W,i+1,i-1])if(j>=0&&j<W*H&&Math.abs(i%W-j%W)<=1&&!seen.has(j)&&!solid(w.cells[j])){q.push(j);seen.add(j);}
    for(const [x,y] of [...w.sites,w.exit])if(!seen.has(y*W+x))throw Error("Unreachable objective at "+x+", "+y);
    return w;
}
export function deploy(e,world,carry=false){
    check(world);
    const n=W*H,a=new Uint8Array(e.memory.buffer,e.layout(),n+32+26*24);
    a.fill(0);a.set(world.cells.map(s=>solid(s)?1:world.roads&&((s[0]-210)>>3)===themes[world.bank].road?2:0));
    a.set([...world.start,world.sites.length,world.guards.length,...world.sites.flat(),...world.exit],n);
    world.guards.forEach(({kind,route},i)=>a.set([kind,route.length,...route.flat()],n+32+i*26));
    e.free_start(+carry);
}

// Draw a continuous surface from the same ground sheets as the tile map.
// Old saves have only tile layers. Edited cells override the road mask.
export function paintWorld(g,tiles,w){
    const t=themes[w.bank],base=w.bank===2?1:t.ground;
    const pattern=n=>{
        const c=document.createElement("canvas");c.width=64;c.height=32;
        for(let i=0;i<8;i++)c.getContext("2d").drawImage(tiles[210+n*8+i],16*(i%4),16*(i>>2));
        return g.createPattern(c,"repeat");
    };
    g.save();
    if(w.roads){
        g.fillStyle=pattern(base);g.fillRect(0,0,W*16,H*16);
        g.lineJoin=g.lineCap="round";
        const paths=w.roads.map(({path,width})=>{
            const p=new Path2D();
            path.forEach(([x,y],i)=>p[i?"lineTo":"moveTo"](x*16+8,y*16+8));
            return {p,width};
        });
        function stroke(extra,color){
            g.strokeStyle=color;
            for(const {p,width} of paths){g.lineWidth=width*16+extra;g.stroke(p);}
        }
        stroke(w.bank===2?9:5,["#bd894c","#51602c","#cec5a1"][w.bank]);
        stroke(2,["#f2c877","#b3a97b","#525959"][w.bank]);
        stroke(0,pattern(t.road));
        if(w.bank===2){
            g.setLineDash([10,14]);g.lineCap="butt";g.lineWidth=2;g.strokeStyle="#ddd8bd";
            for(const {p,width} of paths)if(width>=4)g.stroke(p);
        }
    }
    const edits=new Set(w.edits);
    w.cells.forEach((s,i)=>{
        const x=i%W*16,y=(i/W|0)*16,n=(s[0]-210)>>3;
        for(let j=w.roads&&!edits.has(i)&&(n===base||n===t.road)?1:0;j<s.length;j++)g.drawImage(tiles[s[j]],x,y);
    });
    g.restore();
}
