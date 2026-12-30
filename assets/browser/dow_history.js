import {W,H,ground,put,check} from "./dow_worlds.js";

const N=W*H, pos=(x,y)=>y*W+x, xy=i=>[i%W,i/W|0];
const around=Array.from({length:N},(_,i)=>[i-1,i+1,i-W,i+W].filter(j=>
    j>=0&&j<N&&Math.abs(i%W-j%W)<=1));

// Integer-cost shortest paths. Buckets avoid a dependency on a graph library.
function field(start,cost,end=-1){
    const d=new Int32Array(N).fill(1e8),parent=new Int32Array(N).fill(-1),q=[[start]];
    d[start]=0;
    for(let k=0;k<q.length;k++)for(const u of q[k]||[]){
        if(k!==d[u])continue;
        if(u===end)return {d,parent};
        for(const v of around[u]){
            const price=cost(u,v,parent[u]);
            if(price===Infinity||k+price>=d[v])continue;
            parent[v]=u;d[v]=k+price;(q[d[v]]??=[]).push(v);
        }
    }
    return {d,parent};
}

export function historical(book,bank,seed=7,stage=3){
    if(![1,2].includes(bank)||![1,2,3].includes(stage))throw Error("Choose a country or town history");
    const town=bank===2;
    let state=Math.imul(seed+bank*379,2654435761)>>>0;
    const roll=n=>Math.floor((state=(Math.imul(state,1664525)+1013904223)>>>0)*n/4294967296);
    const centers=[
        {name:town?"Old market":"Village green",x:12+roll(7),y:15+roll(6),pull:10},
        {name:town?"Exchange":"Farm court",x:41+roll(7),y:32+roll(6),pull:8},
        {name:town?"Depot":"Mill yard",x:12+roll(9),y:41+roll(5),pull:6},
        {name:town?"East square":"Orchard",x:40+roll(9),y:10+roll(5),pull:5}
    ];
    const start=[26+roll(8),H-3],exit=[25+roll(10),2];
    const anchors=[...centers.map(c=>pos(c.x,c.y)),pos(...start),pos(...exit)];
    const flow=new Int32Array(N),terrain=new Int32Array(N),busy=new Set(),routes=[],events=[],lots=[];
    const cells=Array.from({length:N},(_,i)=>[ground(2,...xy(i))]);
    const world={name:town?"Last Tram":"The Orchard",bank,seed,cells,lots,start,exit,guards:[],
        sites:[2,1,3,0].map(i=>xy(anchors[i])),growth:{stage,centers,routes,events}};
    const ridges=Array.from({length:6},()=>[8+roll(44),7+roll(44),4+roll(5)]);
    for(let i=0;i<N;i++){
        const [x,y]=xy(i);
        terrain[i]=ridges.reduce((v,[u,w,r])=>v+Math.max(0,r-Math.abs(x-u)-Math.abs(y-w))*5,0);
    }
    function journey(a,b,trips,era,src=anchors[a],dest=anchors[b]){
        // Direction changes are a local tie-break preference, not a proof
        // of a globally minimum-turn route.
        const {parent}=field(src,(u,v,p)=>privateLand.has(v)?Infinity:(flow[v]?(era===1?4:8):9+terrain[v])+(p>=0&&v-u!==u-p?8:0),dest);
        if(parent[dest]<0)return;
        const path=[];
        for(let i=dest;i!==-1;i=parent[i]){path.push(i);flow[i]+=trips;}
        routes.push({era,local:src!==anchors[a],from:a,to:b,trips,path:path.reverse()});
    }
    const privateLand=new Set();
    let distance,traffic,verge,reached;
    const kerbs=new Set();
    const active=new Set(),road=new Set(),walk=new Set(),square=new Set();
    function paint(i,n,...tiles){cells[i]=[ground(n,...xy(i)),...tiles];}
    function growNetwork(era){
        // Begin with a connected spine. Later trips follow demand created by occupied lots.
        if(era===1){
            for(const [a,b] of [[4,2],[5,0],[0,1],[1,2],[0,3]])journey(a,b,5,era);
        }else{
            const load=centers.map((c,k)=>c.pull+lots.filter(l=>l.center===k).length*3);
            const pairs=[];
            for(let a=0;a<4;a++)for(let b=a+1;b<6;b++){
                if(routes.some(r=>!r.local&&((r.from===a&&r.to===b)||(r.from===b&&r.to===a))))continue;
                const span=Math.abs(anchors[a]%W-anchors[b]%W)+Math.abs((anchors[a]/W|0)-(anchors[b]/W|0));
                pairs.push({a,b,value:load[a]*(load[b]||9)/span});
            }
            for(const {a,b,value} of pairs.sort((a,b)=>b.value-a.value).slice(0,2))
                journey(a,b,Math.max(4,Math.round(value)),era);
            // Choose a shortcut between actual frontages on different estates.
            // Reward short overland distances with long existing network detours.
            let best=null;
            for(const a of lots)for(const b of lots){
                if(a.center===b.center||privateLand.has(a.step)||privateLand.has(b.step))continue;
                const span=Math.abs(a.step%W-b.step%W)+Math.abs((a.step/W|0)-(b.step/W|0));
                if(span<6||span>36)continue;
                const score=(distance[a.center][b.step]-distance[a.center][a.step])/span;
                if(!best||score>best.score)best={a,b,score};
            }
            if(best)journey(best.a.center,best.b.center,6,era,best.a.step,best.b.step);
        }
        walk.clear();kerbs.clear();
        for(let i=0;i<N;i++)if(flow[i]){
            const [x,y]=xy(i),radius=era===1?0:town?(era===3&&flow[i]>=12?2:1):flow[i]>=15?1:0;
            for(let a=-radius;a<=radius;a++)for(let b=-radius;b<=radius;b++)
                if(x+a>=0&&x+a<W&&y+b>=0&&y+b<H){
                    const j=pos(x+a,y+b);
                    if(privateLand.has(j))continue;
                    road.add(j);
                    if(era===3 || (era===2&&flow[i]>=9&&Math.max(Math.abs(a),Math.abs(b))<=1))
                        active.add(j);
                }
        }
        // Fill isolated islands between merging carriageways.
        if(town)for(let pass=0;pass<2;pass++){
            const gaps=around.flatMap((ns,i)=>!privateLand.has(i)&&!road.has(i)&&(
                (road.has(i-W)&&road.has(i+W))||(i%W>0&&i%W<W-1&&road.has(i-1)&&road.has(i+1)))?[i]:[]);
            for(const i of gaps)road.add(i);
        }
        // Upgrade only the current network. Occupied plots constrain its width.
        const paths=new Set();
        if(era===3)for(const i of road)active.add(i);
        for(const i of road){
            busy.add(i);
            for(const j of around[i])if(!privateLand.has(j)&&!road.has(j)){walk.add(j);busy.add(j);}
            if(active.has(i)){
                const [x]=xy(i);
                const stripe=town&&flow[i]>=12&&flow[i-1]&&flow[i+1]&&!flow[i-W]&&!flow[i+W]&&x%2===0;
                paint(i,town?3:0,...(stripe?[129]:[]));
                if(town)for(const j of around[i])if(!privateLand.has(j)&&!active.has(j))kerbs.add(j);
            }else if(flow[i]){
                paths.add(i);
                paint(i,town?1:2,...(town?[]:[flow[i-W]||flow[i+W]?186:185]));
            }
        }
        for(const i of kerbs)if(!paths.has(i)){
            const n=around[i].find(j=>active.has(j));
            paint(i,1,({'1':181,'-1':182,'60':180,'-60':179})[n-i]);
        }
        world.growth.transport={footpath:paths.size,paved:active.size};
        for(const {x,y} of centers)for(let a=-4;a<=4;a++)for(let b=-2;b<=2;b++){
            const i=pos(x+a,y+b);
            if(!active.has(i)&&!paths.has(i))paint(i,town?5:0);
            square.add(i);busy.add(i);
        }
        // Cross the unpaved verge to the current path, even before widening.
        verge=new Int32Array(N).fill(-1);
        const queue=Array.from(road).filter(i=>flow[i]);
        reached=new Set(queue);traffic=flow.slice();
        for(const i of queue)for(const j of around[i]){
            if(reached.has(j)||!(road.has(j)||walk.has(j)))continue;
            reached.add(j);queue.push(j);verge[j]=i;traffic[j]=traffic[i];
        }
        distance=anchors.slice(0,4).map(s=>field(s,(_,v)=>road.has(v)?2:walk.has(v)?3:8+terrain[v]).d);
    }
    function owner(i,era){
        const bids=distance.map((d,k)=>d[i]-centers[k].pull*(k===era-1?5:2));
        return bids.indexOf(Math.min(...bids));
    }
    const patterns=town?[[2,2,5,42,5,4],[11,0,6,63,5,4],[2,1,0,18,9,5]]:
        [[1,2,5,17,4,4],[9,0,3,16,7,4],[9,1,5,53,7,4],[9,3,3,58,6,5]];
    function facade(lot,p){
        const [m,j,u,v,w,h]=p,s=book.sources.find(s=>s.id===m&&s.section===j);
        for(let b=0;b<h;b++)for(let a=0;a<w;a++)
            cells[pos(lot.x+a,lot.y+b)]=s.cells[(v+b)*12+u+a].slice();
        lot.source=p.slice(0,4);
        const symbols=town?[53,55]:[21,22,49];
        lot.thresholds=[];
        // Build an upright side entrance from the bank's door and masonry.
        // Leave the roof ridge and the projected shadows in their original frame.
        if(lot.orientation!=="S"){
            const west=lot.orientation==="W",edge=west?lot.x:lot.x+w-1;
            const y=lot.y+h-2,entry=pos(edge,y),landing=entry+(west?-1:1);
            for(let x=lot.x;x<lot.x+w;x++){
                const i=pos(x,y+1);
                if(cells[i].some(t=>symbols.includes(t)))paint(i,2,town?54:52);
            }
            // Keep a roof cap and return the masonry along the side of the house.
            for(let row=lot.y+1;row<lot.y+h;row++)
                paint(pos(edge,row),2,town?54:52);
            paint(entry-W,2,town?65:119);
            paint(entry,2,town?53:22);
            paint(landing,town?1:0);
            paint(landing+W,town?1:0);
            lot.thresholds.push(landing);
            lot.elevation={kind:"generated",facing:lot.orientation,entry};
            return;
        }
        lot.elevation={kind:"source",facing:"S"};
        for(let x=lot.x;x<lot.x+w;x++){
            const i=pos(x,lot.y+h);
            if(cells[i-W].some(t=>symbols.includes(t)))lot.thresholds.push(i);
        }
    }
    const parcels=[],access=new Set();


    function settle(era){
        const bids=[];
        for(let y=2;y<H-6;y++)for(let x=2;x<W-5;x++){
            const p=patterns[roll(patterns.length)],width=p[4],height=p[5];
            if(x+width>=W-1||y+height+1>=H)continue;
            // A lateral gate connects to the recessed side landing.
            for(const [orientation,dx,delta] of [["S",width>>1,W],["W",-1,-1],["E",width,1]]){
                const door=pos(x+dx,y+height),approach=[];
                let step=door+delta;
                while(around[step]&&!busy.has(step)&&approach.length<era*2){
                    approach.push(step);step+=delta;
                }
                if(delta!==W&&xy(step)[1]!==y+height)continue;
                if(!(walk.has(step)||square.has(step)||access.has(step)))continue;
                const k=owner(door,era);
                const demand=traffic[step];
                const bid=distance[k][door]-centers[k].pull*(k===era-1?5:2);
                const score=bid-demand*2+approach.length*7+roll(36)+(delta===W?0:18);
                bids.push({x,y,w:width,h:height,p,door,k,score,approach,orientation,step,demand});
            }
        }
        bids.sort((a,b)=>a.score-b.score);
        const counts=[0,0,0,0];
        for(const {x,y,w,h,p,door,k,approach,orientation,step,demand} of bids){
            if(counts[k]>=(era===1?1:era===2?3:4))continue;
            const rect=[];
            for(let u=x-1;u<=x+w;u++)for(let v=y-1;v<=y+h;v++)rect.push(pos(u,v));
            if(rect.some(i=>busy.has(i))||approach.some(i=>busy.has(i)))continue;
            for(const i of approach){
                access.add(i);busy.add(i);paint(i,town?1:2,...(town?[]:[orientation==="S"?186:185]));
            }
            rect.forEach(i=>busy.add(i));
            const lot={x,y,w,h,name:town?"Shop":"House",era,center:k,approach,orientation,door,step,demand};
            facade(lot,p);
            for(let u=x;u<x+w;u++)paint(pos(u,y+h),town?1:2,...(town?[]:[195]));
            paint(door,town?1:2,...(town?[]:[195]));
            lots.push(lot);counts[k]++;
            parcels.push({lot,area:rect});
            events.push({era,kind:era===1?"foundation":"infill",x,y,center:k});
        }
    }
    // Pair neighbouring frontages before gardens claim the intervening space.
    const courts=world.growth.courts=[],paired=new Set();
    function pairCourts(era){
        for(const a of lots)for(const b of lots){
            const left=a.x+a.w,right=b.x-1,top=a.y+a.h,bottom=b.y+b.h;
            if(paired.has(a)||paired.has(b)||right<=left||right-left>6||Math.abs(top-bottom)>2)continue;
            const gates=[pos(left,top),pos(right,bottom)];
            const patch=[],edge=Math.max(top,bottom);
            // Widen the shared landing into both aprons. Keep through traffic clear.
            for(let x=left-2;x<=right+2;x++)for(let y=x<=left?top:x>=right?bottom:edge;y<=edge+1;y++)
                patch.push(pos(x,y));
            const apron=i=>[a,b].some(l=>xy(i)[1]===l.y+l.h&&i%W>=l.x-1&&i%W<=l.x+l.w);
            if(patch.some(i=>i>=N||road.has(i)||busy.has(i)&&!apron(i)&&!access.has(i)&&!walk.has(i)&&!square.has(i)))continue;
            paired.add(a);paired.add(b);
            patch.forEach(i=>{busy.add(i);privateLand.add(i);});
            courts.push({gates,patch,era});
            events.push({era,kind:"court",x:left,y:top});
        }
    }
    for(let era=1;era<=stage;era++){
        growNetwork(era);
        for(const l of lots){
            const bids=distance.map((d,k)=>d[l.step]-centers[k].pull*(k===era-1?6:2)
                -routes.filter(r=>r.era===era&&(r.from===k||r.to===k)&&r.path.some(i=>
                    Math.abs(i%W-l.step%W)+Math.abs((i/W|0)-(l.step/W|0))<=3)).length*18);
            // A new cross-estate link gives the destination a bid on its
            // opposite frontage. Existing title wins near ties.
            for(const r of routes)if(r.local&&r.era===era){
                if(l.step===r.path[0])bids[r.to]-=r.trips*12;
                if(l.step===r.path.at(-1))bids[r.from]-=r.trips*12;
            }
            const next=bids.indexOf(Math.min(...bids));
            l.demand=traffic[l.step];
            if(next!==l.center&&bids[next]+4<bids[l.center]){
                events.push({era,kind:"transfer",x:l.x,y:l.y,from:l.center,to:next});
                l.center=next;
            }
        }
        settle(era);
        if(era>=2)pairCourts(era);
        const depths=parcels.map(({lot})=>lot.era===era?1+roll(3):0);
        for(let depth=0;depth<6;depth++)parcels.forEach(({area,lot},id)=>{
            if(depth>=depths[id])return;
            const edge=new Set(area.flatMap(i=>around[i]));
            for(const j of edge){
                if(busy.has(j)||xy(j)[1]>=lot.y+lot.h||terrain[j]>15||owner(j,lot.era)!==lot.center)continue;
                busy.add(j);area.push(j);
            }
        });
        for(const {area,lot} of parcels){
            for(const i of area)privateLand.add(i);
            for(const i of lot.approach)privateLand.add(i);
            if(!lot.title)lot.title=[];
            lot.title.push({era,owner:lot.center});
            if(!lot.converted&&era>=2&&lot.demand-lot.approach.length*2>=(era===2?10:8))lot.converted=era;
        }
    }
    // Retain the occupied footprint and entrance direction on redevelopment.
    if(stage===3){
        const pairs=town?patterns.slice(0,2):patterns.slice(1,3);
        const choices=parcels.filter(({lot:l})=>l.era<3&&l.w===pairs[0][4]&&l.h===pairs[0][5]);
        choices.sort((a,b)=>distance[1][pos(a.lot.x,a.lot.y)]-distance[1][pos(b.lot.x,b.lot.y)]);
        // Where a second facade of equal size is unavailable, rebuild
        // the apron alone, retaining both footprint and access.
        if(!choices.length){
            const l=parcels.find(({lot})=>lot.era<3)?.lot;
            if(l){
                for(let u=l.x;u<l.x+l.w;u++)paint(pos(u,l.y+l.h),town?4:0);
                events.push({era:3,kind:"redevelop",scope:"apron",x:l.x,y:l.y});
            }
        }
        for(const {lot:l} of choices.slice(0,2)){
            const old=l.source;
            facade(l,pairs.find(p=>p[0]!==old[0]||p[3]!==old[3]));
            events.push({era:3,kind:"redevelop",x:l.x,y:l.y,old,source:l.source});
        }
    }
    for(const {area,lot:l} of parcels){
        l.plot=area;
        const left=l.x-1,right=l.x+l.w,front=l.y+l.h;
        let rear=l.y-1;
        while(rear>0&&Array.from({length:l.w+2},(_,n)=>pos(left+n,rear-1)).every(i=>area.includes(i)))rear--;
        l.boundary=[];
        function fence(x,y,tile){
            const i=pos(x,y);
            l.boundary.push(i);paint(i,2,town?106:tile);
        }
        for(let y=front-(l.orientation==="W"?3:1);y>rear;y--)fence(left,y,75);
        for(let x=left;x<=right;x++)fence(x,rear,x===left?77:x===right?78:45);
        for(let y=rear+1;y<front-(l.orientation==="E"?2:0);y++)fence(right,y,76);
        const conversion=l.converted;
        l.use=town?"residence":"garden";
        if(conversion){
            l.use=town?"shop":"market garden";
            events.push({era:conversion,kind:l.use,x:l.x,y:l.y});
            for(let x=l.x;x<right;x++)paint(pos(x,front),town?4:0);
        }
        l.name=l.use;
        for(let y=rear+1;y<l.y;y++)for(let x=l.x;x<right;x++){
            if(l.use==="shop")paint(pos(x,y),1);
            else if(!town&&(l.use==="market garden"?x%2===0:(x+y)%4===0))paint(pos(x,y),2,192);
        }
    }
    for(const l of lots){
        for(let i=l.step;reached.has(i)&&!flow[i]&&!active.has(i)&&!kerbs.has(i)&&!square.has(i);i=verge[i])
            paint(i,town?1:0);
    }
    for(const {patch} of courts)for(const i of patch)paint(i,town?5:0);
    for(let i=events.length-1;i>=0;i--)if(events[i].era>stage)events.splice(i,1);
    // Fill sheltered pockets with clusters rather than isolated objects.
    if(town){
        const cars=["Red car","Grey car","Yellow car","Green car"];
        for(let i=0;i<N;i++){
            const [x,y]=xy(i);
            if(x<2||y<2||x>=W-3||y>=H-4||!walk.has(i+3*W)||roll(4))continue;
            const p=book.objects.find(o=>o.bank===2&&o.name===cars[(x+y)%4]);
            const bay=[i,i+1,i+W,i+W+1,i+2*W,i+2*W+1];
            if(bay.some(j=>busy.has(j)))continue;
            for(const j of bay)busy.add(j);
            if(stage!==3)continue;
            for(const j of bay)paint(j,1);
            put(world,p,x,y);lots.push({x,y,w:p.w,h:p.h,name:p.name,source:p.ref});
        }
    }
    const tree=town?[96,97,98,99]:[62,63,64,65];
    for(let y=1;y<H-2;y++)for(let x=1;x<W-2;x++){
        const i=pos(x,y),patch=[i,i+1,i+W,i+W+1];
        if(roll(terrain[i]>0?5:26)||patch.some(j=>busy.has(j)))continue;
        patch.forEach((j,k)=>{paint(j,2,tree[k]);busy.add(j);});
        lots.push({x,y,w:2,h:2,name:"Tree"});
    }
    for(const [i,r] of routes.entries()){
        if(r.local)continue; // pedestrian links are not patrol routes
        const a=Math.floor(r.path.length/2);
        world.guards.push({kind:i%2,route:r.path.slice(Math.max(0,a-2),a+3).map(xy)});
    }
    return check(world);
}
