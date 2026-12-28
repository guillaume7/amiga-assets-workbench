#include "dow_tables.h"
typedef struct {int pc,wait,vx,vy,cycle,index,delay,alert,side,lastX,lastY,burst;} Path;
static Path route[END];
static unsigned char mission[16384];
static int target_x,target_y,target_id;
API(objective) int objective(int field){return field==0?target_id:field==1?target_x:target_y-camera;}
static int length,section,cursor,trigger,unsupported;
API(mission_data) unsigned char *mission_data(void){return mission;}
static int word(const unsigned char *p){return (short)(256*p[0]+p[1]);}
#include "dow_crossing.h"
static void stream(int n){
    section=n;trigger=184;travel=0;clear_guns();
    lateral=n&1?(n==3?1:-1):0;
    cursor=word(mission+8+2*n);
    target_id=-1;
    if(cursor<22||cursor>=length)cursor=length;
}
API(load_mission) void load_mission(int size){
    length=size>=22&&size<=(int)sizeof(mission)?size:0;
    unsupported=0;stream(0);
}
API(dispatch_state) int dispatch_state(int field){
    return field==0?cursor:field==1?trigger:unsupported;
}
static void cycle(int i,int id){
    Path *r=route+i;
    r->cycle=26+word(cycles+2*id);
    r->index=r->cycle+1;r->delay=0;
    pool[i].frame=cycles[r->cycle];
}
static void command(int i,int op){
    Path *r=route+i;
    if(op!=252){
        if(op>=12){pool[i].hp=0;unsupported++;return;}
        cycle(i,op);r->pc++;
    }
    r->wait=paths[r->pc++];
    r->vx=(signed char)paths[r->pc++];
    r->vy=(signed char)paths[r->pc++];
}
// $8e82 consumes every event at the current low byte of scroll distance.
static void dispatch(void){
    while(cursor+1<length&&mission[cursor]!=255&&mission[cursor]==trigger){
        int op=mission[cursor+1],n=op<246?4:op<253?7:op==253?6:5;
        if(cursor+n>length){cursor=length;return;}
        int x=mission[cursor+2],y=mission[cursor+3];cursor+=n;
        if(op==254){
            target_x=x;target_y=camera+y-100;target_id=mission[cursor-1];
            continue;
        }
        // $328e consumes attached object records through a negative terminator.
        if(op>=246&&op<=252){
            while(cursor<length&&mission[cursor]<128)cursor+=4;
            if(cursor<length)cursor++;
        }
        if(op>=234&&op<=245){place_gun(op,x,y);continue;}
        if(op>=112){unsupported++;continue;}
        if(x>191)x-=256;
        if(y>176)y-=256;
        for(int i=1;i<=25;i++)if(!pool[i].hp){
            pool[i]=(Entity){(x+8)*256,(camera+y+11)*256,0,0,1,0,3,0};
            int pc=224+word(paths+2*op);
            route[i]=(Path){.pc=pc+1};command(i,paths[pc]);break;
        }
    }
}
static void scripted_shot(Entity *a,int grenade){
    for(int k=0;k+9<(int)sizeof(guns);k+=10){
        const unsigned char *g=guns+k;
        if(word(g)!=a->frame)continue;
        for(int j=END;j<END+30;j++)if(!pool[j].hp){
            pool[j]=(Entity){a->x+(word(g+6)-8)*256,a->y+(word(g+8)-11)*256,
                word(g+2)*256,word(g+4)*256,1,grenade?40:24,1,-1};break;
        }
        break;
    }
}
// $8f94 executes one timed command, with inline fire and termination tokens.
static void follow(int i){
    Entity *a=pool+i;Path *r=route+i;
    if(r->wait){
        r->wait--;a->x+=r->vx*256;a->y+=r->vy*256;
    }else for(int n=0;n<16;n++){
        if(r->pc<224||r->pc+5>(int)sizeof(paths)){a->hp=0;return;}
        int op=paths[r->pc++];
        if(op==255){a->hp=0;return;}
        if(op==254||op==253){scripted_shot(a,op==253);continue;}
        command(i,op);break;
    }
}
static void animate(int i){
    Path *r=route+i;
    int speed=absval(r->vx)>absval(r->vy)?absval(r->vx):absval(r->vy);
    r->delay-=2*limit(speed,1,5);
    while(r->delay<0){
        r->delay+=4;
        if(r->index>=(int)sizeof(cycles)||cycles[r->index]==255){
            if(pool[i].type==4){pool[i].hp=0;return;}
            r->index=r->cycle;
        }
        pool[i].frame=cycles[r->index++];
    }
}
