/**
 * Small sculpting toolkit for the miniatures. Everything is authored in metres in
 * the bind pose, then batched by finish. All the parts share the GLB skeleton.
 */
import * as T from 'three'

export const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export type P = T.Vector3
export type Bone = number | [number,number,number]
export type Finish = 'plate'|'trim'|'cloth'|'light'
export type Paint = [Finish,number]
export const plate=(hex:number):Paint=>['plate',hex]
export const trim=(hex:number):Paint=>['trim',hex]
export const fabric=(hex:number):Paint=>['cloth',hex]
export const fire=(hex:number):Paint=>['light',hex]
const {sin,cos,PI}=Math
export const tau=2*PI

/** Shared, tileable micrograin. No network requests, no baked lighting. */
function grain(woven:boolean) {
  const n=256, data = new Uint8Array(n*n*4)
  let seed=87632
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    const weave=woven ? 22*sin(tau*x/4)*cos(tau*y/4) : 4*cos((x+2*y)*tau/32)
    const age=sin(tau*(x+2*y)/n)+.67*cos(tau*(5*x-6*y)/n)+.39*sin(tau*(9*x+13*y)/n)+.24*cos(tau*(36*x+29*y)/n)
    const stain=Math.max(0,age-.12)*(woven?38:48)
    const pits=seed/4294967296<.015?68:0
    const c=Math.min(255,Math.max(12,246+weave-stain-pits+65*(seed/4294967296-.5)))
    const verdigris=woven?0:Math.max(0,age-1.08)*94
    data.set([Math.max(0,c-verdigris),c,Math.min(255,c+verdigris*.51),255],4*(y*n+x))
  }
  if(!woven){
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    for(let i=0;i<92;i++){
      const a=random()*tau, x=random()*n, y=random()*n, len=4+random()*35
      for(let j=0;j<len;j++){
        const ix=(x+cos(a)*j+n)%n|0, iy=(y+sin(a)*j+n)%n|0
        const k=(ix+iy*n)*4
        const c=75+random()*72
        data.set([c*.8,c*.92,c,255],k)
      }
    }
  }
  const t=new T.DataTexture(data,n,n)
  t.magFilter=T.LinearFilter
  t.generateMipmaps=true
  t.minFilter=T.LinearMipmapLinearFilter
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.needsUpdate=true
  return t
}
const metal=grain(false)
const materials:Record<Finish,T.Material>={
  plate:new T.MeshStandardMaterial({vertexColors:true,map:metal,metalness:.41,roughness:.36,roughnessMap:metal,side:T.DoubleSide}),
  trim:new T.MeshStandardMaterial({vertexColors:true,map:metal,metalness:.48,roughness:.375,roughnessMap:metal,side:T.DoubleSide}),
  cloth:new T.MeshStandardMaterial({vertexColors:true,map:grain(true),roughness:.9,side:T.DoubleSide}),
  light:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide})
}

class Batch{
  points:number[]=[]
  indices:number[]=[]
  colours:number[]=[]
  joint:number[]=[]
  weight:number[]=[]
  uv:number[]=[]
  finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colours,3))
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(this.joint,4))
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(this.weight,4))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    // Bounds also cover the reach of the animation clips.
    g.boundingSphere=new T.Sphere(V(0,1,0),2.35)
    return g
  }
}
export type Suit=Array<{geometry:T.BufferGeometry,material:T.Material}>
type Shape=(u:number,v:number,i:number,j:number)=>P
type Tint=(u:number,v:number,i:number,j:number)=>number

export class Sculpt{
  batches:Record<Finish,Batch>={plate:new Batch(),trim:new Batch(),cloth:new Batch(),light:new Batch()}
  space=new T.Matrix4()

  local(matrix:T.Matrix4,draw:()=>void) {
    const old=this.space
    this.space=old.clone().multiply(matrix)
    draw()
    this.space=old
  }
  grid(b:Bone|((u:number,v:number)=>Bone),paint:Paint,n:number,m:number,sample:Shape,tint?:Tint,loop=false){
    const batch=this.batches[paint[0]],base=batch.points.length/3, count=loop?n:n+1
    const c=new T.Color(paint[1])
    for(let j=0;j<=m;j++) for(let i=0;i<count;i++) {
      const u=i/n,v=j/m,p=sample(u,v,i,j).applyMatrix4(this.space)
      batch.points.push(p.x,p.y,p.z)
      batch.uv.push((p.x+.43*p.z)*2.8,(p.y+.69*p.z)*2.8)
      const value=tint?tint(u,v,i,j):1
      const k=paint[0]==='light'?value:value*(.91+.09*sin(p.x*43+p.y*18+p.z*21)+.06*cos(63*p.y-13*p.x))
      batch.colours.push(c.r*k,c.g*k,c.b*k)
      const joint=typeof b==='function'?b(u,v):b
      if(typeof joint==='number'){
        batch.joint.push(joint,0,0,0)
        batch.weight.push(1,0,0,0)
      }else{
        batch.joint.push(joint[0],joint[1],0,0)
        batch.weight.push(1-joint[2],joint[2],0,0)
      }
      if(j>0&&i<n) {
        const a=base+(j-1)*count+i, next=a+1-(loop&&i===n-1?count:0)
        batch.indices.push(a,next,a+count,next,next+count,a+count)
      }
    }
  }

  /** Lathe with a variable profile ordered from the bottom up. */
  shell(b:Bone,paint:Paint,origin:P,levels:number[][],sides=16,mod?:(p:P,a:number,j:number)=>void){
    this.grid(b,paint,sides,levels.length-1,(u,_v,_i,j)=>{
      const a=tau*u,[y,x,z=x,shift=0]=levels[j],p=V(x*sin(a),y,z*cos(a)+shift)
      if(mod)mod(p,a,j)
      return p.add(origin)
    },(u,v,_i,j)=> (levels[j][4]??(.42+.69*v))*(.97+.03*cos(tau*3*u)),true)
  }
  gem(b:Bone,paint:Paint,at:P,rx:number,ry=rx,rz=rx,n=8){
    this.shell(b,paint,at,[[ -ry,.0001,.0001],[-ry*.42,rx*.89,rz*.89],[ry*.26,rx,rz],[ry*.77,rx*.64,rz*.64],[ry,.0001,.0001]],n)
  }
  /** Pointed leaf with a raised central ridge, facing the local +Z. */
  leaf(b:Bone,paint:Paint,tail:P,tip:P,width:number,bulge:number,lean=0,front=V(0,0,1)){
    const d=tip.clone().sub(tail)
    const w=d.clone().cross(front).normalize()
    const z=w.clone().cross(d).normalize()
    this.grid(b,paint,4,5,(u,v,_i,j)=>{
      const r=[.08,.84,1,.83,.45,.015][j]
      return tail.clone().addScaledVector(d,v).addScaledVector(w,width*(2*u-1)*r+lean*sin(PI*v))
        .addScaledVector(z,bulge*(1-Math.abs(2*u-1))*r)
    },(u,v)=> (.47+.65*v)*(u===.5?1.42:u>.5?.86:1.06))
  }
  line(b:Bone,paint:Paint,path:P[],radius:number|number[],sides=5){
    let axis=V(0,0,1)
    const curves=path.map((p,i)=>{
      const dir=path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]).normalize()
      if(Math.abs(dir.dot(axis))>.98)axis=V(1,0,0)
      const x=dir.clone().cross(axis).normalize(),z=x.clone().cross(dir)
      axis=z
      return {x,z,p,r:typeof radius==='number'?radius:radius[i]}
    })
    this.grid(b,paint,sides,path.length-1,(u,_v,_i,j)=>{
      const {x,z,p,r}=curves[j]
      return p.clone().addScaledVector(x,sin(tau*u)*r).addScaledVector(z,cos(tau*u)*r)
    },u=>.96+.09*cos(tau*u),true)
  }
  axis(start:P,end:P,draw:(length:number)=>void){
    const d=end.clone().sub(start)
    const y=d.clone().normalize(),x=y.clone().cross(V(0,0,1)).normalize(),z=x.clone().cross(y)
    this.local(new T.Matrix4().makeBasis(x,y,z).setPosition(start),()=>draw(d.length()))
  }
  done():Suit {
    return (Object.keys(this.batches) as Finish[]).filter(f=>this.batches[f].points.length)
      .map(f=>({geometry:this.batches[f].finish(),material:materials[f]}))
  }
}
