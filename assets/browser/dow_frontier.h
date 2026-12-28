// Free-roaming mode shares the actor pool, joystick quantisation, animation
// tables and armoury with the linear game. Map coordinates are 8.8 pixels.
enum {FW=60,FH=58,FC=FW*FH,ROUTES=FC+32};
static unsigned char layout[ROUTES+24*26];
static int destination,completed,waypoint[25],distances[FC],wave[FC];
static int lead_x,lead_y;
static int prev_pos[FX*2],follow_x,follow_y,old_x,old_y;
API(layout) unsigned char *world_layout(void){return layout;}
static int cell_id(int x,int y){return (y>>12)*FW+(x>>12);}
static int center(int n){return (n*16+8)*256;}
static int obstacle(int x,int y){
    return x<0||y<0||x>=FW*4096||y>=FH*4096||(layout[cell_id(x,y)]&1);
}
static int clear_walk(int x,int y){
    return !obstacle(x-1024,y-1024)&&!obstacle(x+1024,y-1024)
        &&!obstacle(x-1024,y+1024)&&!obstacle(x+1024,y+1024);
}
static int sightline(int x,int y,int u,int v){
    int n=1+(absval(u)+absval(v))/1024;
    for(int i=1;i<n;i++)if(obstacle(x+u*i/n,y+v*i/n))return 0;
    return 1;
}
static void field_goal(void){
    int p=FC+4+completed*2;
    destination=layout[p]+FW*layout[p+1];
    if(destination>=FC){phase=2;return;}
    for(int i=0;i<FC;i++)distances[i]=FC*4;
    distances[destination]=0;wave[0]=destination;
    // Relax a weighted field. Open roads are faster to traverse safely
    // than blind alleys. A cell can re-enter the queue after a shortcut.
    static unsigned char queued[FC];
    int tail=1;
    queued[destination]=1;
    for(int k=0;k<tail;k++){
        int id=wave[k%FC];
        queued[id]=0;
        int cost=distances[id]+(layout[id]==2?1:3);
        for(int d=0;d<8;d+=2){
            int n=id+dx[d]/256+dy[d]/256*FW;
            if(n>=0&&n<FC&&absval(n%FW-id%FW)<=1&&!(layout[n]&1)&&distances[n]>cost){
                distances[n]=cost;
                if(!queued[n]){wave[tail++%FC]=n;queued[n]=1;}
            }
        }
    }
}
static void save_positions(void){
    for(int i=0;i<FX;i++){prev_pos[2*i]=pool[i].x;prev_pos[2*i+1]=pool[i].y;}
    old_x=follow_x;old_y=follow_y;
}
API(free_start) void free_start(int carry){
    int lives=carry?pool->hp:3,points=carry?score:0,defeated=carry?kills:0;
    if(!carry){prepare(0);buy(13);for(int i=0;i<5;i++)buy(23);buy(2);}
    for(int i=0;i<N;i++)pool[i]=(Entity){0};
    score=points;kills=defeated;tick=events=hurt=phase=completed=0;
    pool[0]=(Entity){center(layout[FC]),center(layout[FC+1]),0,0,lives,0,0,0};
    if(layout[FC+2]>12||layout[FC+3]>24||obstacle(pool->x,pool->y)){phase=2;return;}
    for(int i=1;i<=layout[FC+3];i++){
        const unsigned char *r=layout+ROUTES+(i-1)*26;
        if(!r[1]||r[1]>12||r[0]>1){phase=2;return;}
        pool[i]=(Entity){center(r[2]),center(r[3]),4,0,1,24+i*3,3+r[0],0};
        waypoint[i]=r[1]>1;
    }
    lead_x=lead_y=0;
    follow_x=limit(pool->x-96*256,0,(FW*16-192)*256);
    follow_y=limit(pool->y-100*256,0,(FH*16-200)*256);
    save_positions();field_goal();
}
API(free_info) int free_info(int field){
    switch(field){
        case 0:return completed;case 1:return destination;case 2:return follow_x;
        case 3:return follow_y;case 4:return old_x;case 5:return old_y;
        default:return distances[cell_id(pool->x,pool->y)];
    }
}
API(previous) int *free_previous(void){return prev_pos;}
static void stride(Entity *a,int d,int speed){
    int x=a->x+dx[d]*speed/256,y=a->y+dy[d]*speed/256;
    int mx=clear_walk(x,a->y);if(mx)a->x=x;
    int my=clear_walk(a->x,y);if(my)a->y=y;
    a->dir=d;
    if((mx&&dx[d])||(my&&dy[d])){a->age++;a->frame=(a->age/6)%4;}
    else a->frame=0;
}
static void emit_round(Entity *a,int enemy){
    int d=a->dir;
    for(int i=END;i<FX;i++)if(!pool[i].hp){
        int speed=enemy?2:2*spec(weapon,0);
        pool[i]=(Entity){a->x+dx[d]*9,a->y+dy[d]*9,dx[d]*speed,dy[d]*speed,
            1,enemy?70:2*spec(weapon,1),enemy,0};
        prev_pos[2*i]=pool[i].x;prev_pos[2*i+1]=pool[i].y;
        if(enemy)a->cool=75+(a-pool)%18;
        else{ammo[calibre(weapon)]--;a->cool=interval(weapon,0);events|=1;}
        break;
    }
}
static int lane(int u,int v,int d){return absval(u*dy[d]-v*dx[d])/256;}
static void patrol_world(int i){
    Entity *a=pool+i;
    if(!a->hp)return;
    if(a->type>=5){if(++a->age>=34)a->hp=0;return;}
    if(a->cool)a->cool--;
    const unsigned char *r=layout+ROUTES+(i-1)*26;
    int u=pool->x-a->x,v=pool->y-a->y;
    int face=direction(u,v),range=norm(u,v);
    if(range<105*256&&sightline(a->x,a->y,u,v)){
        if(lane(u,v,face)<7*256&&range<87*256){
            a->dir=face;a->frame=0;
            if(!a->cool)emit_round(a,1);
            return;
        }
        if(range<68*256){
            if(absval(u)>absval(v))u=0;else v=0;
        }
    }else{
        int k=2+2*waypoint[i];
        u=center(r[k])-a->x;v=center(r[k+1])-a->y;
        if(norm(u,v)<384){waypoint[i]=(waypoint[i]+1)%r[1];a->frame=0;return;}
        if(absval(u)<256)u=0;
        if(absval(v)<256)v=0;
    }
    int x=a->x,y=a->y;
    stride(a,direction(u,v),128);
    if(x==a->x&&y==a->y)waypoint[i]=(waypoint[i]+1)%r[1];
}
static int navigate(int *fire){
    int x=pool->x,y=pool->y,id=cell_id(x,y);
    int aim=-1,best=999,side=-1;
    for(int j=END;j<FX;j++){
        Entity *b=pool+j;if(!b->hp||!b->type)continue;
        int u=(b->x-x)/256,v=(b->y-y)/256;
        for(int t=1;t<=14;t++){
            if(absval(u+b->dir*t/256)<7&&absval(v+b->frame*t/256)<8){
                int d=(direction(b->dir,b->frame)+2)&7;
                if(clear_walk(x+dx[d]*10,y+dy[d]*10))return d;
                if(clear_walk(x-dx[d]*10,y-dy[d]*10))return d^4;
            }
        }
    }
    for(int i=1;i<=layout[FC+3];i++){
        Entity *a=pool+i;if(!a->hp||a->type>=5)continue;
        int u=(a->x-x)/256,v=(a->y-y)/256,r=norm(u,v);
        if(r>115||r>=best||!sightline(x,y,a->x-x,a->y-y))continue;
        int d=direction(u,v);
        if(lane(u,v,d)<6){
            aim=d;best=r;
        }else if(r<64)side=absval(u)>absval(v)?(v>0?4:0):(u>0?2:6);
    }
    if(aim>=0){
        weapon=ammo[5]&&(best>95||best<32||!ammo[1])?13:2;
        if(ammo[calibre(weapon)]){
            *fire=1;return aim;
        }
    }
    if(side>=0&&tick%48<16&&clear_walk(x+dx[side]*4,y+dy[side]*4))return side;
    int next=id;
    for(int d=0;d<8;d+=2){
        int n=id+dx[d]/256+dy[d]/256*FW;
        if(n>=0&&n<FC&&absval(n%FW-id%FW)<=1&&distances[n]<distances[next])next=n;
    }
    int u=center(next%FW)-x,v=center(next/FW)-y;
    // Centre on a narrow passage before turning into it.
    if(next!=id&&((next%FW==id%FW?absval(u):absval(v))>3*256||
        !clear_walk(x+dx[direction(u,v)]*3,y+dy[direction(u,v)]*3))){
        if(next%FW==id%FW)v=0;else u=0;
    }
    return direction(u,v);
}
API(free_step) void free_step(int x,int y,int fire,int automatic){
    if(phase)return;
    tick++;events=0;save_positions();
    if(hurt)hurt--;
    if(pool->cool)pool->cool--;
    int d=automatic?navigate(&fire):x||y?direction(x,y):pool->dir;
    if(fire){
        pool->dir=d;pool->frame=4;
        if(!pool->cool&&ammo[calibre(weapon)])emit_round(pool,0);
    }else if(automatic||x||y)stride(pool,d,384);
    else pool->frame=0;
    for(int i=1;i<=layout[FC+3];i++)patrol_world(i);
    for(int i=END;i<FX;i++){
        Entity *b=pool+i;if(!b->hp)continue;
        for(int sub=0;sub<2&&b->hp;sub++){
            b->x+=b->dir/2;b->y+=b->frame/2;
            if(obstacle(b->x,b->y)){b->hp=0;break;}
            for(int j=b->type?0:1;j<=(b->type?0:layout[FC+3]);j++){
                Entity *a=pool+j;
                if(!a->hp||a->type>=5||absval(a->x-b->x)>7*256||absval(a->y-b->y)>9*256)continue;
                b->hp=0;
                if(j){a->age=0;a->type+=2;score+=100;kills++;events|=2;}
                else if(!hurt){hurt=100;events|=4;if(!--a->hp)phase=2;}
                break;
            }
        }
        if(--b->cool<=0)b->hp=0;
    }
    if(!phase&&absval(pool->x-center(destination%FW))<7*256&&absval(pool->y-center(destination/FW))<7*256){
        score+=500;events|=8;
        if(completed==layout[FC+2])phase=1;
        else{completed++;field_goal();}
    }
    // Ease only the look-ahead. Filtering the whole camera would also
    // delay the player's translation and shorten the view ahead.
    int mx=pool->x-prev_pos[0],my=pool->y-prev_pos[1];
    if(mx||my){
        int tx=(mx>0)-(mx<0),ty=(my>0)-(my<0);
        lead_x+=limit(tx*8192-lead_x,-640,640);
        lead_y+=limit(ty*8533-lead_y,-640,640);
    }
    follow_x=limit(pool->x-96*256+lead_x,0,(FW*16-192)*256);
    follow_y=limit(pool->y-100*256+lead_y,0,(FH*16-200)*256);
}
