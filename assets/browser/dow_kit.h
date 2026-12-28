// Player inventory. The original indexes 18 ownership bytes and 11 ammo words.
static int grenade_mode;
static int credits,owned[18],ammo[11],weapon,mission_id,dying,death_pose,shot_sample;
static int price(int i){return word(prices+4*i+2);}
static int spec(int i,int col){return word(weapon_specs+10*i+2*col);}
static int calibre(int i){return i==15?8:spec(i,4);}
static int active_pack(void){return weapon==8&&grenade_mode?9:calibre(weapon);}
API(grenade) int grenade(int on){return grenade_mode=weapon==8&&on;}
static int interval(int w,int alt){return w==8&&alt?28:w==17?2:2*limit(spec(w,2),1,12);}
API(kit) int kit(int field,int i){
    if(i<0||i>=29)return -1;
    switch(field){
        case 0:return credits;
        case 1:return weapon;
        case 2:return price(i);
        case 3:return i<18?owned[i]:ammo[i-18];
        case 4:return i<18?calibre(i):word(packs+2*(i-18));
        case 5:return dying?death_pose:-1;
        case 7:return weapon==8&&grenade_mode;
        case 6:return i?shot_sample:bullet_colors[7*mission_id+section];
        default:return bullet_colors[7*mission_id+section];
    }
}
API(clear_kit) void clear_kit(void){
    grenade_mode=0;credits=10000+word(rewards+4*mission_id+2)/2;weapon=-1;
    for(int i=0;i<18;i++)owned[i]=0;
    for(int i=0;i<11;i++)ammo[i]=0;
}
API(buy) int buy(int i){
    if(i<0||i>=29||price(i)<0)return 0;
    if(i<18)grenade_mode=0;
    if(i<18&&owned[i]){weapon=i;return 1;}
    if(credits<price(i))return 0;
    if(i<18){owned[i]=1;weapon=i;}
    else{
        if(ammo[i-18]>=9900)return 0;
        ammo[i-18]+=word(packs+2*(i-18));
    }
    credits-=price(i);return 1;
}
API(change_weapon) void change_weapon(void){
    for(int i=1;i<=18;i++){
        int next=(weapon+i)%18;
        if(owned[next]){weapon=next;grenade_mode=0;break;}
    }
}
static void prepare(int id){
    mission_id=limit(id,0,11);dying=0;clear_kit();
    // Paid quick start. Reset in the shop to choose a different loadout.
    buy(2);
    while(ammo[1]<1000&&buy(19)){}
}
static void fall(int dir){
    static const int joy[]={1,9,8,10,2,6,4,5};
    // $7e74 selects the blond sequence at $7ed2.
    dying=28+deaths[56+joy[dir]]+1;
    death_pose=walk_pose(dir,0)-40;events|=4;
}
static void death_step(void){
    int pose=deaths[dying-1];
    if(pose==255){
        dying=0;
        if(!--pool->hp)phase=2;
        else {hurt=160;pool->dir=pool->frame=pool->age=0;}
    }else{
        death_pose=pose;
        dying++;
    }
}
