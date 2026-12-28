import {surface,planar} from "./planar.js";
import {binary} from "./dow_terrain.js";
// Each uniform has three four-frame gait cycles followed by five fall
// frames. Keep the three photographed directions pixel-for-pixel. Blend
// corresponding scanline spans for the diagonal torsos and legs, keeping
// indexed colours (no translucent double image). Rear details are inferred.
function between(front,side,sign,rear,palette,phase){
    const c=surface(24,28),g=c.getContext("2d");
    const pixels=a=>a.getContext("2d").getImageData(0,0,16,22).data;
    const a=pixels(front),b=pixels(side),out=g.createImageData(16,22);
    function span(p,y){
        let l=16,r=-1;
        for(let x=0;x<16;x++)if(p[4*(y*16+x)+3]){l=Math.min(l,x);r=x;}
        return [l,r];
    }
    for(let y=0;y<22;y++){
        const [l,r]=span(a,y),[u,v]=span(b,y);
        const f=sign?(y<7?.6:y<14?.48:.35):0;
        const lo=Math.round(l*(1-f)+u*f),hi=Math.round(r*(1-f)+v*f);
        for(let x=lo;x<=hi;x++){
            const t=(x-lo)/Math.max(1,hi-lo);
            const left=(y*16+Math.round(l+t*(r-l)))*4,right=(y*16+Math.round(u+t*(v-u)))*4;
            const useSide=sign&&(y<7||((x+2*y)%3===0&&y<15)||y>15&&sign*(x-7)>1);
            const src=useSide?b:a,at=useSide?right:left;
            if(src[at+3]&&(useSide?u<=v:l<=r))out.data.set(src.subarray(at,at+4),(y*16+x)*4);
        }
    }
    g.putImageData(out,4,3);
    const rect=(x,y,w,h,t)=>{g.fillStyle=palette[t];g.fillRect(x,y,w,h);};
    const bob=[0,1,1,0][phase],cx=12+sign;
    if(rear){
        // Helmet rim, webbing, field pack and the near boot.
        rect(cx-3,7+bob,6,2,13);rect(cx-2,7+bob,4,1,12);
        rect(cx-4,10+bob,7,7,13);rect(cx-3,10+bob,5,5,9);
        rect(cx-3,10+bob,5,1,3);rect(cx-1,12+bob,1,2,15);
        rect(cx-3,15+bob,5,1,11);
    }
    // The foreshortened barrel follows the new line of fire.
    const sy=rear?-1:1;
    for(let i=0;i<8;i++){
        const x=sign?12+sign*(3+i):16,y=12+sy*(i+1);
        rect(x-1,y,2,1,13);rect(x,y,1,1,i===7?2:9);
    }
    return c;
}
export async function infantry(bank,palette){
    const data=await binary("graphics-small-"+bank+".bin");
    const raw=Array.from({length:34},(_,i)=>planar(data,{width:16,height:22,planes:3,offset:0},i,palette.slice(8),true));
    function pad(frame){
        const c=surface(24,28);c.getContext("2d").drawImage(frame,4,3);return c;
    }
    return [0,17].map(base=>({
        walk:Array.from({length:8},(_,d)=>Array.from({length:4},(_,p)=>{
            const f=raw[base+p],sign=d===0?0:d>4?-1:1,side=raw[base+(sign<0?8:4)+p];
            return d===4?pad(f):d===2||d===6?pad(side):between(f,side,sign,d===0||d===1||d===7,palette,p);
        })),
        fall:raw.slice(base+12,base+17).map(pad)
    }));
}
