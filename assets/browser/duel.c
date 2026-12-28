// Fixed 60 Hz simulation. Positions are in logical screen pixels.
#define API(name) __attribute__((export_name(#name)))
enum { INTRO, FIGHT, RESULT, BONUS, CREDITS };
enum { LEFT=1, RIGHT=2, JUMP=4, GUARD=8, PUNCH=16, KICK=32 };
typedef struct {
    int x, height, velocity, facing, health, move, timer, stun, guard, wins;
} Fighter;
static Fighter fighters[3];
static int phase, frames, round_number, winner, bonus, ball, lane, previous;
static unsigned seed;
static int opening,karate,points[3],event,object_x,action;
API(karate_mode) void karate_mode(void){karate=1;}
API(points_for) int points_for(int i){return points[i];}
static int clamp(int x,int a,int b){return x<a?a:x>b?b:x;}
static int distance(int x){return x<0?-x:x;}
static int random100(void){
    seed=1664525u*seed+1013904223u;
    return (seed>>16)%100;
}
API(roster) Fighter *roster(void){return fighters;}
API(state) int state(int field){
    switch(field){
        case 0:return phase;
        case 1:return frames;
        case 2:return round_number;
        case 3:return winner;
        case 4:return bonus;
        case 5:return ball;
        case 6:return lane;
        case 7:return event;
        case 8:return object_x;
        case 10:return opening;
        default:return action;
    }
}
static int nearest(int i);
#include "ik_combat.h"
#include "ik_bonus.h"
static void begin_round(int seconds){
    phase=FIGHT;
    frames=seconds*(karate?50:60);
    opening=karate?98:0;
    round_number++;
    for(int i=0;i<3;i++){
        points[i]=0;
        int wins=fighters[i].wins;
        fighters[i]=(Fighter){.x=karate?(i==0?78:i==1?303:420):110+i*130,.facing=i==2?-1:1,.health=100,.wins=wins};
    }
    if(karate)lineup();
    winner=-1;
}
API(reset) void reset(void){
    opening=briefing=period=0;
    phase=INTRO;
    frames=round_number=previous=bonus=0;
    seed=53;
    for(int i=0;i<3;i++)fighters[i].wins=0;
}
static int nearest(int i){
    int best=-1;
    for(int j=0;j<3;j++){
        if(j==i||fighters[j].health<=0)continue;
        if(best<0||distance(fighters[j].x-fighters[i].x)<distance(fighters[best].x-fighters[i].x))best=j;
    }
    return best;
}
static void update(int i,int keys,int difficulty){
    Fighter *f=&fighters[i];
    int target=nearest(i);
    if(f->health<=0||target<0)return;
    int delta=fighters[target].x-f->x;
    if(f->height||f->velocity){
        f->height+=f->velocity--;
        if(f->height<=0)f->height=f->velocity=0;
    }
    f->guard=0;
    if(f->stun){f->stun--;return;}
    if(f->timer){
        f->timer--;
        if(!f->timer)f->move=0;
        return;
    }
    f->facing=delta<0?-1:1;
    if(i){
        keys=0;
        if(distance(delta)>(karate?50:37)){
            if(frames%4<=difficulty)keys=delta<0?LEFT:RIGHT;
        }else if(random100()<(karate?1+difficulty*2:3+difficulty*3))keys=random100()<50?KICK:PUNCH;
        else if(fighters[target].timer&&random100()<25*difficulty)keys=GUARD;
    }
    if((keys&GUARD)&&!f->height){f->guard=1;return;}
    if(keys&(PUNCH|KICK)){
        f->move=(keys&KICK)?2:1;
        f->timer=f->move==2?32:19;
        return;
    }
    if((keys&JUMP)&&!f->height)f->velocity=10;
    f->x=clamp(f->x+2*(!!(keys&RIGHT)-!!(keys&LEFT)),20,460);
}
static void fight(int keys,int difficulty){
    for(int i=0;i<3;i++)update(i,keys,difficulty);
    for(int i=0;i<3;i++){
        Fighter *f=&fighters[i];
        if(!f->health||!f->move||f->timer!=(f->move==2?22:14))continue;
        for(int j=0;j<3;j++){
            Fighter *t=&fighters[j];
            int gap=(t->x-f->x)*f->facing;
            if(!t->health||i==j||gap<0||gap>(karate?(f->move==2?76:57):(f->move==2?49:37))||distance(t->height-f->height)>20)continue;
            int blocked=t->guard&&t->facing==-f->facing;
            if(karate){
                event=blocked?2:f->move==2?7:1;
                if(!blocked)points[i]+=f->move;
            }else t->health=clamp(t->health-(blocked?2:f->move==2?18:11),0,100);
            t->stun=blocked?3:karate?32:12;
            t->move=t->timer=0;
            t->x=clamp(t->x+f->facing*(blocked?5:karate?38:17),20,460);
        }
    }
    int alive=0, best=0;
    for(int i=0;i<3;i++){
        alive+=fighters[i].health>0;
        int value=karate?points[i]:fighters[i].health;
        if(value>best){best=value;winner=i;}
        else if(value==best)winner=-1;
    }
    if(alive<=1||!frames||(karate&&best>=6)){
        if(winner>=0)fighters[winner].wins++;
        phase=RESULT;
        frames=150;
    }
}
static void wave_reset(void);
static void wave_step(void);
static int arena_fields;
API(step) void step(int keys,int seconds,int difficulty){
    if(karate && phase!=INTRO){
        arena_fields++;
        if(arena_fields>=9 && (arena_fields&1))wave_step();
    }
    event=period=0;
    if(karate && phase==FIGHT){
        clock8=(clock8+1)&255;
        for(int i=0;i<3;i++)if(actor[i].down)actor[i].down--;
        if(cue_delay&&!--cue_delay){event=cue_id;if(cue_id!=12 && cue_id!=6 && cue_id!=10 && cue_id!=1 && cue_id!=7)sound_pitch();}
    }
    int pressed=keys&~previous;
    previous=keys;
    if(phase==INTRO||phase==CREDITS){
        frames++;
        if(karate && phase==CREDITS){
            exhibition(difficulty);
            if(frames>=1200)reset();
        }
        if(pressed&(PUNCH|KICK)){
            reset();previous=keys;if(karate){wave_reset();arena_fields=0;}begin_round(seconds);
        }
        return;
    }
    if(phase==FIGHT && opening){
        opening--;
        if(opening<=90 && opening%5==0){
            if(opening==20){
                clock8=73;
                for(int i=0;i<3;i++){sequence(i,0);actor[i].cursor=starts[1];actor[i].pose=0;}
            }else if(opening>20){
                for(int i=0;i<3;i++)advance(i,0,difficulty);
            }else spar(keys,difficulty);
        }
        if(opening==90){event=4;period=364;}
        if(event==6 && !period)sound_pitch();

        return;
    }
    if(karate && phase==BONUS && briefing){
        briefing--;
        if(pressed&(PUNCH|KICK))briefing=0;
        return;
    }
    frames--;
    if(phase==FIGHT && karate){
        if(++cadence==5){
            cadence=0;
            if(impact_delay)impact_delay=2;
            else spar(keys,difficulty);
        }else if(impact_delay==2){
            impact_delay=0;
            spar(keys,difficulty);
        }
        if(event && !period)sound_pitch();
        if(!frames){
            winner=-1;
            for(int i=0;i<3;i++)
                if(points[i]>points[(i+1)%3] && points[i]>points[(i+2)%3])winner=i;
            if(winner>=0)fighters[winner].wins++;
            announce();
        }
    }
    else if(phase==FIGHT)fight(keys,difficulty);
    else if(phase==RESULT && karate && frames>615)finish_exchange(difficulty);
    else if(phase==RESULT&&!frames){
        if(karate?match_over():round_number==3){phase=CREDITS;return;}
        if(karate){clear_objects();bonus_start();}
        phase=BONUS;frames=karate&&round_number==2?840:480;ball=0;lane=1;
        object_x=240;action=0;
    }else if(phase==BONUS){
        if(karate){
            bonus_tick(keys,difficulty);
            if(!frames)begin_round(seconds);
            return;
        }
        if(pressed&LEFT)lane=clamp(lane-1,0,2);
        if(pressed&RIGHT)lane=clamp(lane+1,0,2);
        if(frames%60==59)ball=random100()%3;
        if(frames%60==5&&ball==lane)bonus++;
        if(!frames)begin_round(seconds);
    }
}
API(practice) void practice(int mode){
    reset();
    round_number=mode==2?2:1;
    if(karate){wave_reset();arena_fields=8;ai_reset();score[0]=result_time=0;clear_objects();bonus_start();}
    phase=BONUS;
    frames=karate&&round_number==2?840:480;
    lane=1;
    object_x=240;
    action=0;
}

// IK+ PAL active area measured against the A500 replay. Sample the centre
// of each doubled pixel, matching the lab's nearest-neighbour conversion.
static unsigned pal[720*568], active[320*200];
API(pal_buffer) unsigned *pal_buffer(void){return pal;}
API(pal_frame) unsigned *pal_frame(void){
    for(int y=0;y<200;y++)
        for(int x=0;x<320;x++)
            active[320*y+x]=pal[(53+y*2)*720+43+x*2];
    return active;
}

API(font_address) const unsigned char *font_address(int small){
    return small?small_font:hud_font;
}

// $18c7e and $191a0. One update per two PAL fields, phase rates
// change when the low byte of the update counter wraps.
static unsigned char waves[21],rates[21],reflection[21];
static int wave_count;
static void wave_reset(void){
    wave_count=0;
    for(int y=0;y<21;y++){waves[y]=wave_start[y];rates[y]=31;reflection[y]=0;}
}
static void wave_step(void){
    wave_count++;
    for(int y=0;y<21;y++){
        waves[y]=(waves[y]+rates[y])&31;
        reflection[y]=wave_scale[12*y+wave_curve[waves[y]]];
        if(!(wave_count&255))
            waves[y]=(waves[y]+wave_delta[((y&3)+(wave_count>>12))&15])&31;
    }
}
API(wave_row) int wave_row(int y){return reflection[y];}
API(wave_data) const unsigned char *wave_data(void){return wave_bits;}
