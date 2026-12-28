// Fixed 50 Hz, 8.8 world coordinates. Positions denote sprite centres.
#define API(x) __attribute__((export_name(#x)))
typedef struct {int x,y,dir,frame,hp,cool,type,age;} Entity;
enum {END=26,FX=121,N=149};
static Entity pool[N];
static int flash=-1,flash_ticks,tracer_index;
static int pilot_camera,purchases,spent,walking;
static int camera,score,phase,hurt,tick,noise,events,spawn,goal,kills;
static const int dx[]={0,181,256,181,0,-181,-256,-181},dy[]={-256,-181,0,181,256,181,0,-181};
static int absval(int x){return x<0?-x:x;}
static int limit(int x,int a,int b){return x<a?a:x>b?b:x;}
static unsigned rand16(void){noise=(unsigned)noise*1664525u+1013904223u;return (unsigned)noise>>16;}
static int direction(int x,int y){
    if(absval(x)*5<absval(y)*2)return y<0?0:4;
    if(absval(y)*5<absval(x)*2)return x>0?2:6;
    return y<0?(x>0?1:7):(x>0?3:5);
}
API(entities) Entity *entities(void){return pool;}
API(status) int status(int i){
    switch(i){case 0:return camera;case 1:return score;case 2:return phase;case 3:return hurt;
    case 4:return events;case 5:return tick;case 6:return kills;default:return goal;}
}
#include "dow_ai.h"
static void enemy(int x,int y,int type){
    for(int i=1;i<END;i++)if(!pool[i].hp){
        pool[i]=(Entity){x*256,y*256,4,0,type==2?5:1,55+rand16()%65,type,0};return;
    }
}
// $86d4 sets a 16-pixel collision cell for overlay codes 1..125.
static unsigned char solid[12*288];
API(obstacles) unsigned char *obstacles(void){return solid;}
static int blocked(int x,int y){
    return x>=0&&x<192&&y>=0&&y<4608&&solid[(y>>4)*12+(x>>4)];
}
// $7120 indexes $6cb4 by joystick bits and reads four poses from $6c74.
API(walk_pose) int walk_pose(int dir,int phase_index){
    static const int joy[]={1,9,8,10,2,6,4,5};
    int offset=word(walk_table+64+2*(joy[dir&7]-1));
    return word(walk_table+offset+2*(phase_index&3));
}
#include "dow_kit.h"
#include "dow_patrol.h"
#include "dow_view.h"
static int campaign,stage_number;
static void field_start(int height,int seed,int carry){
    int lives=carry?pool->hp:3;
    for(int i=0;i<N;i++)pool[i].hp=0;
    walking=pilot_camera=0;
    if(!carry){purchases=spent=score=kills=0;}
    flash_ticks=tracer_index=0;
    camera=height-224;goal=camera;phase=hurt=tick=events=0;noise=seed+99;
    pool[0]=(Entity){96*256,(camera+186)*256,0,0,6,0,0,0};
    if(length){
        if(!carry)prepare(seed);
        else{mission_id=seed;dying=0;credits+=word(rewards+4*seed+2)/2;}
        stream(0);pool->hp=lives;pool->x=94*256;pool->y=(camera+159)*256;
        capture_view();return;
    }
    enemy(42,camera+52,1);enemy(142,camera+81,1);enemy(96,camera+15,1);
    spawn=camera-65;
}
API(start) void start(int height,int seed){
    campaign=stage_number=0;field_start(height,seed,0);
}
// First half of the contract on arrival, second half at objective contact.
API(campaign_start) int campaign_start(int height,int id){
    static const int order[]={0,1,2,3,4,5,6,7,9,11};
    if(!length)return 0;
    if(!id){campaign=1;stage_number=0;}
    else if(!campaign||phase!=1||stage_number>=10||order[stage_number]!=id)return 0;
    field_start(height,id,stage_number!=0);
    return ++stage_number;
}
// Keep the radial distance exact in pixels. Round each projection once to
// 8.8, instead of accumulating a rounded diagonal velocity over the flight.
typedef struct {int x,y,dir,radius,speed;} Ray;
static Ray rays[30];

API(flash_pose) int flash_pose(void){return flash_ticks?flash:-1;}
static void project(int i){
    Ray *r=rays+i-END;
    int n=(r->dir&1)?(int)(r->radius*181.01933598375618+0.5):r->radius*256;
    int x=dx[r->dir],y=dy[r->dir];
    pool[i].x=r->x+(x<0?-n:x?n:0);
    pool[i].y=r->y+(y<0?-n:y?n:0);
}
static void shot(Entity a,int hostile){
    int x=dx[a.dir],y=dy[a.dir];
    if(hostile){
        x=(pool->x-a.x)/256;y=(pool->y-a.y)/256;
        int scale=absval(x)+absval(y);
        if(!scale)return;
        x=x*256/scale;y=y*256/scale;
    }
    if(length&&!hostile){
        if(weapon<0||!ammo[active_pack()])return;
        for(int i=END;i<END+30;i++)if(!pool[i].hp){
            if(weapon==17||(weapon==8&&grenade_mode)){
                // $6970 and $7f62 use joystick-indexed signed velocities at 25 Hz.
                static const int joy[]={1,9,8,10,2,6,4,5};
                int flame=weapon==17;
                const unsigned char *v=flame?flame_vectors+8*joy[a.dir]:grenade_vectors+10*joy[a.dir];
                int vx=word(v+4)*128,vy=word(v+6)*128;
                pool[i]=(Entity){a.x+dx[a.dir]*12,a.y+dy[a.dir]*12,vx,vy,1,
                    flame?24:2*word(v+8),0,flame?3:4};
                ammo[active_pack()]--;shot_sample=flame?8:3;events|=1;
                return;
            }
            static const int orientation[]={0,4,2,5,1,6,3,7};
            int style=spec(weapon,3),angle=orientation[a.dir];
            int missile=style==2;
            if(style>=0&&!missile){
                flash=(style?8:0)+angle;flash_ticks=2;
            }
            // Split each 25 Hz weapon step into two equal 50 Hz steps.
            rays[i-END]=(Ray){a.x,a.y,a.dir,12,missile?3:2*spec(weapon,0)};
            pool[i]=(Entity){.hp=1,.cool=missile?200:2*spec(weapon,1),
                .age=missile?16+angle:((tracer_index++&3)?1:2)};
            ammo[active_pack()]--;shot_sample=missile?3:word(shot_samples+2*weapon);
            project(i);events|=1;break;
        }
        return;
    }
    for(int i=END;i<FX;i++)if(!pool[i].hp){
        pool[i]=(Entity){a.x+x*10,a.y+y*10,x*(hostile?2:5),y*(hostile?2:5),1,0,hostile,0};
        if(!hostile)events|=1;
        break;
    }
}
static void hit(void){
    if(hurt||dying)return;
    if(length){fall(pool->dir);return;}
    hurt=80;events|=4;
    if(!--pool->hp)phase=2;
}
// $36ce holds five fireball frames for three updates each. $3d84
// holds eleven debris frames for two updates each (25 Hz game logic).
static void explosion(int x,int y,int debris){
    events|=8;
    for(int i=FX;i<N;i++)if(!pool[i].hp){
        pool[i]=(Entity){.x=x,.y=y,.hp=1,.type=debris};
        break;
    }
}
static void wreck(Gun *g){
    int x=g->x,y=g->y+camera;
    if(g->op<240){
        // $2016..$205e switches to the wreck and places two effect pairs.
        g->op=239;
        score+=1000;
        explosion((x+12)*256,(y+10)*256,0);
        explosion((x+28)*256,(y+26)*256,0);
        explosion((x+37)*256,(y+12)*256,1);
        explosion((x+21)*256,(y+28)*256,1);
    }else{
        g->hp=0;
        score+=100;
        explosion((x+8)*256,(y+8)*256,0);
    }
}
static void destroy(Entity *a){
    if(a->type==3){
        // Reserve the visible slot until the fall cycle terminates.
        int i=a-pool;a->hp=1;a->type=4;a->age=0;route[i].vx=route[i].vy=0;
        cycle(i,a->frame<17?3:10);score+=50;kills++;events|=2;return;
    }
    a->hp=0;kills++;score+=a->type==2?500:100;events|=2;
    explosion(a->x,a->y,0);
}
static void detonate(Entity *b,int show){
    b->hp=0;
    if(show)explosion(b->x,b->y,1);
    for(int j=1;j<END;j++){
        Entity *a=pool+j;
        if(a->hp&&a->type==3&&absval(a->x-b->x)<24*256&&absval(a->y-b->y)<20*256)destroy(a);
    }
}
static void burst(Entity *b){
    explosion(b->x,b->y,0);
    detonate(b,1);
    if(lateral)for(int n=0;n<22;n++){
        Gun *g=emplacements+n;
        int r=n<6?16:8;
        if(g->hp&&g->op!=239&&absval(g->x+r-(b->x>>8))<22+r&&
            absval(g->y+r+camera-(b->y>>8))<21+r)wreck(g);
    }
}
static void special_round(Entity *b){
    int grenade=b->age==4,x=b->x>>8,y=b->y>>8;
    int nx=(b->x+b->dir)>>8,ny=(b->y+b->frame)>>8;
    if(nx<1||nx>=191||ny<camera||ny>=camera+200||(!lateral&&blocked(nx,ny))){
        if(!grenade){b->hp=0;return;}
        int bx=nx<1||nx>=191||(!lateral&&blocked(nx,y));
        int by=ny<camera||ny>=camera+200||(!lateral&&blocked(x,ny));
        if(bx||!by)b->dir=-b->dir*3/4;
        if(by||!bx)b->frame=-b->frame*3/4;
    }
    for(int j=1;j<END;j++){
        Entity *a=pool+j;
        if(!a->hp||a->type!=3)continue;
        int u=absval(x-(a->x>>8)),v=absval(y-(a->y>>8));
        if(u<=(grenade?8:15)&&v<=(grenade?10:17)){
            if(grenade)burst(b);else destroy(a);
            if(grenade)return;
        }
    }
    if(lateral)for(int n=0;n<22;n++){
        Gun *g=emplacements+n;
        int w=n<6?32:16;
        if(g->hp&&g->op!=239&&x>=g->x&&x<g->x+w&&y>=camera+g->y&&y<camera+g->y+w){
            if(grenade)burst(b);
            else{if(!--g->hp){g->hp=1;wreck(g);}b->hp=0;}
            return;
        }
    }
    b->x+=b->dir;b->y+=b->frame;
    if(!--b->cool){if(grenade)burst(b);else b->hp=0;}
}
static void bullets(int logic){
    for(int i=END;i<FX;i++){
        Entity *b=pool+i;if(!b->hp)continue;
        if(!b->type&&(b->age==3||b->age==4)){special_round(b);continue;}
        if(!logic&&b->type)continue;
        if(length&&b->age<0){b->age=0;continue;}
        if(!length){b->x+=b->dir;b->y+=b->frame;}
        int missile=!b->type&&b->age>=16;
        if(length&&!lateral&&blocked((b->x+128)>>8,(b->y+128)>>8)){
            if(missile)detonate(b,1);else b->hp=0;
            continue;
        }
        if(b->x<0||b->x>192*256||absval(b->y/256-camera-112)>125){b->hp=0;continue;}
        if(lateral&&!b->type)for(int n=0;n<22;n++){
            Gun *g=emplacements+n;
            int u=(b->x>>8)-g->x,v=(b->y>>8)-camera-g->y,w=n<6?32:16;
            if(g->hp&&g->op!=239&&u>=0&&u<w&&v>=0&&v<w){
                b->hp=0;
                if(missile||!--g->hp){
                    g->hp=1;
                    if(missile)detonate(b,0);
                    wreck(g);
                }
                break;
            }
        }
        if(!b->hp)continue;
        for(int j=b->type?0:1;j<(b->type?1:END);j++){
            Entity *a=pool+j;
            if(!a->hp||a->type==4)continue;
            int u=((b->x+128)>>8)-(a->x>>8),v=((b->y+128)>>8)-(a->y>>8);
            if(length?(absval(u)>(j?8:6)||v< -11||v>10):
                (absval(u)>8||absval(v)>11))continue;
            b->hp=0;
            if(missile)detonate(b,1);else if(!j)hit();else if(!--a->hp)destroy(a);
            break;
        }
        if(length){
            if(b->type){b->x+=b->dir;b->y+=b->frame;b->age=1;}
            else {
                int x=b->x,y=b->y;
                rays[i-END].radius+=rays[i-END].speed;
                project(i);
                // Retain the actual displacement for sub-tick tracer rendering.
                b->dir=b->x-x;b->frame=b->y-y;
            }
            if(!b->cool--)b->hp=0;
        }
    }

}
static void advance(int x,int y,int fire){
    events=0;if(phase)return;
    Entity *p=pool;tick++;
    if(tick&1)capture_view();
    if(flash_ticks)flash_ticks--;
    if(hurt)hurt--;
    if(p->cool)p->cool--;
    if(dying){if(tick&1)death_step();x=y=fire=0;if(phase)return;}
    if(x||y){
        int next=direction(x,y);
        if(next!=p->dir){p->age=0;p->frame=0;}
        p->dir=next;
    }
    int logic=!length||(tick&1);
    if(!fire&&p->frame==4){p->age=0;p->frame=0;}
    if(fire){
        p->frame=4;
        if(!p->cool){shot(*p,0);p->cool=length&&weapon>=0?interval(weapon,grenade_mode):6;}
    }else if(logic&&(x||y)){
        int beforeX=p->x,beforeY=p->y;
        p->x=limit(p->x+(length?x*768:dx[p->dir]*3/2),10*256,182*256);
        if(length&&!lateral&&blocked((p->x>>8)+x*6,(p->y>>8)+5))p->x=beforeX;
        p->y=limit(p->y+(length?y*768:dy[p->dir]*3/2),length?(camera+18)*256:12*256,(camera+(length?186:210))*256);
        if(length&&!lateral&&blocked((p->x>>8),(p->y>>8)+5+y*5))p->y=beforeY;
        // $71b4 spends one extra update wrapping the four-word sequence.
        if(p->x!=beforeX||p->y!=beforeY){
            p->frame=limit(p->age/2,0,3);
            p->age=(p->age+1)%9;
        }
        if(!length)camera=limit(p->y/256-116,0,camera);
    }
    if(length&&!logic){bullets(0);return;}
    for(int i=FX;i<N;i++)if(pool[i].hp){
        Entity *fx=pool+i;
        fx->frame=++fx->age/(fx->type?2:3);
        if(fx->frame>=(fx->type?11:5))fx->hp=0;
    }
    if(length){
        for(int i=1;i<END;i++)if(pool[i].hp&&pool[i].type==3){
            if(patrols)patrol(i);else follow(i);
        }
        dispatch();
        for(int i=1;i<END;i++)if(pool[i].hp&&pool[i].type>=3){
            if(patrols&&pool[i].type==4){
                if(++pool[i].age>=20)pool[i].hp=0;
            }else animate(i);
        }
        if(lateral){
            update_guns();
            int px=(p->x>>8)+52+(pilot_camera?lateral*27:0);
            if((lateral<0&&px<=174)||(lateral>0&&px>=114)){
                int shift=-2*lateral;scroll_x=shift;
                for(int i=0;i<N;i++)if(pool[i].hp)pool[i].x+=shift*256;
                for(int i=0;i<30;i++)rays[i].x+=shift*256;
                for(int i=0;i<22;i++)emplacements[i].x+=shift;
                for(int i=1;i<END;i++)route[i].lastX+=shift*256;
                trigger=(trigger+1)&255;
                if(++travel==384){walking=0;stream(section+1);}
            }
        }else if(camera&&p->y/256-camera<=(pilot_camera?158:135)){
            // $84b0 scrolls one row, $64c8 enters a lateral leg at $560.
            camera--;trigger=(trigger+1)&255;
            if((goal-camera)%1152==0&&section<6){walking=0;stream(section+1);}
        }
    }
    if(!length&&camera<=spawn+24&&spawn>0){
        enemy(18+rand16()%156,spawn,1);
        if(rand16()%3==0)enemy(18+rand16()%156,spawn-14,1);
        spawn-=75+rand16()%50;
    }
    if(!length&&camera<50&&spawn>=-150){enemy(96,30,2);spawn=-999;}
    int boss=0;
    for(int i=1;i<END;i++){
        Entity *a=pool+i;if(!a->hp)continue;
        if(a->type>=3){
            // $5ae6 discards soldiers beyond the blitter margins.
            int sx=(a->x>>8)-8,sy=(a->y>>8)-camera-11;
            if(sx<=-20||sx>=196||sy<=-26||sy>=204)a->hp=0;
            continue;
        }
        if(a->y/256>camera+248){a->hp=0;continue;}
        int u=(p->x-a->x)/256,v=(p->y-a->y)/256;
        a->dir=direction(u,v);a->age++;
        if(a->type==2)boss=1;
        else if(absval(u)+absval(v)>53){
            a->x+=dx[a->dir]/3;a->y+=dy[a->dir]/3;a->frame=a->age/7%4;
        }
        if(absval(u)<12&&absval(v)<14)hit();
        if(--a->cool<=0){shot(*a,1);a->cool=a->type==2?32:97+rand16()%62;}
    }
    bullets(1);
    if(length&&target_id>=0&&!phase&&!dying){
        // $8226 compares the two sprite origins before awarding 2000.
        int u=target_x-(p->x>>8)+16,v=target_y-(p->y>>8)+11;
        if(u>=-16&&u<16&&v>=-20&&v<=30){score+=2000;phase=1;target_id=-1;
            if(campaign)credits+=word(rewards+4*mission_id+2)/2;}
    }else if(!length&&!phase&&!boss&&p->y<=19*256)phase=1;
}
API(step) void step(int x,int y,int fire){walking=pilot_camera=0;advance(x,y,fire);}
#include "dow_pilot.h"
// Isolated $6464..$646c comparison, with a one-pixel scroll after each tick.
API(path_tick) void path_tick(void){
    for(int i=1;i<END;i++)if(pool[i].hp&&pool[i].type==3)follow(i);
    dispatch();
    for(int i=1;i<END;i++)if(pool[i].hp&&pool[i].type>=3)animate(i);
    trigger=(trigger+1)&255;camera--;
}
#ifdef DOW_COMPARE
API(test_soldier) void test_soldier(int bank){
    pool[1]=(Entity){.x=pool->x,.y=pool->y-12*256,.hp=1,.type=3};
    route[1]=(Path){.wait=90};cycle(1,bank?7:0);
}
API(test_leg) void test_leg(int id){stream(id);}
API(test_fall) void test_fall(int d){fall(d);}
API(test_death_step) void test_death_step(void){death_step();}
API(test_spec) int test_spec(int i,int col){return spec(i,col);}
#endif
#include "dow_frontier.h"
