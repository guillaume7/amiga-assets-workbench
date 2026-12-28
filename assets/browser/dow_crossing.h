// Horizontal legs use a signed two-pixel scroll and 384 trigger increments.
typedef struct {int op,x,y,delay,index,hp;} Gun;
static Gun emplacements[22];
static int lateral,travel;
API(crossing) int crossing(int field){
    return field==0?lateral:field==1?travel:section;
}
API(guns_ptr) Gun *guns_ptr(void){return emplacements;}
static void clear_guns(void){for(int i=0;i<22;i++)emplacements[i].hp=0;}
static void place_gun(int op,int x,int y){
    int small=op>=240;
    for(int i=small?6:0;i<(small?22:6);i++)if(!emplacements[i].hp){
        emplacements[i]=(Gun){op,x-64,y,0,0,small?2:5};break;
    }
}
static void gunshot(int x,int y,int u,int v,int life){
    for(int j=END;j<END+30;j++)if(!pool[j].hp){
        pool[j]=(Entity){x*256,(camera+y)*256,u*256,v*256,1,life,1,-1};break;
    }
}
static void update_guns(void){
    static const int offsets[]={0,0x66,0xb8,0x15c,0x1ae};
    for(int i=0;i<22;i++){
        Gun *g=emplacements+i;
        if(!g->hp)continue;
        if(g->x< (i<6?-42:-26)||g->x>=202){g->hp=0;continue;}
        if(g->delay){g->delay--;continue;}
        if(g->op>=234&&g->op<=238){
            for(int z=0;z<16;z++){
                int k=offsets[g->op-234]+g->index*10;
                if(k+10>(int)sizeof(barrages)||word(barrages+k)==-1){g->index=0;break;}
                const unsigned char *t=barrages+k;
                gunshot(g->x+word(t),g->y+word(t+2),word(t+4),word(t+6),300);
                g->index++;g->delay=word(t+8);
                if(g->delay)break;
            }
        }else if(g->op==243||g->op==244){
            int down=g->op==243;
            gunshot(g->x+6,g->y+(down?16:0),0,down?3:-3,50);
            g->delay=rand16()&31;
        }else if(g->op==242&&absval(g->x+12-(pool->x>>8))<=30){
            gunshot(g->x,g->y+2,0,g->y>100?-8:8,200);
            if(++g->index==14){g->index=0;g->delay=rand16()&99;}
        }
    }
}
