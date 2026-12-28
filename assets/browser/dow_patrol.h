// Optional patrol behaviour. Keep the disk's spawn and route data for sentries.
static int patrols;
API(patrols) void enable_patrols(int on){patrols=on;}
static int visible(int x,int y,int u,int v){
    if(lateral)return 1;
    int n=1+(absval(u)+absval(v))/4;
    for(int k=1;k<n;k++)if(blocked(x+u*k/n,y+v*k/n))return 0;
    return 1;
}
static int advance_guard(int i,int dir){
    Entity *a=pool+i;
    int x=a->x+dx[dir],y=a->y+dy[dir];
    if(x<7*256||x>185*256||y<(camera+8)*256||y>(camera+189)*256)return 0;
    if(!lateral&&blocked((x>>8)+4*dx[dir]/256,(y>>8)+4*dy[dir]/256))return 0;
    for(int j=1;j<END;j++)if(j!=i&&pool[j].hp&&pool[j].type==3){
        int u=absval(x-pool[j].x),v=absval(y-pool[j].y);
        if(u+v<14*256&&u+v<absval(a->x-pool[j].x)+absval(a->y-pool[j].y))return 0;
    }
    a->x=x;a->y=y;a->dir=dir;
    return 1;
}
static void patrol(int i){
    Entity *a=pool+i;Path *r=route+i;
    int x=a->x>>8,y=a->y>>8,u=(pool->x>>8)-x,v=(pool->y>>8)-y;
    int range=u*u+v*v;
    int sight=x>=6&&x<186&&y>=camera+6&&y<camera+193&&!dying&&
        range<125*125&&visible(x,y,u,v);
    if(!r->alert&&!sight){
        int ox=a->x,oy=a->y;
        follow(i);
        if(a->x!=ox||a->y!=oy){
            a->dir=direction(a->x-ox,a->y-oy);a->age++;
        }else a->age=0;
        return;
    }
    if(!r->alert){r->side=i&1?1:-1;a->cool=12+i%9;}
    if(sight){
        r->alert=48;r->lastX=pool->x;r->lastY=pool->y;
    }else{
        r->alert--;u=(r->lastX>>8)-x;v=(r->lastY>>8)-y;
        r->burst=0;
    }
    if(a->cool)a->cool--;
    int face=direction(u,v);
    if(sight&&range<100*100&&(a->cool<6||r->burst)){
        a->dir=face;a->age=0;
        if(!a->cool){
            int scale=absval(u)+absval(v);
            if(!scale)return;
            gunshot(x+dx[face]*9/256,y-camera+dy[face]*9/256,
                (u*5+(u<0?-scale:scale)/2)/scale,(v*5+(v<0?-scale:scale)/2)/scale,46);
            if(!r->burst){r->burst=1;a->cool=5;}
            else{r->burst=0;a->cool=42+i%17;r->side=-r->side;}
        }
        return;
    }
    // Close from an angle, strafe in range, withdraw if crowded.
    int dir=!sight?face:range<33*33?face+4:range<82*82?face+2*r->side:face+r->side*((tick/24+i)&1);
    if(advance_guard(i,dir&7)||advance_guard(i,(dir+r->side)&7)||advance_guard(i,(dir-r->side)&7))a->age++;
    else{r->side=-r->side;a->age=0;a->dir=face;}
}
