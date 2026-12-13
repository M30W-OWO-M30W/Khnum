import * as T from 'three';
import {parchment, painted, wash} from './inlay';
import {Masonry, fires, type P} from './stone';

const tau=Math.PI*2;
export function windowAndBanners(scene:T.Group){
  const c=parchment(512,512);
  c.translate(256,256);
  c.fillStyle="#162631";c.beginPath();c.arc(0,0,254,0,tau);c.fill();
  const ring=(r:number,w:number,color:string)=>{
    c.lineWidth=w;c.strokeStyle=color;c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
  };
  const lead="#182535",gold="#cca76f",glass="#61c4d8";
  ring(237,27,"#566a73");ring(244,4,gold);ring(221,4,gold);
  for(let i=0;i<48;i++){
    c.rotate(tau/48);
    c.fillStyle=i%2?glass:gold;c.fillRect(-8,193,16,21);
  }
  ring(181,6,gold);
  for(let i=0;i<12;i++){
    c.rotate(tau/12);
    c.strokeStyle=lead;c.lineWidth=6;
    c.beginPath();c.moveTo(0,36);c.bezierCurveTo(-19,71,-59,141,0,179);
    c.bezierCurveTo(59,141,19,71,0,36);
    const l=c.createLinearGradient(0,36,0,175);
    l.addColorStop(0,"#d8ffff");l.addColorStop(.47,i%2?"#3888b5":"#60c0ca");l.addColorStop(1,"#23446c");
    c.fillStyle=l;c.fill();c.stroke();
    c.fillStyle=i%2?"#86ecd6":"#f7dc87";c.beginPath();c.arc(0,136,14,0,tau);c.fill();
    c.lineWidth=4;c.stroke();c.rotate(tau/24);
    c.beginPath();c.moveTo(-9,117);c.lineTo(0,92);c.lineTo(9,117);c.lineTo(0,157);
    c.fillStyle="#327084";c.fill();c.rotate(-tau/24);
  }
  ring(42,8,gold);ring(33,4,"#fffeba");
  wash(c,0,0,33,"#fffedd","#e8b557");wash(c,0,0,192,"#ceeefa59","#34c2c600");
  const rose=new T.Mesh(new T.PlaneGeometry(2.08,2.08),new T.MeshBasicMaterial({map:painted(c),alphaTest:.28,side:T.DoubleSide}));
  rose.position.set(4,1.46,-1.21);scene.add(rose);

  const halo=parchment(128,128);
  wash(halo,64,64,64,"#bffcff90","#76dbe882","#3acee344","#1ba1cf1f","#38d9cc00");
  const bloom=new T.Mesh(new T.PlaneGeometry(3.9,3.92),new T.MeshBasicMaterial({
    map:painted(halo),transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false,fog:false
  }));
  bloom.position.set(4,1.46,-.991);scene.add(bloom);
  const b=parchment(180,378);
  b.beginPath();b.moveTo(0,0);b.lineTo(180,0);b.lineTo(180,313);b.lineTo(90,378);b.lineTo(0,313);
  b.closePath(); b.clip();
  b.fillStyle="#811427";b.fillRect(0,0,180,378);
  for(const d of [6,13]){
    b.beginPath();b.moveTo(d,0);b.lineTo(d,313-d);b.lineTo(90,378-d);b.lineTo(180-d,313-d);b.lineTo(180-d,0);
    b.strokeStyle="#e0ac5f";b.lineWidth=d===6?4:2;b.stroke();
  }
  b.save();b.translate(90,148);
  b.strokeStyle="#d7a25f";b.lineWidth=4;
  b.beginPath();b.arc(0,0,39,0,tau);b.stroke();
  for(let i=0;i<16;i++){
    b.rotate(tau/16);b.beginPath();b.moveTo(-5,31);b.lineTo(0,i%2?46:62);b.lineTo(5,31);b.lineTo(0,13);
    b.fillStyle=i%2?"#ad6e47":"#f2bf64";b.fill();
  }
  b.beginPath();b.moveTo(-8,0);b.lineTo(0,-83);b.lineTo(8,0);b.lineTo(0,152);
  b.fillStyle="#ffe29e";b.fill();b.restore();
  for(let i=0;i<180;i++){
    b.fillStyle=`rgba(19,3,13,${.17+.15*Math.cos(i*.19)})`;b.fillRect(i,0,1,378);
  }
  const mat=new T.MeshBasicMaterial({map:painted(b),side:T.DoubleSide,alphaTest:.27});
  for(const s of [-1,1]){
    const g=new T.PlaneGeometry(.83,1.74,26,6),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i);
      p.setXYZ(i,x+.048*s*Math.sin((.87-y)*2.97),y,.024*Math.cos(x*38)+.02*Math.sin(y*4));
    }
    const flag=new T.Mesh(g,mat);flag.position.set(4+s*2.12,1.08,-.877);scene.add(flag);
  }
}

export function buildFire(scene:T.Scene,m:Masonry,rand:()=>number,low:boolean){
  const lights:[P,number][]=[];
  const brass=0xbc8142,black=0x392c28;
  for(const [x,y,z] of fires){
    if(y>.6){
      m.block(0x8c817a,x,-.68,z,.65,.79,.7);
      m.block(0xb2a08d,x,.08,z,.67,.111,.69);
      m.turn(black,x,.184,z,[[.197,0],[.197,.044],[.101,.094],[.093,.291],[.248,.433],[.264,.492]],8);
      m.turn(brass,x,.199,z,[[.159,0],[.146,.062]],8);
      m.turn(brass,x,.576,z,[[.235,0],[.248,.044]],10);
      m.turn(brass,x,.672,z,[[.279,0],[.28,.026]],12);
      for(let i=0;i<8;i++){
        const a=i*tau/8,A=Math.cos(a),B=Math.sin(a);
        m.rod(brass,[x+.181*A,.538,z+.181*B],[x+.314*A,.786,z+.314*B],.032,.01,4);
      }
      lights.push([[x,.704,z],.39]);
    }else{
      for(let i=-2;i<=2;i++){
        const X=x+.094*i,Z=z+.068*Math.sin(i*4),H=.09+rand()*.172;
        const Y=z<0?-.064:-.094;
        m.turn(0xf2ce97,X,Y,Z,[[.049,0],[.04,H]],6);
        lights.push([[X,Y+H,Z],.074+rand()*.032]);
      }
    }
  }
  for(const x of [3,5])for(let i=-1;i<=1;i++){
    const X=x+i*.106,H=.056+rand()*.097;
    m.turn(0xf2ce97,X,.572,.993,[[.039,0],[.034,H]],5);
    lights.push([[X,.572+H,.993],.073]);
  }

  // One instanced draw for the flame halos. The oscillation never changes the lighting
  // on the tactical figures, so their materials remain readable on a slower GPU.
  const c=parchment(128,128);
  wash(c,64,64,64,"#ff9a27b4","#ff7f2879","#ff5d1324","#ff531810","#ff460600");
  const glows=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:painted(c),transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false
  }),lights.length);
  glows.frustumCulled=false;glows.renderOrder=3;glows.material.forceSinglePass=true;scene.add(glows);
  const plume=new T.SphereGeometry(1,6,4),p=plume.attributes.position;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),r=.82-.39*y;
    p.setXYZ(i,p.getX(i)*r+.33*Math.sin(y*3.7),y,p.getZ(i)*r);
  }
  const balls=new T.InstancedMesh(plume,new T.MeshBasicMaterial(),lights.length*5);
  balls.frustumCulled=false;scene.add(balls);
  let j=0;
  const embers: P[]=[];
  for(const [[x,,z],size] of lights){
    const large=size>.3;
    for(let i=0;i<(large?5:1);i++){
      balls.setColorAt(j++,new T.Color(i===0?0xffe888:i===2?0xffa42c:0xf3490d));
    }
    if(large)for(let i=0;i<(low?7:18);i++)embers.push([x+.33*(rand()-.5),rand(),z+(rand()-.5)*.18]);
  }
  balls.count=j;
  const geo=new T.BufferGeometry();
  const sparks=new T.Float32BufferAttribute(embers.length*3,3);
  geo.setAttribute('position',sparks);
  const flecks=new T.Points(geo,new T.PointsMaterial({size:1.52,transparent:true,opacity:.88,color:0xffc66c,depthWrite:false}));
  flecks.frustumCulled=false;scene.add(flecks);
  const tmp=new T.Object3D();
  let last=-100;
  const orientation=new T.Quaternion(),toward=new T.Vector3();
  return(t:number,camera:T.Camera)=>{
    if(t>=last&&t-last<1/(low?12:24)&&orientation.equals(camera.quaternion))return;
    orientation.copy(camera.quaternion);
    toward.set(0,0,1).applyQuaternion(orientation);
    last=t;let id=0;
    for(let k=0;k<lights.length;k++){
      const [[x,y,z],size]=lights[k],big=size>.29;
      const a=t*7+k*3.34;
      const r=(big?4.61:3.91)*size*(1+.055*Math.sin(a)+.056*Math.sin(a*1.7));
      tmp.scale.set(r,r,1);tmp.quaternion.copy(orientation);
      tmp.position.set(x,y+size*.38,z).addScaledVector(toward,size*.52);tmp.updateMatrix();
      glows.setMatrixAt(k,tmp.matrix);
      for(let i=0;i<(big?5:1);i++){
        const A=a+i*2.1;
        const radius=size*(i===0?.296:.179);
        const h=size*(.40+Math.sin(A)*.08+.1*Math.cos(A*1.45)+(i===0?.12:.22));
        tmp.position.set(x+(i>0?Math.cos(i*1.39)*size*.306:0),y+h*.79,z+(i>0?-.063:.075));
        tmp.rotation.set(0,A,Math.sin(A)*.22);
        tmp.scale.set(radius,h,radius);tmp.updateMatrix();
        balls.setMatrixAt(id++,tmp.matrix);
      }
    }
    balls.instanceMatrix.needsUpdate=glows.instanceMatrix.needsUpdate=true;
    for(let k=0;k<embers.length;k++){
      const [x,a,z]=embers[k],v=(a+t*(.57+a*.27))%1;
      sparks.setXYZ(k,x+Math.sin(12*v+k)*.062,.86+v*.827,z-.061*v);
    }
    sparks.needsUpdate=true;
  };
}
