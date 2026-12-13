import { Masonry, type P } from "./stone";
const tau=Math.PI*2;
const leaves=[0x6b8558,0x7b8c52,0x8c854c,0x39614b,0x3b6954,0x527250];
export function gardens(fixed:Masonry,arcade:Masonry,rand:()=>number,low:boolean){
  let m=fixed;
  const leaf=()=>leaves[Math.floor(rand()*leaves.length)];
  // The green fringe breaks the right angles and symmetry without filling play cells.
  function tuft(x:number,y:number,z:number,r:number,flower=false){
    const count=low?9:15;
    for(let i=0;i<count;i++){
      const a=tau*i/count+rand()*.42;
      const dx=Math.cos(a),dz=Math.sin(a);
      const w=r*(rand()*.128+.046),length=r*(.47+.69*rand());
      const height=r*(.3+rand()*.85);
      const p:P=[x,y,z],q:P=[x+dx*length,y+height*.65,z+dz*length];
      const left:P=[x+dx*length*.48-dz*w,y+height*.71,z+dz*length*.48+dx*w];
      const right:P=[x+dx*length*.48+dz*w,y+height*.71,z+dz*length*.48-dx*w];
      const mid:P=[x+dx*length*.435,y+height*.812,z+dz*length*.435];
      const col=leaf();
      m.face(col,p,left,q,mid,1.56);
      m.face(col,p,right,q,mid,.79);
    }
    if(flower)for(let i=0;i<3;i++){
      const X=x+(rand()-.5)*r,Y=y+(.52+rand()*.74)*r,Z=z+(rand()-.5)*r;
      const tint=rand()<.5?0x9b3945:0xc09c68;
      for(let s=0;s<5;s++){
        const a=s*tau/5,dx=Math.cos(a),dz=Math.sin(a);
        m.face(tint,[X,Y-.026,Z],[X+.042*dx,Y,Z+.042*dz],[X+.016*dx-.026*dz,Y+.034,Z+.016*dz+.026*dx],undefined,1.266);
      }
    }
  }

  function creeper(x:number,y:number,z:number,length:number,drift:number,n:number){
    let prev:P=[x,y,z];
    for(let i=0;i<n;i++){
      const frac=(i+1)/n;
      const x0=x+Math.sin(frac*9)*.04+frac*drift;
      const y0=y-frac*length;
      const z0=z+Math.sin(frac*11)*.033;
      const r=(.051+.04*rand())*(1-frac*.54);
      const s=i%2?-1:1;
      m.face(0x2b453d,prev,[prev[0]+.011,prev[1],prev[2]],[x0+.012,y0,z0],[x0,y0,z0]);
      const a:P=[x0,y0,z0],b:P=[x0+r*s*.67,y0+r*.14,z0+.04],c:P=[x0+r*s*1.23,y0-r*1.3,z0+.033];
      const col=leaf();
      m.face(col,a,b,c,[x0+r*s*.46,y0-r*.6,z0+.052],1.5);
      m.face(col,a,[x0-r*s*.26,y0-r*.73,z0+.034],c,undefined,1.09);
      prev=a;
    }
  }

  function drape(x:number,X:number,y:number,z:number,depth:number,iron=false){
    let p:P=[x,y,z];
    for(let i=1;i<=16;i++){
      const u=i/16;
      const q:P=[x+(X-x)*u,y-depth*4*u*(1-u),z+Math.sin(u*3.34)*.04];
      if(iron){
        m.rod(0x755e48,p,q,.013,.013,4);
        if(i%2===0)m.rod(0xb48854,[q[0],q[1]+.034,q[2]],[q[0],q[1]-.034,q[2]],.025,.011,4);
      }else{
        m.face(0x4a6440,p,[p[0],p[1]-.021,p[2]],[q[0],q[1]-.021,q[2]],q);
        if(rand()<.78) creeper(...q,.081+rand()*.368,(rand()-.5)*.17,low?3:6);
      }
      p=q;
    }
  }
  for(const s of [-1,1]){
    const near=4+s*4.91;
    for(const z of [0,2.62,3.48,6]){
      const x=near+rand()*.077;
      tuft(x,.164,z,.217+rand()*.087,z===6||z===0);
      for(let i=0;i<4;i++){
        const X=x+(rand()-.5)*.38;
        creeper(X,.16,z+.331,.18+rand()*.436,(rand()-.5)*.32,low?5:9);
      }
    }
    for(const z of [.28,1.74,2.05,3.94,5.64]){
      const x=4+s*(4.57+rand()*.083);
      tuft(x,.018,z,rand()*.181+.093);
    }
    const first=4+s*4.996;
    for(const z of [.12,2.77,3.47,5.93]){
      for(let j=0;j<3;j++) {
        const Z=z+(rand()-.5)*.47;
        tuft(first+s*(.219+rand()*.22),-.483,Z,.191+rand()*.29);
      }
    }
    for(const x of [4+s*4,4+s*3,4+s*2.274]){
      const z=6.6+(rand()-.5)*.145;
      tuft(x,-.031,z,rand()*.154+.089,x===4+s*4);
      for(let i=0;i<3;i++)creeper(x+(rand()-.5)*.32,-.037,6.827,.18+rand()*.325,(rand()-.5)*.18,low?5:8);
    }
    m=arcade;
    for(const x of [4+s*5.32,4+s*2.86,4+s*1.31]){
      const y=Math.abs(4-x)>4?1.363:1.627;
      tuft(x,y,-.965,.334+rand()*.1,true);
      for(let i=0;i<5;i++){
        const X=x+(rand()-.5)*.54;
        creeper(X,y,-.745,.22+rand()**2*.835,(rand()-.5)*.173,low?7:13);
      }
    }
    for(const x of [4+s*4.31,4+s*3.57,4+s*3.256]){
      tuft(x,-.12,-.794,.195+rand()*.16);
    }
    drape(4+s*5.32,4+s*2.86,1.27,-.815,s===1?.58:.4,true);
    drape(4+s*5.32,4+s*2.86,1.41,-.812,s===1?.56:.68);
    m=fixed;
    const X=4+s*2;
    for(const z of [2,4]){
      tuft(X+s*.24,.119,z+.216,.111);
      const top=(X===z||X===6&&z===4)?.97:.735;
      tuft(X+s*.125,top,z-.064,.116,s>0);
      for(let i=0;i<3;i++)creeper(X+(rand()-.5)*.294,top+.024,z+.278,.16+rand()*.26,(rand()-.5)*.21,5);
    }
    for(let i=0;i<(low?4:8);i++){
      const x=4+s*(5.55+rand()*2.16),z=rand()*9;
      // Tiny patinated lily clusters catch the moon in the shallow water.
      for(let j=0;j<6;j++){
        const r=rand()*.079+.024,A=rand()*tau;
        const a=x+(rand()-.5)*.526,b=z+(rand()-.5)*.335,y=-.455+rand()*.007;
        const tint=leaf();
        for(let k=0;k<6;k++){
          const u=A+tau*k/7,v=u+tau/7;
          m.face(tint,[a,y+.016,b],[a+Math.cos(u)*r,y,b+Math.sin(u)*r],[a+Math.cos(v)*r,y,b+Math.sin(v)*r],undefined,.55,true);
        }
      }
    }
  }
}
