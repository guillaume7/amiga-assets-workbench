// $786a uses word arithmetic but updates only the low byte of D0
// during the two indexed reads. The high counter byte survives both.
static unsigned short counter,ra,rb,rc;
static int clock8;
API(ik_seed) void ik_seed(int index,int a,int b,int c){
    counter=index;ra=a;rb=b;rc=c;
}
API(ik_random) unsigned ik_random(int clock){
    counter++;ra+=433;rb+=571;rc+=691;
    unsigned n=counter&8191;
    unsigned v=(counter&0xff00)|((noise_bytes[n]+clock)&255);
    unsigned mix=(v^noise_bytes[100+(v&8191)])-(counter>>8);
    v=(v&0xff00)|(mix&255);
    return ((v*ra+rb)^rc)&65535;
}
static int draw8(void){return ik_random(clock8)&255;}
static int pick(int count){
    for(int k=0;k<256;k++){
        int n=draw8()&15;
        if(n<count)return n;
    }
    return 0;
}
static int idle[3];
static void ai_reset(void){
    ik_seed(0,0x1b5b,0xb0c9,0xeff1);
    clock8=0;
    for(int i=0;i<3;i++)idle[i]=29;
    // Initialisation, bow and opening sound consume the first eleven calls.
    for(int i=0;i<11;i++)ik_random(i<3?2:i<8?4:5);
}
// $6f42 and $7024. The one-player opening targets white while active.
// Negative return preserves the current sequence.
static int decide(int i,int difficulty){
    Fighter *f=&fighters[i];
    int last=actor[i].cursor;
    if(f->move && (!last || !(flags[last-1]&16)))return -1;
    int j=phase==CREDITS?3-i:ai_target[i];
    if(phase!=CREDITS&&(actor[j].down||actor[j].wait))j=ai_target[6+i];
    int dx=centre(i)-centre(j);
    int relation=4*(dx>=0)+2*(f->facing<0)+(fighters[j].facing<0);
    int gap=distance(dx)/8;
    int level=difficulty==3?2:0;
    int other=fighters[j].move;
    int threat=actor[j].cursor && (flags[actor[j].cursor-1]&64) && actor[j].hold<4;
    if(threat && gap<9 && other<36 && ai_threat[other]<2){
        int choice=-1;
        if(other==5||other==6||other==2){
            int r=draw8();
            if(r>=ai_chance[level])choice=r&3;
        }
        if(choice<0){
            int r=draw8();
            if(r>=ai_chance[6+level])choice=r&7;
        }
        if(choice>=0){
            int side=relation<4?relation:(relation&3)^3;
            return ai_counter[(side*2+ai_threat[other])*8+choice];
        }
    }
    if((threat||idle[i]<48) && draw8()<ai_chance[12+level]+(difficulty==1?12:0))return -1;
    if(actor[j].down||actor[j].wait)return ai_down[pick(12)];
    if(ai_behind[relation]){
        int n=pick(12);
        return gap>=12?ai_turn_far[n]:gap<8?ai_turn_near[n]:14;
    }
    if(gap>=10)return ai_far[pick(12)];
    return ai_close[ai_range[gap]+pick(ai_chance[18+level])];
}
static int period;
API(effect_period) int effect_period(void){return period;}
static void sound_pitch(void){
    // $16b4 runs twice for the two sets of Paula channel writes.
    for(int i=0;i<2;i++){
        int coarse=draw8()&63;
        period=314+coarse+(draw8()&15);
    }
}
API(rng_index) int rng_index(void){return counter;}
