// Original pixel art. Coordinates are relative to the centre of a 32×28 cell.
import {surface} from "./planar.js";
const palette=["191722","313045","514a59","807381","b49277","ffd199","612b30","b6472f","fa813d","ffca64","383c4e","626c80","a8b5bd","eef3dc","791624","c82c27","ff5641"];
const helmets=[
 ["..00000..",".0898870.","089887760","078777660","066666660",".0000000."],
 ["..00000..",".0898870.","089887760","0787766c0","066660ba0",".0000660."],
 ["..00000..",".0898870.","088777660","077600ccc","066604050",".0600440.","....060.."],
 ["..00000..",".0898870.","087777760","0660cc0c0","060055040",".0604400.","...0000.."],
 ["..00000..",".0898870.","088777760","066666660","00dc00cc0",".0445540.","..06060..","...000..."]
];
const torso=[
 ["..000000..",".0bcabbc0.","0ba1111ab0","0a067760a0","0a078760a0","0a066660a0",".0b433ab0.",".001aa100."],
 ["..00000..",".0cabbc0.","0ba111ab0","0a06760a0","0a07860a0","0a06660a0",".0b433a0.",".001a100."],
 [".00000.","0cbbc10","0baab10","0b110a0","0a110a0","0a1ba10","0a433a0",".00000."],
 ["..00000..",".0cb1bc0.","0ba41ab10","0a14b1aa0","0a11b11a0","0b1a1ab10",".0433340.",".001a100."],
 ["..000000..",".0cb11bc0.","0ba4aa4ab0","0a14bb41a0","0a10aa01a0","0b1b11b1b0",".04399340.",".001aa100."]
];
function cell(direction,phase,fall=-1,variant=0){
    const c=surface(32,28),g=c.getContext("2d");
    const dir=Math.min(direction,8-direction),mirror=direction>4?-1:1;
    const u=[0,.707,1,.707,0][dir],v=[-1,-.707,0,.707,1][dir];
    const colors=palette.slice();
    if(variant){colors.splice(6,4,"343648","526987","86aac2","e0ebcf");colors.splice(10,3,"55402f","97714b","e7b874");}
    function dot(x,y,n){
        g.fillStyle="#"+colors[n];g.fillRect(16+mirror*Math.round(x),13+Math.round(y),1,1);
    }
    function stamp(rows,x,y){
        rows.forEach((row,j)=>[...row].forEach((ch,i)=>{
            if(ch!==".")dot(x+i-(row.length>>1),y+j,parseInt(ch,16));
        }));
    }
    function stroke(x,y,X,Y,r,n){
        const steps=Math.max(1,Math.ceil(Math.hypot(X-x,Y-y)*2));
        for(let i=0;i<=steps;i++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)
            if(a*a+b*b<=r*r)dot(x+(X-x)*i/steps+a,y+(Y-y)*i/steps+b,n);
    }
    const limb=(x,y,X,Y)=>{stroke(x,y,X,Y,2,0);stroke(x,y,X,Y,1,10);stroke(x-1,y,X-1,Y,0,11);};
    const stride=[0,2,3,1,0,-2,-3,-1][phase],bob=fall<0?+(phase%4===0):[0,2,4,6,7,8,8][fall];
    if(fall>=3){
        const spread=fall===3?5:fall===4?8:fall===5?9:10;
        limb(-2,8,-spread,6);limb(-2,9,-spread+2,11);
        limb(3,8,6,12);limb(3,7,9,fall===6?8:4);
        stamp(torso[0],1,4);
        stamp(helmets[1],spread-2,fall===3?0:fall===4?3:fall===5?4:6);
        stroke(-9,12,2,13,1,0);stroke(-9,11,2,12,0,11);
    }else{
        for(const s of [-1,1]){
            const x=s*((dir===0||dir===4?3:2)+stride*u),y=fall>=1?9:8+stride*s*v-(stride*s>0?1:0);
            limb(s*2,2+bob,x,y-1);
            stroke(x,y,x+2*u,y+v,1,0);dot(x,y-1,3);
        }
        const rifle=()=>{
            const x=2*v,y=bob-2;
            stroke(x-u*3,y-v*3,x+u*13,y+v*10,1,0);
            stroke(x,y-1,x+u*11,y-1+v*9,0,11);
            dot(x+u*9,y+v*7,12);dot(x+u*4,y+v*4,4);
        };
        if(dir<2)rifle();
        stamp(torso[dir],0,bob-4);
        for(const s of [-1,1]){
            const x=fall>=0?s*7:2*v+u*(s===1?6:3),y=fall>=0?bob-5:bob-1+v*(s===1?5:2);
            limb(s*(dir===2?2:4),bob-3,x,y);dot(x,y,5);dot(x,y+1,4);
        }
        if(dir>=2)rifle();
        stamp(helmets[dir],Math.round(u),bob-10);
    }
    if(fall>=0&&fall<5){
        for(const [x,y] of [[-3,-2],[2,-3],[3,1],[-2,1],[1,-1],[-1,-3]]){
            const X=x*(fall+1)*.84,Y=y*(fall+1)+fall*fall*.7;
            dot(X,Y,14);dot(X+1,Y,15);if(fall<2)dot(X,Y-1,16);
        }
    }
    return c;
}
export function guards(){
    return [0,1].map(variant=>Array.from({length:8},(_,d)=>({
        walk:Array.from({length:8},(_,p)=>cell(d,p,-1,variant)),
        fall:Array.from({length:7},(_,p)=>cell(d,0,p,variant))
    })));
}
