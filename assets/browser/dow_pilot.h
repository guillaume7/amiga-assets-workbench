// Evaluate visible targets in pixels and 25 Hz movement updates. No hidden spawns.
static int norm(int x,int y){
    x=absval(x);y=absval(y);
    return x>y?x+3*y/8:y+3*x/8;
}
static int pilot_move(int x,int y,int desired){
    static const int turns[]={0,1,-1,2,-2,3,-3,4};
    for(int k=0;k<8;k++){
        int d=(desired+turns[k])&7,u=dx[d]/128,v=dy[d]/128;
        u=(u>0)-(u<0);v=(v>0)-(v<0);
        if(x+3*u<10||x+3*u>182||y+3*v<camera+18||y+3*v>camera+186)continue;
        if(!lateral&&((u&&blocked(x+9*u,y+5))||(v&&blocked(x+3*u,y+5+8*v))))continue;
        advance(u,v,0);return d;
    }
    advance(0,0,0);return -1;
}
static int dodge(int x,int y){
    // Compare the nine legal stick positions against all visible fire.
    // Collision precedes projectile motion. Account for walls and for
    // the three-pixel stride, including independent diagonal components.
    int best=-1,low=1000000,stay=0;
    for(int d=8;d>=0;d--){
        int u=d==8?0:(dx[d]>0)-(dx[d]<0),v=d==8?0:(dy[d]>0)-(dy[d]<0);
        int px=x,py=y,risk=0;
        for(int t=0;t<10;t++){
            if(lateral||!blocked(px+u*9,py+5))px=limit(px+3*u,10,182);
            if(lateral||!blocked(px,py+5+8*v))py=limit(py+3*v,camera+18,camera+186);
            for(int i=END;i<END+30;i++){
                Entity *b=pool+i;
                if(!b->hp||!b->type||t>b->cool)continue;
                int ax=absval(((b->x+t*b->dir)>>8)-px);
                int ay=absval(((b->y+t*b->frame)>>8)-py);
                if(ax<=6&&ay<=11)risk+=2000*(10-t);
                else if(ax<=11&&ay<=15)risk+=(10-t)*(28-ax-ay);
            }
        }
        if(d==8){stay=risk;if(!stay)return -1;}
        if(risk<low){low=risk;best=d;}
    }
    return best==8?-1:best;
}
// Search the visible terrain in actual three-pixel joystick steps. Each
// queue entry carries the first turn so replanning remains responsive.
static int pilot_route(int x,int y){
    // Walk to the inner edge of the trailing third, then plant both
    // feet until the scrolling map carries us to the outer edge.
    int depth=lateral?(lateral<0?x:192-x):y-camera;
    if(depth>=(lateral?149:158))walking=1;
    if(depth<=(lateral?131:137))walking=0;
    if(target_id<0&&camera&&!walking){
        if(lateral&&depth<128)return lateral<0?2:6;
        if(!lateral&&depth<134&&!blocked(x,y+13))return 4;
        return -1;
    }
    if(lateral)return lateral>0?2:6;
    int tx=target_id>=0?target_x+16:96;
    int ty=target_id>=0?target_y+11:camera+24;
    int x0=10+(x-10)%3,y0=camera+18+(y-camera-18)%3;
    int start=(y-y0)/3*64+(x-x0)/3;
    static unsigned short queue[64*58];
    static unsigned char first[64*58];
    for(int i=0;i<64*58;i++)first[i]=0;
    int head=0,end=1,best=10000,choice=-1;
    queue[0]=start;first[start]=9;
    static const int dirs[]={0,7,1,6,2,5,3,4};
    while(head<end){
        int n=queue[head++],px=x0+3*(n%64),py=y0+3*(n/64);
        int score=absval(py-ty)*3+absval(px-tx);
        if(n!=start&&score<best){
            best=score;choice=first[n]-1;
            if(score<6)break;
        }
        for(int k=0;k<8;k++){
            int d=dirs[k],u=(dx[d]>0)-(dx[d]<0),v=(dy[d]>0)-(dy[d]<0);
            int nx=px+3*u,ny=py+3*v,m=n+64*v+u;
            if(nx<10||nx>182||ny<camera+18||ny>camera+186||first[m])continue;
            if((u&&blocked(px+9*u,py+5))||(v&&blocked(nx,py+5+8*v)))continue;
            first[m]=n==start?d+1:first[n];queue[end++]=m;
        }
    }
    return choice;
}
// Use the same price, ownership and pack checks as a manual purchase.
static int restock(int item){
    if(credits-price(item)<1200||!buy(item))return 0;
    spent+=price(item);purchases++;return 1;
}
API(orders) int orders(int field){return field?spent:purchases;}
static int auto_shop;
API(auto_shop) void set_shop(int enabled){auto_shop=enabled;}
static void supply(void){
    if(!auto_shop)return;
    if(!owned[13]&&credits>=price(13)+price(23)*5+1200)restock(13);
    if(owned[13]&&ammo[5]<40){
        for(int i=0;i<5;i++)if(!restock(23))break;
    }
    if(!owned[13]&&!owned[10]&&credits>=price(10)+price(20)*3+1200)restock(10);
    if(owned[10]&&ammo[2]<30)restock(20);
    if(owned[2]&&ammo[1]<40)restock(19);
    // Custom loadouts may have neither rifle. Refill the equipped weapon
    // if none of the owned weapons has usable ammunition.
    for(int w=0;w<18;w++)if(owned[w]&&ammo[calibre(w)])return;
    if(weapon>=0)restock(18+active_pack());
}
// Only top up missing packs. Carry partial packs and spare weapons forward.
API(outfit) int outfit(void){
    if(!campaign||!auto_shop||tick||phase)return 0;
    int before=spent;
    supply();
    if(owned[13])while(ammo[5]<1000&&restock(23)){}
    if(owned[2])while(ammo[1]<500&&restock(19)){}
    return spent-before;
}
API(steer) int steer(int d){
    pilot_camera=1;
    if(d<0||d>=8)advance(0,0,0);
    else advance((dx[d]>0)-(dx[d]<0),(dy[d]>0)-(dy[d]<0),0);
    return 1;
}
API(pilot) int pilot(void){
    pilot_camera=1;
    if(!campaign&&!dying&&!phase)supply();
    int x=pool->x>>8,y=pool->y>>8;
    if(dying||phase){advance(0,0,0);return 0;}
    int evade=dodge(x,y);
    if(evade>=0){pilot_move(x,y,evade);return 1;}
    if(lateral&&(lateral<0?x:192-x)<128){
        pilot_move(x,y,lateral<0?2:6);return 3;
    }
    int best=-100000,bestGun=-1,alt=0,aim=0,move=-1,nearest=96,hold=0;
    for(int i=1;i<END+22;i++){
        int tx,ty,vx=0,vy=0,threat,armour=0,half=0;
        if(i<END){
            Entity *a=pool+i;
            if(!a->hp||a->type!=3)continue;
            tx=a->x>>8;ty=a->y>>8;
            Path *r=route+i;
            if(patrols&&r->alert){
                if(a->age){vx=dx[a->dir];vy=dy[a->dir];}
                threat=r->burst?48:a->cool<7?36:12;
            }else{vx=r->vx*256;vy=r->vy*256;threat=10;}
        }else{
            int n=i-END,r=n<6?16:8;
            Gun *g=emplacements+n;
            if(!lateral||!g->hp||g->op==239)continue;
            half=r;tx=g->x+r;ty=camera+g->y+r;armour=g->hp;
            threat=(g->delay<8?30:10)+(g->op==242?10:0);
        }
        if(tx<0||tx>=192||ty<camera||ty>=camera+200)continue;
        int u=tx-x,v=ty-y,dist=norm(u,v);
        if(!visible(x,y,u,v))continue;
        int cluster=0;
        for(int j=1;j<END;j++)if(j!=i&&pool[j].hp&&pool[j].type==3&&
            absval((pool[j].x>>8)-tx)<24&&absval((pool[j].y>>8)-ty)<20)cluster++;
        // Don't pay twice for a target already covered by an incoming shot.
        int covered=0;
        for(int j=END;j<END+30;j++){
            Entity *b=pool+j;
            if(!b->hp||b->type)continue;
            int du=tx-(b->x>>8),dv=ty-(b->y>>8);
            int sx=b->dir*2-vx,sy=b->frame*2-vy;
            int t=(norm(du,dv)*256)/limit(norm(sx,sy),1,10000);
            if(t<=10&&t*2<=b->cool&&absval(du-sx*t/256)<8&&absval(dv-sy*t/256)<10)covered++;
        }
        if(covered>=(armour?armour:1))continue;
        if(dist<nearest){
            nearest=dist;
            move=absval(u)>absval(v)?(v>0?4:0):(u>0?2:6);
        }
        for(int id=0;id<=18;id++){
            int grenade=id==18,w=grenade?8:id;
            if(!owned[w])continue;
            int pack=grenade?9:calibre(w),stock=ammo[pack];
            if(!stock)continue;
            int rocket=spec(w,3)==2,flame=w==17;
            int speed=grenade?8:flame?7:rocket?6:4*spec(w,0);
            int reach=12+speed*(grenade?14:flame?12:rocket?100:spec(w,1));
            int travel=limit((dist-12+speed/2)/speed,0,24);
            int px=u+vx*travel/256,py=v+vy*travel/256;
            int d=direction(px,py),miss=absval(px*dy[d]-py*dx[d])/256;
            if((!armour&&dist<5)||norm(px,py)>reach||miss>(flame?14:armour?11:7))continue;
            if(armour){
                int connects=0;
                for(int radius=12;radius<=reach&&radius<=dist+2*half;radius+=speed/2){
                    int rx=dx[d]*radius/256-u,ry=dy[d]*radius/256-v;
                    if(rx>=-half&&rx<half&&ry>=-half&&ry<half){connects=1;break;}
                }
                if(!connects)continue;
            }
            int cost=price(18+pack)*10/limit(word(packs+2*pack),1,999);
            int value=300+threat-dist-3*travel-interval(w,grenade)-miss*3
                -limit(cost,0,45)-60/stock+(w==weapon?4:0);
            if(grenade||rocket)value+=cluster*55+armour*22-24;
            if(flame)value+=cluster*36+(dist<58?18:0);
            if(value>best){best=value;bestGun=w;alt=grenade;aim=d;hold=dist<100;}
        }
    }
    if(bestGun>=0&&(tick%64<48||!lateral)&&(!pool->cool||hold)){
        weapon=bestGun;grenade_mode=alt;
        advance(dx[aim],dy[aim],1);return 2;
    }
    if(target_id>=0||move<0||nearest>60||lateral||(tick%32)<16){
        if(tick&1){advance(0,0,0);return walking?3:4;}
        move=pilot_route(x,y);
        if(move<0){pool->age=pool->frame=0;advance(0,0,0);return 4;}
    }
    pilot_move(x,y,move);return 3;
}
