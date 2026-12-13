import * as T from "three";
export type P = [number,number,number];
const tau = Math.PI * 2;
const warm=(energy:number) => 1.35*(1-1/(1+energy*.84));

export const fires: P[] = [
  [-1,.75,1.1],[9,.75,1.1],[-1,.75,4.95],[9,.75,4.95],
  [1.5,.44,-.85],[6.5,.44,-.85],[2.5,.21,6.83],[5.5,.21,6.83],
];

// No shadow maps or per-torch lights. The static surfaces share one material. Their
// vertices carry a cool sky and rim, warm pools, and a darker band at the waterline.
export class Masonry {
  readonly waterContacts: [number,number,number,number][]=[];
  private positions:number[]=[];
  private uv:number[]=[];
  private colors:number[]=[];
  private indices:number[]=[];
  private ink=new T.Color();
  constructor(private readonly torches: P[]=fires) {}

  face(col:number, a:P,b:P,c:P,d?:P, intensity=1, selfLit=false) {
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    const u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
    let nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
    const length=Math.sqrt(nx*nx+ny*ny+nz*nz);
    if(length<1e-9)return;
    nx/=length;ny/=length;nz/=length;
    if(ny<-.04 || (Math.abs(ny)<.04&&nz<0)){nx=-nx;ny=-ny;nz=-nz;}
    const top=Math.max(0,ny);
    const key=Math.max(0,-nx*.49+top*.68-nz*.36);
    const n=this.positions.length/3;
    const tint=this.ink.setHex(col).multiplyScalar(1.95*intensity);
    const horizontal=top>.63;
    const across=Math.abs(nx)>Math.abs(nz);
    for(let i=0;i<(d?4:3);i++){
      const p=i===0?a:i===1?b:i===2?c:d!;
      const X=p[0],Y=p[1],Z=p[2];
      this.positions.push(X,Y,Z);
      this.uv.push((!horizontal&&across?Z:X)*.7,(horizontal?Z:Y)*.7);
      if(selfLit){
        this.colors.push(tint.r,tint.g,tint.b);continue;
      }
      const shore=Math.max(0,Math.min(1,(Y+.45)*1.88));
      const fade=1-.68*Math.min(1,Math.max(0,Math.abs(X-4)-4.87,-Z-1.48)*.51);
      const sky=fade*(.23+.77*shore)*(.355+top*.247+key*.865);
      let hot=0;
      for(let k=0;k<this.torches.length;k++){
        const f=this.torches[k],fy=f[1];
        const dx=f[0]-X,dy=fy-Y,dz=f[2]-Z;
        const dist=dx*dx+dy*dy+dz*dz;
        if(dist<5.76) hot+=(fy>.6?1.18:.49)*(1-dist/5.76)**2/(.26+dist);
      }
      this.colors.push(tint.r*sky*.51+warm(tint.r*hot),tint.g*sky*.81+warm(tint.g*hot)*.37,tint.b*sky*1.12+warm(tint.b*hot)*.061);
    }
    this.indices.push(n,n+1,n+2);
    if(d)this.indices.push(n,n+2,n+3);
  }

  private mantle(c:number,a:P[],b:P[],light=1){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      this.face(c,a[i],a[j],b[j],b[i],light);
    }
  }
  private lid(c:number,a:P[],light:number){
    for(let i=1;i<a.length-1;i++)this.face(c,a[0],a[i],a[i+1],undefined,light);
  }
  // Chipped dressed blocks. y denotes the lower face.
  block(c:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0,b=.038,light=1){
    if(y<-.462&&y+h>-.462)this.waterContacts.push([x,z,w,d]);
    const cs=Math.cos(angle),sn=Math.sin(angle);
    b=Math.min(b,d*.23,w*.23,h*.29);
    const hoop=(Y:number,inset:number):P[]=>{
      const r=w/2-inset,s=d/2-inset,t=b-inset*.4;
      const corners=b===0?[[-r,-s],[r,-s],[r,s],[-r,s]]:
        [[-r+t,-s],[r-t,-s],[r,-s+t],[r,s-t],[r-t,s],[-r+t,s],[-r,s-t],[-r,-s+t]];
      return corners.map(([u,v])=>[x+u*cs+v*sn,Y,z+v*cs-u*sn]);
    };
    const a=hoop(y,0),m=hoop(y+h-b*.6,0);
    this.mantle(c,a,m,light);
    if(b>0) {
      const top=hoop(y+h,b*.7);
      this.mantle(c,m,top,light*1.18);
      this.lid(c,top,light);
    }else this.lid(c,m,light);
  }

  // Radius, height, optional brightness per course for plinths, capitals and braziers.
  turn(c:number,x:number,y:number,z:number,profile:[number,number,number?][],sides=10,phase=0){
    if(y<-.462&&y+profile[profile.length-1][1]>-.462){
      const diameter=profile[0][0]*2;
      this.waterContacts.push([x,z,diameter,diameter]);
    }
    let prev:P[]=[];
    for(const [r,h,amt] of profile){
      const row=Array.from({length:sides},(_,k):P=>{
        const a=phase+tau*k/sides;
        return [x+r*Math.cos(a),y+h,z+r*Math.sin(a)];
      });
      if(prev.length)this.mantle(c,prev,row,amt);
      prev=row;
    }
    this.lid(c,prev,profile[profile.length-1][2]??1);
  }

  rod(c:number,a:P,b:P,r:number,t=r,n=5,light=1){
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
    const axis=new T.Vector3(dx,dy,dz).normalize();
    const e1=new T.Vector3(0,0,1);
    if(Math.abs(axis.z)>.9)e1.set(0,1,0);
    e1.cross(axis).normalize();
    const e2=e1.clone().cross(axis);
    const ring=(p:P,R:number)=>Array.from({length:n},(_,i):P=>{
      const A=Math.cos(tau*i/n)*R,B=Math.sin(tau*i/n)*R;
      return [p[0]+A*e1.x+B*e2.x,p[1]+A*e1.y+B*e2.y,p[2]+A*e1.z+B*e2.z];
    });
    const top=ring(b,t);this.mantle(c,ring(a,r),top,light);
    if(t>0)this.lid(c,top,light);
  }

  mesh(texture:T.Texture){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.indices);
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({map:texture,vertexColors:true,side:T.DoubleSide}));
    mesh.receiveShadow=false;
    return mesh;
  }
}
