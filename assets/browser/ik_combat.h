#include "ik_tables.h"

// $1b8e produces active-low UDLR and active-high fire.
static int joy(int k){
    return (15 ^ ((k&3)<<2) ^ ((k>>2)&3)) | ((k&(PUNCH|KICK))?16:0);
}
API(command) int command(int k,int mirrored){
    return commands[joy(k)+(mirrored?32:0)];
}
typedef struct {int x,pose,cursor,reverse,wait,hold,down;} Actor;
static Actor actor[3];
static int score[3],result_time;
API(match_over) int match_over(void){
    return round_number>=3 || (points[0]<points[1] && points[0]<points[2]);
}
API(result_seconds) int result_seconds(void){return result_time;}
static void announce(void){
    result_time=frames/50;
    phase=RESULT;
    frames=727;
}
API(score_for) int score_for(int i){return score[i];}
static int cadence,shield,ball_height,briefing;
API(referee_pose) int referee_pose(int t){
    return mouth[(t/5)&3]+12*((round_number-1)&1);
}
API(verdict_pose) int verdict_pose(void){
    int speech=frames>365?0:frames>155?17:20;
    int clock=184+(722-frames)/5;
    return (speech_moves[speech]?mouth[clock&3]:70)+12*((round_number-1)&1);
}
API(brief) int brief(void){return briefing;}
static int cue_delay,cue_id;
static void cue(int id,int delay){cue_id=id;cue_delay=delay;}
static void bonus_start(void){
    shield=3;cadence=cue_delay=0;briefing=125;
    actor[0]=(Actor){.x=round_number==2?120:72};
    fighters[0].facing=round_number==2?-1:1;
    fighters[0].move=0;
}
API(pose_id) int pose_id(int i){return actor[i].pose;}
API(origin) int origin(int i){return actor[i].x*2-32+(fighters[i].facing<0?80:0);}
API(shield_info) int shield_info(int field){
    switch(field){
        case 0:return shield_pose[shield];
        case 1:return shield_face[shield]?-1:1;
        case 2:return shield_y[shield];
        case 4:return shield_side[shield];
        case 5:return 2*shield_x[shield]-32;
        case 6:return 2*shield_actor_x[shield]-32;
        default:return shield_y[ball_height];
    }
}
static void block_input(int k){
    int next=shield_next[9*shield+shield_input[joy(k)&15]];
    shield=next&128?(next&3)+4*(1-shield_face[shield]):next;
}
static void sequence(int i,int move){
    fighters[i].move=move;
    actor[i].cursor=starts[move];
    actor[i].reverse=actor[i].hold=0;
}
static int centre(int i);
#include "ik_ai.h"
static int selected[3],impact_delay;
static void lineup(void){
    impact_delay=0;ai_reset();selected[1]=selected[2]=-1;
    cadence=cue_delay=0;
    for(int i=0;i<3;i++){
        if(round_number==1)score[i]=0;
        actor[i]=(Actor){.x=i==0?38:i==1?81:120};
        fighters[i].facing=i?-1:1;
        sequence(i,28);
    }
}
static int centre(int i){
    return origin(i)+fighters[i].facing*24;
}
static void advance(int i,int keys,int difficulty){
    (void)difficulty;
    Actor *a=&actor[i];
    Fighter *f=&fighters[i];
    int request=command(keys,(f->facing<0)^a->reverse);
    if(phase==FIGHT&&!i&&!a->hold){
        // $6d58: close threats select a second pair of joystick maps.
        for(int j=1;j<3;j++){
            Actor *enemy=&actor[j];
            if(enemy->cursor && (flags[enemy->cursor-1]&64) &&
               distance(centre(i)-centre(j))<64 &&
               (centre(j)-centre(i))*f->facing>0){
                request=commands[64+joy(keys)+32*(f->facing<0)];
                break;
            }
        }
    }
    if(a->wait){
        f->timer=0;
        if(a->wait>1||i||request)a->wait--;
        return;
    }
    // $9b4c latches the contact pose until the command changes.
    if(a->hold && request==f->move){
        if(a->hold==1 && a->pose==14)cue(13,1);
        if(a->hold<120)a->hold++;
        f->timer=0;return;
    }
    a->hold=0;
    if(!i && f->move==7 && request!=7 && (flags[a->cursor-1]&16))
        a->x-=3*f->facing;
    if(!i && f->move==20 && request!=20 && a->cursor>=starts[20]+3)
        sequence(i,request);
    if(i && selected[i]>=0){
        sequence(i,selected[i]);
        idle[i]=selected[i];
    }else if(a->cursor>=starts[f->move+1] ||
       (!i && request && f->move>=35 && f->move<=37 && (flags[a->cursor]&16)) ||
       (i==0 && a->cursor>starts[f->move] && (flags[a->cursor-1]&16) && request!=f->move &&
        (request || f->move==3 || f->move==7))){
        if(f->move>=17&&f->move<=19)sequence(i,37-(f->move-17));
        else if(f->move==38||f->move==39||f->move==31)sequence(i,f->move==38?37:36);
        else sequence(i,i?0:request);
    }
    if(i && !f->move)idle[i]++;
    int n=a->cursor++,bits=flags[n];
    a->pose=poses[n];
    if(a->pose==15 && n==starts[f->move]+(f->move==8))cue(5,4);
    if(a->pose==20)cue(i?6:8,5);
    if(a->pose==33 && f->move==13)cue(n==starts[13]+1?5:12,n==starts[13]+1?4:2);
    if(a->pose==32 && f->move==13)cue(12,5);
    if(a->pose==33 && n==starts[5]+2)cue(6,4);
    if(a->pose==62)cue(5,1);
    if(a->pose==16 && f->move==14 && (bits&8)){event=6;cue(12,1);}
    if(a->pose==14)cue(9,1);
    if(a->pose==26 && f->move==10)cue(10,5);
    if(a->pose==18)event=5;
    if(a->pose==43||a->pose==47){
        if(poses[n-1]!=a->pose)cue(a->pose==43?1:7,5);
    }
    if(a->pose==69 && poses[n-1]!=69)cue(9,5);
    if(bits&2){f->facing=-f->facing;a->reverse=1;}
    // $9d48 bounds the visible pose, not its anchor.
    int x=a->x+f->facing*(signed char)motion[n];
    int left=17+extent[a->pose]-40;
    a->x=f->facing<0?clamp(x,left<0?0:left,134):clamp(x,17,174-extent[a->pose]);
    if(bits&32)a->wait=a->down/5+(i?2:0);
    f->x=centre(i)*3/2;
    f->guard=f->move==20;
    a->hold=!i && (bits&8) && request==f->move;
    f->timer=1;
}
// $7402 orientation and $78d2..$7a9e six-zone contact test.
// Coordinates use two-pixel units. A negative zone offset means absent.
static int world(int i,int offset){
    return actor[i].x+(fighters[i].facing<0?40-offset:offset);
}
static int contact(int i,int j,int k){
    int row=hurt_index[actor[j].pose];
    if(row>=35)return 0;
    int side=(fighters[i].facing<0)*2+(fighters[j].facing<0);
    int relation=4*(world(i,12)>=world(j,12))+side;
    if(row==19 && (relation==0||relation==7))row=0;
    if(row==23&&k==2)row=34;
    int tip=world(i,strike_x[k]),span=strike_span[k];
    for(int z=0;z<6;z++){
        int offset=hurt_x[row*6+z];
        if(!(strike_mask[k]&zone_mask[z])||offset>=128)continue;
        int delta=tip-world(j,offset);
        if(side&2)delta=-delta;
        if(side==0||side==3)delta+=span;
        if(delta>=0&&delta<=span)return glancing[relation]?1:2;
    }
    return 0;
}
static void spar(int keys,int difficulty){
    for(int i=0;i<3;i++){
        if(i)selected[i]=actor[i].down?-1:decide(i,difficulty);
        advance(i,keys,difficulty);
    }
    if(event==5 && !period){
        if(actor[1].pose==61||actor[2].pose==61)event=0;
        else sound_pitch();
    }
    if(event==6 && cue_id==12 && cue_delay==1)sound_pitch();
    for(int i=0;i<3;i++){
        Fighter *f=&fighters[i];
        if(!f->timer)continue;
        int k=0;
        while(k<10&&strike_pose[k]!=actor[i].pose)k++;
        if(k==10)continue;
        for(int j=0;j<3;j++){
            if(j==i||actor[j].down)continue;
            int value=contact(i,j,k);
            if(!value)continue;
            int side=2*(f->facing<0)+(fighters[j].facing<0);
            sequence(j,reaction[k*4+side]&127);
            actor[j].down=down_ticks[k+(value==1?10:0)]+(j?recover_delay[0]:0);
            int bcd=damage[k+(value==1?10:0)];
            score[i]+=100*((bcd>>4)*10+(bcd&15));
            fighters[j].timer=0;
            points[i]+=value;
            // Collision processing pushes the next pose update one PAL field later.
            impact_delay=1;
            cue(k==2?11:10,1);
            if(points[i]>=6){winner=i;f->wins++;announce();return;}
        }
    }
}

// $c88a accepts just low and sweeping kicks during the first three holds.
static int bomb_kick(int x){
    int pose=actor[0].pose;
    if((pose!=21&&pose!=32)||actor[0].hold>=3)return 0;
    int tip=world(0,extent[pose])+(fighters[0].facing<0?1:-4);
    return distance(2*tip-32-x)<14;
}

// Let the final attack, fall and stand-up finish before the speech.
static void finish_exchange(int difficulty){
    int elapsed=727-frames;
    if(elapsed>110 || (elapsed!=6 && (elapsed<10 || elapsed%5)))return;
    for(int i=0;i<3;i++){
        if(actor[i].wait && !i)continue;
        if(i)selected[i]=-1;
        if(actor[i].down && actor[i].wait && i)actor[i].wait=0;
        advance(i,0,difficulty);
    }
}

// $ab4e prints six rows of the fifty-entry table. Scores are in BCD hundreds.
API(initials_ptr) const unsigned char *initials_ptr(void){return initials;}
API(belt_ptr) const unsigned char *belt_ptr(int hundreds){
    int bcd=hundreds/100*256+hundreds/10%10*16+hundreds%10;
    int i=0;
    while(i<23 && bcd>=cutoffs[i*2]*256+cutoffs[i*2+1])i++;
    return belts+i*8;
}
static void exhibition(int difficulty){
    if(frames==1){
        actor[0]=(Actor){.x=18,.pose=63};
        fighters[0].facing=1;
        for(int i=1;i<3;i++){
            actor[i]=(Actor){.x=actor[i].x};
            idle[i]=29;
            sequence(i,i==2?16:0);
        }
    }
    clock8=(clock8+1)&255;
    if(frames%5)return;
    for(int i=1;i<3;i++){
        selected[i]=frames==5?-1:decide(i,difficulty);
        advance(i,0,difficulty);
    }
}
