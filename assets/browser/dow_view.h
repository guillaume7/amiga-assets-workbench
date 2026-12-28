// Interpolate in screen space, so every sprite shares the same camera
// interval. The 25 Hz simulation owns the endpoints, rendering is read-only.
static int previous[END][3],old_camera,old_section,scroll_x;
static int positions[2+2*END];
static void capture_view(void){
    old_camera=camera;old_section=section;scroll_x=0;
    for(int i=0;i<END;i++){
        previous[i][0]=pool[i].x;
        previous[i][1]=pool[i].y;
        previous[i][2]=pool[i].hp;
    }
}
// 8.8 coordinates: camera Y, lateral correction, then actor X and screen Y.
API(view) int *render_view(int fraction){
    int back=old_section==section?256-limit(fraction,0,256):0;
    positions[0]=camera*256+(old_camera-camera)*back;
    positions[1]=-scroll_x*back;
    for(int i=0;i<END;i++){
        int x=pool[i].x,y=pool[i].y;
        int ux=previous[i][0]-x,uy=previous[i][1]-y;
        if(previous[i][2]&&absval(ux)<=12*256&&absval(uy)<=12*256){
            x+=ux*back/256;y+=uy*back/256;
        }else x+=positions[1];
        positions[2+2*i]=x;positions[3+2*i]=y-positions[0];
    }
    return positions;
}
