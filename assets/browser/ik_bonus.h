// $6bb..$751 store parallel arrays. Horizontal units are two display pixels.
typedef struct {int x,y,vx,vy,g,age,kind,spin;} Projectile;
static Projectile objects[10];
static int elapsed_bonus,fall;
static void clear_objects(void){
    for(int i=0;i<10;i++)objects[i]=(Projectile){0};
    elapsed_bonus=fall=bonus=0;
}
API(projectiles) const Projectile *projectiles(void){return objects;}
static void award(void){bonus++;score[0]+=100;event=2;}
static void bounce(Projectile *p){
    // $bcdc mirrors the integer Y byte only, preserving the fraction.
    p->vy+=p->g;p->y+=p->vy;p->x+=p->vx;
    if((p->y>>8)>=85){
        p->y=((170-(p->y>>8))*256)+(p->y&255);
        p->vy=-p->vy;
        if(!event)event=2;
    }
    if(p->x<3*256||p->x>=183*256)p->kind=0;
}
static void bonus_tick(int keys,int difficulty){
    int t=elapsed_bonus++,balls=round_number==1;
    if(t%5==0){
        if(balls)block_input(keys);
        else advance(0,keys,difficulty);
    }
    if(fall)fall--;
    for(int i=0;i<10;i++){
        Projectile *p=&objects[i];
        if(!p->kind)continue;
        int age=++p->age;
        if(p->kind<=2){
            bounce(p);
            p->spin=(p->spin+(p->vx>0?6:7))%9;
            int x=p->x/128-32,y=p->y/256;
            if(p->kind==1&&!fall){
                int side=shield_side[shield],sx=2*shield_x[shield]-32;
                int contact=p->vx>0?x+6>=sx&&x<sx+6:x<=sx+(side==1?28:12)&&x>=sx-6;
                if(contact&&distance(y+5-shield_y[shield]-12)<=15){
                    p->vx=-p->vx;p->kind=2;award();event=4;
                }else if(distance(x-154)<9&&y>35){
                    p->kind=2;fall=95;event=15;
                }
            }
        }else if(p->kind==3){
            // $cb60 points to 36 fuse cells. The middle phase pauses at cell 26.
            p->spin=age<49?0:age<149?(age-45)/4:age<197?26:clamp(26+(age-193)/4,26,36);
            if(bomb_kick(p->x/128-32+7)){
                p->kind=4;p->vx=fighters[0].facing*512;p->vy=-540;p->g=24;award();
            }else if(age>=235){p->kind=5;p->age=0;event=14;}
        }else if(p->kind==4)bounce(p);
        else if(age>=45)p->kind=0;
    }
    if(event)period=balls?420-2*(1+(t>=84)+(t>=164)+(t>=240)+(t>=312))+(t&7):358;
    if(balls&&t<=320&&(t==0||t==84||t==164||t==240||t==312)){
        int i=(t+20)/80,right=i==1||i==2||(i>=3&&pick(2));
        objects[i]=(Projectile){(right?182:4)*256,(i==2?64:32)*256,
            (right?-1:1)*(128+8*i),0,12+i,0,1,0};
    }else if(!balls&&t%140==0&&t<700){
        int i=t/140;
        objects[i]=(Projectile){(i==0?80:i==1?72:24+8*pick(16))*256,86*256,0,0,0,0,3,0};
    }
}
API(fall_pose) int fall_pose(void){return !fall?0:fall>85?45:fall>75?46:fall>15?47:46;}
