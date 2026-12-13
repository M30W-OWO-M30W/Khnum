import {gardens} from './overgrowth';
import {Masonry, type P} from './stone';

const tau=Math.PI*2;
const slate=[0x566472,0x798185,0x8c8e89,0x939499,0x75767a,0x68747c,0x7c8188,0x8e8f82];
const brass=0xd5a55e;
const dark=0x34404b;
const iron=0x485057;
const limestone=0xb9b8ab;

export function buildCloister(fixed:Masonry,gate:Masonry,arcade:Masonry,rand:()=>number,low:boolean){
  let m=fixed;
  const stone=()=>slate[Math.floor(rand()*slate.length)];
  const sides=low?8:12;
  const plinth=(x:number,z:number,y:number,d:number)=>{
    m.block(stone(),x,y,z,d,.12,d,.015,.04,.72);
    m.block(limestone,x,y+.116,z,d*.92,.068,d*.92,0,.035);
    m.turn(stone(),x,y+.18,z,[[d*.46,0],[d*.46,.068],[d*.385,.11],[d*.36,.163]],8,tau/16);
  };
  const ivy=(x:number,y:number,z:number,h:number)=>{
    const base=x;
    const rows=low?6:9;
    for(let i=0;i<rows;i++){
      const a=i/rows,step=y-a*h;
      x=base+Math.sin(a*8)*.035*h;
      const size=rand()*.04+.032;
      const end=x+(i%2?.9:-.9)*size;
      m.face(rand()<.4?0x768250:0x3e664f,[x,step,z],[end,step+size*.2,z+.03],[end,step-size*1.42,z+.02],[x,step-size*.8,z+.015]);
    }
  };
  const chip=(x:number,y:number,z:number,size:number,c=stone())=>{
    const a=rand()*tau;
    const h=size*(.24+rand()*.44),depth=size*(.38+rand()*.42);
    const count=low?5:7;
    const rim=(i:number):P=>{
      const A=tau*i/count,dx=Math.sin(A)*size*.56,dz=Math.cos(A)*depth*.57;
      return [x+Math.cos(a)*dx-Math.sin(a)*dz,y+h*(.78+.3*Math.sin(A*2+.71)),z+Math.sin(a)*dx+Math.cos(a)*dz];
    };
    for(let i=0;i<count;i++){
      const u=rim(i),v=rim(i+1);
      m.face(c,[x,y+.94*h,z],u,v,undefined,.81);
      m.face(c,u,v,[x+(v[0]-x)*1.13,y,z+(v[2]-z)*1.13],[x+(u[0]-x)*1.13,y,z+(u[2]-z)*1.13],.68);
    }
    if(y<-.462&&y+h>-.462)m.waterContacts.push([x,z,size,depth]);
  };
  // Repeated buttresses at the water's edge are outside the playable cells.
  for(let s=0;s<2;s++){
    const sign=s?1:-1;
    for(let i=0;i<9;i++){
      const z=3+sign*3.61;
      m.block(stone(),i,-.68,z,.984,.58,.39,0,.032);
      if((!s || i<2 || i>6) && rand()>.09)
        m.block(stone(),i,-.14,z,.98,.146,.224,0,.03);
    }
    for(let i=0;i<7;i++){
      m.block(stone(),4+sign*4.62,-.7,i,.38,.62,.976);
      m.block(stone(),4+sign*4.62,-.11,i,.24,.148,.97);
      if(i%2===0) m.block(stone(),4+sign*4.87,-.69,i,.42,.53,.65);
    }
    for(const z of [0,2.62,3.48,6]){
      const x=4+sign*4.91;
      m.block(stone(),x,-.24,z,.49,.36,.64,rand()*.09);
      m.block(stone(),x,.105,z,.59,.067,.67,rand()*.065);
      if(z===0||z===6)m.turn(stone(),x,.157,z,[[.235,0],[.2,.091],[.126,.128],[.12,.21]],8);
    }
    for(let i=0;i<27;i++) {
      const z=rand()*6.7-.31,x=4+sign*(4.55+rand()*.54);
      chip(x,.02,z,.037+rand()**2*.19,rand()<.4?stone():0x4d694d);
    }
    for(let i=0;i<29;i++){
      const x=4+sign*(5.2+rand()**1.6*2.3);
      const z=rand()*11-2;
      chip(x,-.65,z,.16+rand()**2*.7);
    }
  }
  // A partially submerged processional stair, with staggered broken edges.
  for(let i=0;i<5;i++){
    for(let j=0;j<5;j++){
      if(i>1&&(j===0||j===4)&&rand()<.5) continue;
      const x=j+2+rand()*.056,z=6.726+i*.275+rand()*.055;
      const y=-.109*i-.078-rand()**4*.055;
      m.block(stone(),x,y-.31,z,.96,.31,.365,rand()*.057,.032);
      if(i%2===0)m.block(0xb8a785,x,y-.053,z+.166,.894,.031,.034,0,.012);
    }
  }
  // Tall rear piers consist of clustered engaged shafts and carved horizontal courses.
  const column=(x:number,z:number,h:number)=>{
    plinth(x,z,-.04,.86);
    const h0=.31;
    m.turn(dark,x,h0,z,[[.232,0],[.232,h-h0]],sides);
    for(let j=0;j<(low?6:9);j++){
      const a=j*tau/(low?6:9),X=x+Math.sin(a)*.213,Z=z+Math.cos(a)*.213;
      m.rod(stone(),[X,h0,Z],[X,h,Z],.069,.059,low?4:6);
    }
    for(const height of [.43,h-.23]) {
      m.turn(limestone,x,height,z,[[.245,0],[.3,.055],[.29,.097],[.246,.132]],sides);
      m.turn(brass,x,height+.055,z,[[.307,0],[.307,.031]],sides);
    }
    m.turn(stone(),x,h-.141,z,[[.253,0],[.29,.07],[.34,.13],[.325,.176]],sides);
    m.block(limestone,x,h,z,.71,.087,.71);
    for(let i=0;i<3;i++)ivy(x+(rand()-.5)*.51,h+.096,z+.348,rand()*.9+.21);
  };

  // Gothic arches use separate voussoirs with a fluted inner border.
  const arch=(cx:number,z:number,base:number,span:number,rise:number,missing:number,depth=.33)=>{
    const segments=low?6:9;
    const start=Math.atan2(1,0);
    for(const s of [-1,1]){
      const point=(a:number,t:number,Z:number):P=>{
        const u=a*1.277;
        return [cx+s*((span/2)*((Math.cos(u)-.2896)/.7104)+Math.cos(u)*t),
          base+rise*Math.sin(u)/.9572+Math.sin(u)*t,Z];
      };
      for(let i=0;i<segments;i++){
        if(missing&&i>segments*(s===missing?.24:.58))continue;
        const u=i/segments, v=(i+.956)/segments;
        const c=stone(), width=.216+rand()*.047;
        const a=z+depth/2,b=z-depth/2;
        m.face(c,point(u,0,a),point(v,0,a),point(v,width,a),point(u,width,a));
        m.face(dark,point(u,0,b),point(v,0,b),point(v,width,b),point(u,width,b));
        m.face(c,point(u,width,b),point(v,width,b),point(v,width,a),point(u,width,a));
        m.face(c,point(u,0,b),point(v,0,b),point(v,0,a),point(u,0,a),.53);
        m.face(c,point(u,0,b),point(u,width,b),point(u,width,a),point(u,0,a),.64);
        m.face(c,point(v,0,b),point(v,width,b),point(v,width,a),point(v,0,a),.78);
        m.rod(limestone,point(u,.025,a),point((i+1)/segments,.025,a),.049,.049,5);
        m.rod(stone(),point(u,.211,a),point((i+1)/segments,.211,a),.033,.033,4);
        if(!missing)m.rod(brass,point(u,-.042,a),point((i+1)/segments,-.042,a),.012,.012,4);
      }
    }
    if(!missing) {
      m.block(limestone,cx,base+rise-.061,z,.165,.31,depth+.106,0,.032);
      m.turn(stone(),cx,base+rise+.231,z,[[.12,0],[.089,.15],[.02,.42]],6,start);
    }
  };

  const rear=-1.13;
  for(let i=-1;i<10;i++) {
    for(let j=0;j<(i>=3&&i<=5?2:1);j++){
      m.block(stone(),i,-.44+.36*j,rear,.99,.348,.7);
    }
  }
  m=arcade;
  for(const x of [-1.32,1.14,2.69,5.31,6.86,9.32]){
    const h=x<0||x>8?1.27:1.53;
    column(x,rear,h);
    const top=1.53+.14;
    if(x>=0&&x<=8){
      m.turn(stone(),x,top,rear,[[.278,0],[.21,.23],[.149,.36],[.135,.7],[.18,.75],[.18,.82],[.03,1.36]],8,tau/16);
      m.rod(brass,[x,top+1.28,rear],[x,top+1.51,rear],.055,0);
    }
  }
  arch(4,rear,1.602,2.58,1.49,0);
  // Support the illuminated rose with a recessed transom and paired lancet windows.
  for(let i=0;i<5;i++){
    const x=4+(i-2)*.458;
    m.block(stone(),x,-.146,rear-.19,.45,.677,.376);
    m.block(limestone,x,.501,rear-.17,.455,.077,.448);
  }
  for(const side of [-1,1]){
    m.rod(limestone,[4+side*.96,.48,-1.12],[4+side*.96,2.08,-1.12],.043,.038);
    for(let i=0;i<15;i++){
      const a=i*Math.PI/15,b=(i+1)*Math.PI/15;
      const r=1.034;
      const pt=(angle:number):P=>[4+side*Math.sin(angle)*r,1.46+Math.cos(angle)*r,-1.174];
      m.rod(0x7b8792,pt(a),pt(b),.07,.07,6);
      if(i%3===0)m.rod(brass,[...pt(a)],[pt(a)[0],pt(a)[1],-1.05],.056,.029,5);
    }
  }
  for(const sign of [-1,1]){
    arch(4+sign*2.085,rear,1.6,1.51,1.12,0);
    arch(4+sign*4.09,rear,1.51,2.4,1.44,sign===-1?1:0);
    const x=4+sign*2.12;
    m.rod(brass,[x-.55,1.97,rear+.21],[x+.55,1.97,rear+.21],.032);
    // Secondary arcades and distant silhouettes across the flooded nave.
    for(let i=0;i<4;i++){
      const X=4+sign*(2.68+i*1.83);
      const z=i%2===1?-4.14:-3.87;
      const height=1+rand()*1.23;
      m.turn(0x344557,X,-.73,z,[[.38,0],[.32,.7],[.24,.84],[.23,height+1],[.31,height+1.12]],8);
      arch(X+sign*.976,z,height+.29,1.85,1.3,i===1?sign:0,.28);
    }
  }
  m=fixed;
  // Low ruined pillars preserve sightlines across the occupied squares.
  for(const x of [2,6])for(const z of [2,4]){
    const h=x===z?.965:x===6&&z===4?.91:.69;
    plinth(x,z,.006,.723);
    m.turn(dark,x,.34,z,[[.244,0],[.228,h-.34]],sides);
    const count=low?7:10;
    for(let j=0;j<count;j++){
      const a=tau*j/count;
      const X=x+Math.cos(a)*.207,Z=z+Math.sin(a)*.207;
      const H=h+rand()*.085;
      m.rod(stone(),[X,.34,Z],[X,H,Z],.063,.054,5);
    }
    m.turn(brass,x,.411,z,[[.276,0],[.276,.037]],sides);
    m.turn(stone(),x,h-.045,z,[[.262,0],[.305,.06],[.277,.102]],sides);
    for(let i=0;i<8;i++){
      const size=rand()**1.8*.189+.04;
      chip(x+(rand()-.5)*.36,h+.052,z+(rand()-.5)*.325,size,i%3===0?0x64784a:stone());
    }
    for(let i=0;i<4;i++)ivy(x+(rand()-.5)*.264,h+.08,z+.285,.25+rand()*.276);
  }
  for(const x of [3,5]){
    for(let i=0;i<3;i++){
      const n=i%2===0?2:3;
      for(let j=0;j<n;j++)m.block(stone(),x-.5+(j+.5)/n,i*.165,1,.985/n,.164,.403,0,.018);
    }
    m.block(limestone,x,.492,1,.984,.078,.482);
    const sign=x<4?-1:1;
    for(const edge of [1,-1]){
      const X=x+edge*.381;
      m.block(stone(),X,0,1,.198,.634,.485);
      m.block(limestone,X,.624,1,.247,.078,.52);
      m.turn(brass,X,.7,1,[[.115,0],[.077,.051],[.065,.081],[.014,.241]],6);
    }
    const X=x+sign*.386;
    for(let i=0;i<3;i++)ivy(X+rand()*.17-.085,.665,1.27,.22+rand()*.3);
    // A thin reveal allows the open gate to slide clear of the doorway.
    m.block(iron,x,.04,1.219,.51,.04,.018,0,0);
    m.block(brass,x,.45,1.226,.676,.03,.019,0,0);
  }
  for(let i=-3;i<=3;i++){
    const X=4+i*.141,h=.851-.04*Math.abs(i);
    gate.rod(iron,[X,.012,1],[X,h,1],.035,.029,6);
    gate.turn(brass,X,h-.022,1,[[.045,0],[.053,.055],[.008,.172]],5);
  }
  for(const y of [.118,.531])gate.block(iron,4,y,1,1,.078,.102,0,.012);
  for(const s of [-1,1]){
    gate.rod(brass,[4,.148,1.055],[4+s*.37,.49,1.053],.024);
    gate.rod(brass,[4,.73,1.059],[4+s*.461,.61,1.059],.025);
  }
  gate.rod(brass,[4,.393,.95],[4,.393,1.095],.105,.117,8);
  // Isolated stone islands recede into the mist.
  for(const s of [-1,1])for(let i=0;i<6;i++){
    const x=4+s*(5.99+Math.sin(i*3.5+s)*.51+i*.14);
    const z=.02+i*1.655+Math.sin(i*4+s)*.42;
    const h=.14+.5*(1+Math.sin(i*5.98+s*2.47+3));
    const height=h*(i===3||i===0?1.18:.53);
    plinth(x,z,-.59,.94);
    m.turn(stone(),x,-.25,z,[[.38,0],[.38,.105],[.274,.176]],sides);
    const cuts=low?10:15,ring:P[]=[];
    const phase=rand()*tau;
    for(let k=0;k<cuts;k++){
      const a=tau*k/cuts;
      const top=height-.11+.12*Math.cos(a+phase)+rand()**2*.101;
      const r=.23+rand()*.025;
      ring.push([x+Math.cos(a)*r,top,z+Math.sin(a)*r]);
    }
    for(let k=0;k<cuts;k++){
      const p=ring[k],q=ring[(k+1)%cuts];
      const X=x+(p[0]-x)*1.13,Z=z+(p[2]-z)*1.13;
      m.face(stone(),[X,-.113,Z],p,q,[x+(q[0]-x)*1.13,-.113,z+(q[2]-z)*1.13],.76);
      m.face(stone(),[x,height-.13,z],p,q,undefined,.81);
      if(k%2===0&&height>.35)m.rod(0x5e797c,[X,-.11,Z],p,.031,.018,4);
    }
    if(height>.54){
      for(let k=0;k<4;k++)ivy(x+rand()*.25-.125,height-.11,z+.245,.282+rand()*.45);
      m.turn(0x5e7264,x,height*.28-.07,z,[[.268,0],[.275,.062],[.26,.084]],sides);
    }
  }
  gardens(m,arcade,rand,low);
}
