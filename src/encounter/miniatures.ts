/**
 * The reliquary guard. New, hand-authored suits fitted to Khnum's bandit rig.
 * Coordinates are the rest-pose metres of Bandit.table.glb, facing +Z.
 */
import * as T from 'three'
import { V, Sculpt, plate, trim, fabric, fire, tau, type Suit, type P, type Paint } from './art/metalwork'

export type Role = 'knight'|'ranger'|'guard'|'warden'
const {sin,cos,PI,abs,max,pow}=Math
const cache=new Map<Role,Suit>()
const palettes={
  knight:[0xe8ddbc,0xffbf54,0x087578,0x54f8ec,0xffefc6,0x153545],
  ranger:[0x633618,0xc78231,0x00615f,0xc1ffba,0x62ac8a,0x122226],
  guard: [0x761722,0xd19150,0x460f18,0xff8731,0xb64d36,0x261729],
  warden:[0x302736,0xa57348,0x591329,0xff3b06,0x86452b,0x190f1b]
}
function build(role:Role,skeleton:T.Skeleton) {
  const art=new Sculpt()
  const ranger=role==='ranger',knight=role==='knight',boss=role==='warden',guard=role==='guard'
  const [enamel,filigree,dye,lumen,highlight,ink]=palettes[role]
  const armour=ranger?fabric(enamel):plate(enamel),gold=trim(filigree),cloth=fabric(dye),glow=fire(lumen)
  const edge=trim(highlight),shadow=plate(ink),coal=fabric(0x17131e),steel=plate(0x839498)
  const black=plate(0x12151e),hide=fabric(0x482824)
  const gem=fire(boss?0xffb54c:guard?0xffd091:0xe3ffff)
  const sides=[-1,1]
  const ember=fire(0xff6a11), ash=trim(0x745448), leather=fabric(0x391f17)
  const clothEdge=fabric(knight?0x4aaeb3:boss?0xbc4323:guard?0xa83228:0x309590)
  const boneAt=(i:number)=>V().setFromMatrixPosition(skeleton.boneInverses[i].clone().invert())
  const point=(x:number,y:number,z:number)=>new T.Matrix4().makeTranslation(x,y,z)
  const ridge=(b:number,p:Paint,path:P[],w=.006)=>art.line(b,p,path,w)
  const studs=(b:number,p:Paint,path:P[],w=.009)=>path.forEach(c=>art.gem(b,p,c,w,w,w,5))
  // An inlaid sun with paired feather or thorn motifs, reused on the shield and gorget.
  function sigil(b:number,x:number,y:number,z:number,size:number){
    const p=(u:number,v:number,h=0)=>V(x+u*size,y+v*size,z+h*size)
    if(boss||guard){
      for(const s of sides){
        const count=boss?4:3
        for(let i=0;i<count;i++){
          const y=.56-i*.355
          const r=1-i*.091
          const rib=[p(s*.12,y-.08,.02),p(s*.56,y+.05,.044),p(s*r,y+.27,-.153)]
          art.line(b,ash,rib,[size*.095,size*.066,.002],6)
          art.line(b,boss?glow:gold,rib.map((v,i)=>v.clone().add(V(0,.057*size,[.067,.023,.009][i]*size))),[size*.032,size*.028,.001])
        }
        art.line(b,gold,[p(.064*s,.046),p(.34*s,.36,.04),p(.27*s,.87,.017)],[.048*size,.061*size,.002])
      }
      art.leaf(b,shadow,p(0,-1.03),p(0,1.03),.27*size,.13*size)
      art.leaf(b,glow,p(0,-.8,.119),p(0,.51,.121),.118*size,.08*size)
      art.gem(b,gem,p(0,.1,.221),.07*size,.21*size,.045*size,6)
      return
    }
    for(const s of sides)for(let i=0;i<3;i++) {
      art.leaf(b,gold,p(.13*s,.16-i*.18),p(s*(.98-i*.15),.64-i*.36,-.07),size*.088,size*.076,-s*size*.087)
    }
    art.leaf(b,gold,p(0,-.94),p(0,.94),size*.205,size*.12)
    art.leaf(b,glow,p(0,-.33,.14),p(0,.38,.14),size*.102,size*.07)
  }

  // Falling cloth. Upper folds follow the chest, lower folds follow the pelvis.
  const capeH=boss?1.36:ranger?.92:guard?.895:1.25
  const clothPoint=(u:number,v:number)=>{
    const a=(u-.5)*2,t=1-v,fold=cos(a*PI*5+.9*t+.3*sin(PI*a)*t)+.19*sin(PI*a*11-2*t)
    const width=(boss?.38:ranger?.228:.29)+t*(boss?.25:.18)
    const hem=.06*a*a+.018*fold+(guard||boss?.13*abs(sin(a*PI*5))+.043*sin(a*51):ranger?.34*a:.07*sin(a*6+.8))
    return V(a*width+t*t*(ranger?-.19:.14),1.443-t*capeH+t*t*hem,
      -.201-.25*t-.144*t*t+.061*a*a+(.028+.02*t)*fold)
  }
  const drape=(_u:number,v:number):[number,number,number]=>[1,4,Math.min(1,max(0,(v-.52)*2.05))]
  art.grid(drape,cloth,48,12,clothPoint,(u,v)=>(.64+.37*v)*(.84-.42*cos((u-.5)*tau*5+.54*(1-v))))
  for(const level of [.025,.044])art.grid(1,gold,48,1,(u,v)=>{
    const p=clothPoint(u,level+v*.007)
    p.z-=.004
    return p
  })
  for(const s of [0,1])art.grid(drape,gold,1,12,(u,v)=>{
    const p=clothPoint(s===1?1-u*.013:u*.013,v)
    p.z-=.003
    return p
  })
  // Satin bands, embroidered diamonds and a brighter lining turned over at the neck.
  art.grid(1,clothEdge,48,1,(u,v)=>clothPoint(u,.066+v*.018).add(V(0,0,-.007)))
  for(let i=1;i<10;i++){
    const u=i/10
    const mark=(du:number,dv:number)=>clothPoint(u+du,.121+dv).add(V(0,0,-.009))
    const loop=[mark(0,-.035),mark(.019,0),mark(0,.042),mark(-.019,0),mark(0,-.035)]
    ridge(1,gold,loop,.003)
    art.gem(1,clothEdge,mark(0,0),.008,.017,.009,4)
  }
  // Jacquard emblem laid directly onto the fold surface with matching bone weights.
  const thread=(ua:number,va:number,ub:number,vb:number,paint:Paint,width=.005)=>{
    const dx=ub-ua,dy=vb-va,l=Math.hypot(dx,dy)
    art.grid((_u,v)=>drape(0,va+dy*v),paint,1,12,(u,v)=>{
      const along=ua+dx*v+dy*(2*u-1)*width/l
      const high=va+dy*v-dx*(2*u-1)*width/l
      return clothPoint(along,high).add(V(0,0,-.01))
    })
  }
  for(const s of sides){
    const feather=(u:number,v:number,x:number,y:number,p:Paint=gold,w=.005)=>thread(.5+u*s,v,.5+x*s,y,p,w)
    feather(0,.308,.097,.516)
    feather(.097,.516,0,.705)
    feather(0,.36,.066,.51,clothEdge,.012)
    feather(.066,.51,0,.648,clothEdge,.012)
    for(let i=0;i<3;i++){
      const offset=i*.052
      if(knight||ranger){
        feather(.079,.557-offset,.213-.028*i,.672-offset*1.7,knight?gold:clothEdge,.01)
        feather(.084,.543-offset,.162-.022*i,.576-offset*1.55,clothEdge,.007)
      }else{
        feather(.08,.52-offset,.175-i*.016,.594-offset,boss?clothEdge:gold,.012)
        feather(.175-i*.016,.594-offset,.191-i*.015,.682-offset,gold,.006)
      }
    }
  }
  for(let j=0;j<3;j++)art.grid(4,j===1?clothEdge:cloth,28,4,(u,v)=>{
    const a=(u-.5)*PI
    return V((.323-.018*j)*sin(a),1.417+.029*j-.121*(1-v)*cos(a)-.009*cos(8*a),
      -.024-(.276-.015*j-.133*v*v)*cos(a)-.009*sin(a*13))
  },(_u,v)=>.43+v*.72)
  // Padded gambeson, flared skirt and separate faulds.
  art.shell(1,coal,V(),[[.7,.234,.144],[.92,.199,.146],[1.083,.15,.118]],18)
  for(let i=0;i<3;i++){
    const y=.752+.078*i, r=.241-.019*i
    art.shell(1,ranger?i===2?hide:cloth:armour,V(0,y,0),[[0,r-.012,.142],[.009,r,.158],[.076,r-.016,.15],[.1,r-.025,.13]],20,
      (p,a)=>{p.y-=.054*pow(abs(sin(a)),2);p.z+=.008*cos(6*a)})
    art.shell(1,ranger?leather:boss?glow:gold,V(0,y,0),[[.006,r+.001,.16],[.019,r,.159]],20,
      (p,a)=>{p.y-=.054*pow(abs(sin(a)),2);p.z+=.008*cos(6*a)})
  }
  for(const s of sides){
    const thigh=s>0?49:53
    const tail=(u:number,v:number)=>V(s*(.033+.106*u+.041*(1-v)),.5+.46*v+.083*abs(.5-u)*(1-v)+(ranger?.21*s:boss?-.149:0)*(1-v),
      .18+.016*sin(u*tau)+.02*(1-v)-.029*u*u)
    const pin=(_u:number,v:number):[number,number,number]=>[thigh,1,Math.min(1,v*1.5)]
    art.grid(pin,cloth,10,7,tail,u=>.72+.28*sin(u*tau))
    art.grid(thigh,clothEdge,9,1,(u,v)=>tail(u,.041+.034*v).add(V(0,0,.003)))
    for(const x of [.04,.9])art.grid(pin,gold,1,7,(u,v)=>tail(x+.036*u,v).add(V(0,0,.004)))
  }
  art.shell(2,hide,V(),[[.914,.22,.171],[.935,.22,.174],[1.003,.207,.16],[1.018,.18,.134]],20)
  for(const y of [.928,.997])art.shell(2,gold,V(),[[y,.219,.174],[y+.011,.215,.175]],20)
  art.gem(2,gold,V(0,.962,.18),.068,.055,.022)
  art.gem(2,glow,V(0,.962,.199),.029,.035,.01,5)

  // Utility belts: rolled edge, inset tongue, grommets and clasp.
  for(const s of sides){
    for(const a of [.45,.79,1.06]){
      const pt=V(s*.222*sin(a),.964,.178*cos(a))
      art.gem(2,gold,pt,.013,.016,.013,6)
    }
    if(ranger||boss||s<0){
      const pocket=V(.191*s,.876,.096)
      art.gem(1,leather,pocket,.099,.107,.067)
      art.shell(1,ranger?armour:hide,pocket,[[.001,.094,.078],[.014,.096,.082],[.074,.08,.061],[.088,.034,.037]],10)
      art.gem(1,gold,pocket.clone().add(V(0,.001,.086)),.024,.021,.011,6)
      art.gem(1,shadow,pocket.clone().add(V(0,.004,.095)),.01,.009,.006,5)
    }
  }
  const bulk=boss?1.265:ranger?.865:1.055
  art.local(new T.Matrix4().makeScale(bulk,1,bulk),()=>{
    art.shell(4,shadow,V(),[[.988,.148,.119],[1.17,.194,.138],[1.36,.23,.14],[1.439,.125,.103]])
    if(ranger){
      art.shell(4,leather,V(),[[1.0,.175,.132],[1.118,.172,.141],[1.272,.238,.172],[1.354,.251,.158],[1.412,.212,.132],[1.453,.097,.071]],20)
      const strap=(u:number,v:number)=>{
        const x=-.188+.374*v+.064*(u-.5)
        return V(x,1.028+.413*v-.037*(u-.5),.194-.081*pow((v-.51)*2,2))
      }
      art.grid(4,armour,3,12,strap)
      for(const x of [.06,.94])ridge(4,gold,Array.from({length:13},(_,i)=>strap(x,i/12).add(V(0,0,.004))),.003)
      for(const v of [.37,.57,.69,.82])art.gem(4,gold,strap(.5,v).add(V(0,0,.01)),.012,.012,.007,6)
      for(let i=0;i<3;i++){
        const line=[V(-.146,1.146+i*.054,.106),V(-.089,1.253+i*.054,.163),V(-.068,1.224+i*.054,.177)]
        art.line(4,leather,line,.019)
        art.line(4,gold,line.slice(1),.021)
      }
      return
    }
    for(let i=0;i<3;i++){
      const y=1.051+i*.061, r=.184+i*.016
      const sway=(p:P,a:number)=>{p.y-=.063*pow(max(0,cos(a)),4)}
      art.shell(4,armour,V(0,y,0),[[0,r-.009,.145],[.01,r,.16],[.09,r+.01,.156]],20,sway)
      art.shell(4,boss?ember:gold,V(0,y,0),[[.006,r+.003,.16],[.015,r+.003,.163]],20,sway)
    }
    function arch(p:P,a:number){p.y-=.068*pow(max(0,cos(a)),4);p.z+=.02*pow(max(0,cos(a)),12)}
    art.shell(4,armour,V(),[[1.24,.208,.16],[1.26,.216,.172],[1.35,.247,.18],[1.413,.225,.135],[1.465,.099,.089]],24,arch)
    art.shell(4,gold,V(),[[1.24,.21,.163],[1.255,.219,.177]],24,arch)
    sigil(4,0,1.29,.201,.139)
    for(const s of sides){
      if(boss){
        for(let i=0;i<3;i++){
          const x=.113+.018*i
          art.line(4,glow,[V(s*x,1.286,.171),V(s*(x+.023),1.328,.144),V(s*(x+.013),1.351,.135),V(s*(x+.044),1.399,.111)],[.002,.005,.004,.001],4)
        }
      }
      ridge(4,gold,[V(s*.07,1.199,.169),V(s*.14,1.27,.143),V(s*.185,1.344,.119),V(s*.19,1.4,.074)])
      studs(4,gold,[V(s*.17,1.39,.105),V(s*.116,1.23,.158)])
    }
  })
  art.shell(47,coal,V(),[[1.383,.132],[1.571,.113]])
  for(let i=0;i<3;i++){
    const y=1.422+i*.036,r=.227-.021*i
    art.shell(47,i===0?gold:cloth,V(0,y,.01),[[0,r*.93,.15],[.017,r,.168],[.074,r-.031,.138]],20,(p,a)=>{
      p.y-=.051*cos(a)+.012*sin(3*a+i)
    })
  }
  if(knight||guard){
    for(const s of sides){
      const clasp=V(s*.164,1.4,.158)
      art.gem(4,gold,clasp,.046,.049,.018,10)
      art.gem(4,cloth,clasp.clone().add(V(0,0,.013)),.033,.036,.017)
      art.gem(4,glow,clasp.clone().add(V(0,0,.027)),.022,.024,.011,6)
      const chain=Array.from({length:10},(_,i)=>{
        const t=i/9
        return V(s*(.158-.115*t),1.403-.04*t-.027*sin(PI*t),.182+.051*t)
      })
      ridge(4,gold,chain,.006)
      studs(4,edge,chain.filter((_,i)=>i%2===1),.009)
    }
  }
  if(ranger){
    for(let i=0;i<5;i++){
      art.shell(47,i===0?clothEdge:i===1?cloth:fabric(0x0b4c4a),V(0,1.39+.038*i,.023),
        [[-.128,.183,.196],[0,.217,.217],[.035,.209,.197]],22,(p,a)=>{
          p.y-=(.137-.014*i)*pow(max(0,cos(a)),2)+.036*sin(a+i*2)
          p.z+=.012*sin(6*a+i*.52)
        })
    }
  }
  for(const s of sides){
    const a=s>0?6:28,e=a+1,h=a+2,t=s>0?49:53,k=t+1,f=t+2
    const hip=boneAt(t),knee=boneAt(k),ankle=boneAt(f)
    art.axis(knee,hip,L=>{
      art.shell(t,coal,V(),[[-.035,.088,.099],[.14,.102,.1],[L-.06,.122,.122],[L,.09,.099]],12)
      if(!ranger){
        const greave=(p:P,a:number)=>{p.y+=.044*(1-cos(a))+.011*cos(a*4)}
        art.shell(t,armour,V(),[[.064,.108,.11],[.077,.115,.125],[.207,.124,.129],[.226,.113,.118]],14,greave)
        art.shell(t,boss?ash:gold,V(),[[.071,.114,.122],[.079,.116,.127]],14,greave)
      }
      for(let j=0;j<2;j++)art.shell(t,j===1?gold:shadow,V(),[[.09+j*.038,.105,.107],[.122+j*.02,.107,.108]],12)
    })
    art.axis(ankle,knee,L=>{
      art.shell(k,ranger?leather:armour,V(),[[-.028,.066,.082],[.05,.075,.09],[.23,.098,.108],[L-.07,.102,.123],[L,.084,.096]],12,
        (p,a)=>{p.z+=.017*pow(max(0,cos(a)),9)})
      for(const y of [.038,L-.089,L-.071])art.shell(k,gold,V(),[[y,y<.1?.081:.11,y<.1?.108:.135],[y+.015,y<.1?.082:.108,y<.1?.105:.136]],12)
      if(!ranger)art.leaf(k,boss?glow:edge,V(0,.03,.118),V(0,.41,.14),boss?.014:.029,.018)
      else for(let i=0;i<4;i++)art.shell(k,i===1?cloth:armour,V(0,.084+i*.046,0),[[0,.1,.124],[.034,.103,.125]],12,(p,a)=>{p.y+=.026*sin(a+i)})
    })
    art.gem(k,ranger?hide:shadow,knee,.106,.113,.133)
    const crest=knee.clone().add(V(0,0,.132))
    art.leaf(k,ranger?armour:gold,crest.clone().add(V(0,-.094,0)),crest.clone().add(V(.032*s,.094,0)),.061,.029)
    art.local(point(ankle.x,0,ankle.z),()=>{
      art.shell(f,coal,V(),[[-.006,.09,.156,.07],[.025,.094,.166,.07],[.055,.09,.145,.07]],14)
      art.shell(f,ranger?hide:armour,V(),[[.029,.093,.16,.073],[.064,.094,.154,.072],[.1,.085,.099,.02],[.165,.075,.084]],16)
      art.shell(f,gold,V(),[[.026,.094,.164,.073],[.037,.095,.166,.073]],16)
      for(let i=0;i<3;i++){
        const y=.096-i*.011,z=.096+i*.044,r=.078+.004*i
        const rib=Array.from({length:7},(_,j)=>V(r*cos(PI*j/6),.048+(y-.048)*sin(PI*j/6),z+.012*sin(PI*j/6)))
        ridge(f,ranger?leather:gold,rib,.006)
      }
    })
    const shoulder=boneAt(a),elbow=boneAt(e),wrist=boneAt(h)
    art.axis(elbow,shoulder,L=>{
      art.shell(a,coal,V(),[[-.05,.084],[.09,.101],[L,.113]],12)
      for(let i=0;i<2;i++)art.shell(a,armour,V(0,.022+i*.063,0),[[0,.104],[.016,.107],[.08,.094]],12)
    })
    art.gem(e,ranger?leather:shadow,elbow,.105,.106,.108)
    art.gem(e,ranger?armour:gold,elbow.clone().add(V(.093*s,0,0)),.022,.047,.047,7)
    art.axis(wrist,elbow,L=>{
      art.shell(e,armour,V(),[[-.031,.062],[.05,.07],[L-.044,.099],[L,.091]],12)
      for(const y of [.006,.039,L-.06]){
        const r=y<.06?.074:.102
        art.shell(e,gold,V(),[[y,r],[y+.014,r+.003]],12)
      }
      if(ranger){
        for(let i=0;i<5;i++){
          const r=.076+.005*i
          art.shell(e,i===3?leather:armour,V(0,.042+i*.04,0),[[0,r],[.035,r+.004]],10,(p,a)=>{p.y+=.02*cos(a+i)})
        }
      }else{
        art.leaf(e,edge,V(0,.012,.078),V(0,L-.027,.093),.043,.016)
        for(const dir of sides) art.leaf(e,boss?glow:gold,V(dir*.02,.054,.077),V(dir*.077,L-.061,.066),.012,.01)
      }
    })
    const palm=boneAt(s>0?24:46)
    art.line(h,coal,[wrist,palm],[.062,.078],10)
    art.gem(h,ranger?hide:shadow,palm,.075,.085,.079)
    art.local(skeleton.boneInverses[s>0?24:46].clone().invert(),()=>{
      for(let j=0;j<4;j++)art.gem(h,ranger?leather:armour,V(.031*s,-.053+j*.034,.048),.044,.017,.039,6)
      art.gem(h,ranger?armour:gold,V(-.037*s,.031,.051),.034,.024,.039,6)
    })
    // Broad overlapping spaulders, chased rims and feather vanes.
    const span=(boss?.216:ranger?.096:.153)
    const o=shoulder.clone().add(V((boss?.097:.056)*s,.012,0))
    for(let i=0;i<(ranger?2:3);i++){
      const r=span*(1-.076*i),c=o.clone().add(V(0,.054*i-.074,0))
      const flange=(p:P,a:number)=>{p.y-=.046*abs(cos(a))+.013*cos(4*a)}
      art.shell(a,armour,c,[[0,r-.014,r],[.012,r,r*1.12],[.067,r*.87,r*.987],[.118,r*.56,r*.49],[.14,.002,.002]],16,flange)
      art.shell(a,boss?i===1?ember:ash:ranger?hide:i===1?edge:gold,c,[[.009,r+.002,r*1.13],[.023,r+.001,r*1.119]],16,flange)
    }
    const stud=o.clone().add(V(0,.007,span*1.08))
    for(let i=0;i<5;i++){
      const angle=(i-2)*.32
      const p=o.clone().add(V(span*.96*sin(angle),-.084-.013*cos(angle*4),span*1.09*cos(angle)))
      art.gem(a,boss?ember:gold,p,.011,.011,.011,5)
    }
    art.gem(a,gold,stud,.038,.038,.021)
    art.gem(a,glow,stud.clone().add(V(0,0,.018)),.018,.021,.008)
    if(boss){
      for(let i=-1;i<=1;i++){
        const root=o.clone().add(V((.042*i+.018)*s,.111,.105))
        const hill=o.clone().add(V((.088*i+.018)*s,.095,.145))
        const tip=o.clone().add(V((.113*i+.032)*s,.037,.201))
        art.line(a,ash,[root,hill,tip],[.036,.023,.001],6)
      }
      for(let i=0;i<3;i++){
        const q=o.clone().add(V((-0.037+i*.051)*s,.122,.069-i*.051))
        const tip=q.clone().add(V((.212+.092*i)*s,.357-.114*i,-.046))
        const mid=q.clone().lerp(tip,.46).add(V(0,-.061,.018))
        art.line(a,shadow,[q,mid,tip],[.097,.064,.0004],8)
        art.line(a,glow,[q.clone().add(V(0,0,.092)),mid.clone().add(V(0,0,.061)),tip],[.016,.012,.0002],5)
        art.line(a,gold,[mid.clone().lerp(tip,.59),tip],[.03,.0002],7)
      }
      for(let i=0;i<3;i++){
        const q=o.clone().add(V((.04+i*.036)*s,.013,.199-.016*i))
        const tip=q.clone().add(V(.104*s,-.18+.043*i,.022))
        art.leaf(a,ash,q,tip,.022,.016,-.02*s)
      }
    }else if(ranger){
      const mantle=(u:number,v:number)=>{
        const angle=(u-.5)*2.69
        return o.clone().add(V(s*(.096-.107*v)*cos(angle),-.046+.145*v+.031*sin(angle),
          .136*sin(angle)*(1-.23*v)))
      }
      art.grid(a,cloth,16,6,mantle,(u,v)=>.76+.25*sin(11*u+v))
      ridge(a,clothEdge,Array.from({length:17},(_,i)=>mantle(i/16,0)),.009)
    }else for(let i=0;i<3;i++){
      const base=o.clone().add(V(s*(.059+i*.012),.088-.026*i,.05-.04*i))
      const peak=o.clone().add(V(s*(.168+.024*i),(guard?.22:.244)-i*.077,-.056-.032*i))
      art.leaf(a,i===0?gold:armour,base,peak,.049,.045,s*.009)
      ridge(a,edge,[base,base.clone().lerp(peak,.54).add(V(0,0,.037)),peak],.005)
    }
  }
  // Mask: a deep black recess under a swept brow. Clear value separation is
  // intentional so the eye line survives at the tabletop camera angle.
  const head=boneAt(48)
  art.local(point(head.x,head.y,head.z),()=>{
    const b=48
    if(ranger){
      art.shell(b,coal,V(),[[-.128,.1,.119,.024],[-.045,.114,.139,.03],[.071,.122,.149,.015],[.162,.071,.104]],20)
      for(const s of sides){
        art.line(b,glow,[V(s*.017,.055,.177),V(s*.054,.066,.168),V(s*.089,.071,.137)],[.006,.013,.001],5)
      }
      for(let i=0;i<4;i++){
        art.shell(b,i===3?fabric(0x174549):fabric(0x102e33),V(0,-.109+.033*i,.023),[[0,.126,.157],[.023,.132,.164],[.044,.127,.161]],20,
          (p,a)=>{p.y+=.013*sin(3*a+i*1.89);p.z+=.013*pow(max(0,cos(a)),13)})
      }
    }else{
    art.shell(b,black,V(),[[-.111,.062,.098,.045],[-.054,.111,.137,.017],[.08,.123,.151,.013],[.154,.091,.122],[.18,.046,.064]],20)
    function arch(p:P,a:number){
      p.y+=.038*cos(a)-.023*pow(max(0,cos(a)),16)
    }
    art.shell(b,armour,V(),[[.045,.14,.181],[.085,.148,.183],[.153,.139,.156],[.211,.093,.112],[.237,.033,.044],[.243,.001,.001]],24,arch)
    art.shell(b,gold,V(),[[.045,.144,.183],[.059,.146,.187]],24,arch)
    // Cheek guards, visor, ridged central keel.
    const face=(u:number,v:number)=>{
      const a=(u-.5)*PI*1.09,m=abs(u-.5)*2
      return V(.136*sin(a),-.111+.065*m+v*(.133-.016*m)+.014*sin(m*PI*1.6),.178*cos(a)+.018*(1-m)-.049*(1-v))
    }
    art.grid(b,boss?black:armour,20,5,face,(_u,v)=>.53+v*.58)
    ridge(b,gold,Array.from({length:21},(_,i)=>face(i/20,1)),.006)
    for(const s of sides){
      const eye=V(.012*s,.042,.175)
      if(boss){
        const root=V(.009*s,.066,.196),outside=V(.16*s,.161,.092)
        art.leaf(b,ash,root,outside,.044,.035,.008*s)
        art.line(b,ember,[root,V(.087*s,.092,.163),outside],[.004,.012,.001])
        art.line(b,ash,[V(.104*s,.038,.133),V(.082*s,-.058,.173),V(.025*s,-.151,.151)],[.039,.033,.003],7)
        art.line(b,glow,[V(.118*s,.018,.15),V(.082*s,-.062,.209),V(.025*s,-.151,.151)],[.006,.006,.001])
      }
      art.line(b,glow,[eye,V(.055*s,.054,.158),V(.101*s,.065,.112)],[.007,.014,.002],6)
      art.gem(b,gem,V(.047*s,.052,.166),.013,.007,.005)
      for(let i=0;i<3;i++){
        const x=.028+i*.022,z=.176-i*.011
        art.line(b,black,[V(s*x,.014,z+.01),V(s*x,-.055+i*.006,z-.013)],[.005,.002],4)
      }
      art.leaf(b,gold,V(.108*s,-.084,.082),V(.138*s,.082,.076),.028,.025)
      art.gem(b,edge,V(.137*s,.045,.071),.018)
    }
    art.leaf(b,gold,V(0,-.1,.154),V(0,.242,.08),.029,.046)
    ridge(b,gold,[V(0,-.009,.206),V(0,.079,.203),V(0,.19,.158),V(0,.246,.086),V(0,.255,0),V(0,.23,-.094)],.011)
    art.gem(b,gold,V(0,.131,.188),.036,.052,.018)
    art.gem(b,glow,V(0,.131,.205),.018,.032,.015,5)
    }
    if(knight){
      // Winged sallet with overlapping polished quills and a horsehair fall.
      for(const s of sides)for(let i=0;i<4;i++){
        const base=V(s*.111,.024-i*.013,.055-i*.015),tip=V(s*(.219+.027*i),.368-i*.06,-.119-i*.035)
        art.leaf(b,gold,base,tip,.053,.03,s*.025)
        art.leaf(b,armour,base.clone().add(V(0,.012,.012)),tip.clone().add(V(0,-.023,.011)),.034,.034,s*.024)
      }
      const plume=new T.CatmullRomCurve3([V(0,.203,-.033),V(0,.311,-.052),V(.014,.377,-.145),V(.036,.337,-.255),V(.038,.182,-.34),V(-.016,.065,-.361)])
      for(let i=-3;i<=3;i++){
        const strands=plume.getPoints(12).map((p,j)=>p.add(V(.012*i+.012*sin(j*.6+i)*j/12,.017*cos(i*4)*j/12,-.026*sin(j*.37+i)*j/12)))
        art.line(b,i===0?clothEdge:i%2===0?cloth:fabric(0x065458),strands,[.012,.016,.02,.022,.029,.034,.036,.039,.041,.039,.028,.014,.001],6)
      }
      art.gem(b,gold,V(0,.249,-.035),.062,.047,.047)
    }else if(ranger){
      // Pointed cowl. The front border follows the same surface as its folds.
      const hood=(u:number,v:number)=>{
        const a=(u-.5)*tau,fold=cos(8*a+v*2),front=max(cos(a),0)
        const r=.195+.018*fold-.026*sin(v*PI)
        const limit=front**3*.245
        return V(sin(a)*r*(1-.1*v),-.124+limit+(.279-limit)*v,cos(a)*(r+.041)-.029+.069*front**4)
      }
      art.grid(b,cloth,40,7,hood,(u,v)=>.85+.32*cos(8*tau*u+v*2))
      ridge(b,edge,Array.from({length:41},(_,i)=>hood(i/40,0)),.009)
      art.shell(b,cloth,V(),[[.099,.181,.212,-.014],[.179,.175,.191,-.024],[.229,.148,.161,-.092],[.25,.071,.093,-.176],[.259,.001,.001,-.27]],22,
        (p,a)=>{p.y+=.017*cos(a*3)})
      for(const s of sides){
        const clasp=hood(.5+s*.103,.017)
        art.gem(b,gold,clasp,.024,.03,.019,6)
        art.gem(b,glow,clasp.clone().add(V(.008*s,0,.016)),.008,.015,.005)
        art.line(b,fabric(0x422720),[V(.104*s,.094,.115),V(.115*s,-.076,.136),V(.125*s,-.191,.106)],[.022,.019,.003])
      }
      ridge(b,gold,Array.from({length:25},(_,i)=>hood(.35+.3*i/24,.25).add(V(0,0,.004))),.004)
      const amulet=hood(.5,.066)
      art.gem(b,gold,amulet,.024,.034,.011,5)
      art.gem(b,glow,amulet.clone().add(V(0,0,.007)),.014,.023,.009,5)
      for(const s of sides){
        for(let i=0;i<3;i++){
          const base=hood(.5+s*(.061+.021*i),.24)
          const peak=hood(.5+s*(.036+.022*i),.93).add(V(0,.017,-.016))
          art.leaf(b,clothEdge,base,peak,.013,.011)
        }
      }
    }else if(guard){
      for(const s of sides){
        const horn=[V(s*.112,.068,-.014),V(s*.181,.125,-.05),V(s*.217,.225,-.028),V(s*.194,.327,.025)]
        art.line(b,shadow,horn,[.069,.061,.035,.002],9)
        art.line(b,gold,horn.map((p,i)=>p.clone().add(V(0,0,[.067,.057,.035,0][i]))),[.011,.012,.009,.001])
      }
      art.leaf(b,gold,V(0,.16,.163),V(0,.361,-.031),.046,.031)
    }else{
      // Tapered antlers, plated roots, hanging votives, and a broken brass crown.
      for(const s of sides){
        const path=[V(.104*s,.08,0),V(.18*s,.207,-.038),V(.345*s,.28,-.125),V(.44*s,.43,-.15),V(.478*s,.62,-.09)]
        const tine=(path:P[],r:number[])=>{
          art.line(b,shadow,path,r,9)
          art.line(b,edge,path.map((p,i)=>p.clone().add(V(0,0,r[i]*.95))),r.map(n=>n*.18),5)
          const last=path.length-1
          art.line(b,gold,[path[last-1].clone().lerp(path[last],.46),path[last]],[r[last-1]*.61,.001],7)
        }
        tine(path,[.081,.065,.047,.028,.001])
        tine([path[1],V(.231*s,.348,-.081),V(.181*s,.515,.019)],[.047,.031,.001])
        tine([path[2],V(.333*s,.435,-.154),V(.359*s,.552,-.185)],[.037,.026,.001])
        tine([path[2],V(.488*s,.307,-.102),V(.603*s,.414,-.052)],[.041,.023,.001])
        tine([path[3],V(.552*s,.458,-.137),V(.603*s,.554,-.126)],[.026,.014,.001])
        for(let i=0;i<3;i++){
          const root=path[0].clone().lerp(path[1],.17+i*.24)
          art.line(b,gold,[root,root.clone().add(V(.012*s,.017,-.005))],[.084-i*.004,.084-i*.004],9)
        }
        ridge(b,gold,[V(s*.485,.308,-.101),V(s*.485,.13,-.108)],.009)
        for(let j=0;j<4;j++)art.gem(b,gold,V(s*.485,.273-j*.039,-.108),.013,.014,.013,5)
        art.gem(b,glow,V(s*.485,.12,-.108),.019,.046,.019,5)
      }
      for(let i=-2;i<=2;i++){
        const x=i*.051
        art.leaf(b,gold,V(x,.131,.164-.021*abs(i)),V(1.38*x,.395-.048*abs(i),.123-.026*abs(i)),.041,.035)
        art.leaf(b,glow,V(x,.178,.193-.022*abs(i)),V(1.28*x,.319-.036*abs(i),.164-.022*abs(i)),.011,.015)
      }
      for(let i=-2;i<=2;i++){
        const x=i*.027
        art.line(b,glow,[V(x,.018,.197-abs(i)*.009),V(x,-.088+abs(i)*.016,.159-abs(i)*.009)],[.0045,.0015])
      }
    }
  })

  const left=skeleton.boneInverses[24].clone().invert()
  const right=skeleton.boneInverses[46].clone().invert()
  // The hand carries an unscaled socket while the old GLB's prop track sometimes
  // collapses to hide its mesh. Attach to the hand so the new silhouette persists.
  if(knight||guard)art.local(left,()=>{
    art.local(new T.Matrix4().makeRotationX(-.43),()=>{
      const b=8
      const kite=(u:number,v:number)=>{
        const m=2*u-1,r=.309*(.1+.9*pow(v,.5))*(1-.18*pow(v,6))
        if(guard){
          const w=.252*(.72+.28*sin(PI*v))
          return V(m*w,.85*(v-.5)+.096*(1-v)**4*abs(m)-.113*v**5*abs(m),.138+.048*(1-m*m))
        }
        return V(m*r,.514*(v-.52)*1.65+.092*v**6*(1-abs(m)),.13+.066*(1-abs(m))-.011*(1-v))
      }
      art.line(b,hide,[V(0,0,0),V(0,0,.18)],.048,8)
      art.grid(b,knight?plate(0x0b5264):shadow,12,12,kite,(_u,v)=>.64+.47*v)
      const side=(x:number)=>Array.from({length:13},(_,i)=>kite(x,i/12))
      for(const x of [0,1])ridge(b,gold,side(x),.017)
      for(const x of [.055,.945]){
        ridge(b,edge,side(x),.005)
        studs(b,gold,side(x).filter((_,i)=>i>1&&i%2===0),.011)
      }
      ridge(b,gold,Array.from({length:13},(_,i)=>kite(i/12,1)),.016)
      ridge(b,gold,Array.from({length:13},(_,i)=>kite(i/12,0)),.016)
      if(guard){
        for(const s of sides)art.line(b,ash,[V(.165*s,.333,.154),V(.251*s,.422,.146),V(.226*s,.542,.177)],[.052,.033,.001],7)
        for(const s of sides)for(let j=0;j<3;j++){
          const pt=kite(s>0?1:0,.33+j*.2)
          art.line(b,ash,[pt,pt.clone().add(V(.062*s,.04,.02))],[.028,.002],5)
        }
      }
      for(const s of sides){
        art.leaf(b,knight?armour:plate(0xa62621),V(.015*s,-.345,.204),V(.188*s,.326,.158),.066,.018,-s*.016)
      }
      sigil(b,0,.097,.233,.206)
      if(knight){
        const arc=Array.from({length:33},(_,i)=>V(.141*cos(tau*i/32),.115+.141*sin(tau*i/32),.216))
        ridge(b,gold,arc,.005)
        studs(b,edge,arc.filter((_,i)=>i%4===0),.009)
      }
    })
  })
  if(!ranger)art.local(right,()=>{
    const b=30
    art.line(b,hide,[V(0,-.208,0),V(0,.172,0)],.027,10)
    art.gem(b,gold,V(0,-.21,0),.044,.057,.044)
    if(boss){
      art.line(b,shadow,[V(0,.105,0),V(0,.84,0)],[.034,.029],9)
      for(let i=0;i<6;i++)art.gem(b,gold,V(0,.18+.106*i,0),.042,.019,.042)
      for(const s of sides){
        art.leaf(b,gold,V(0,.58,0),V(.238*s,.977,0),.123,.066,-s*.015)
        art.leaf(b,shadow,V(0,.607,.02),V(.23*s,.944,.01),.089,.067,-s*.015)
        art.leaf(b,glow,V(.039*s,.684,.074),V(.199*s,.904,.061),.012,.007)
      }
      art.leaf(b,edge,V(0,.74,0),V(0,1.135,0),.054,.035)
      art.gem(b,glow,V(0,.837,.05),.057,.079,.046)
      art.gem(b,gem,V(0,.837,.082),.032,.052,.028)
      for(const s of sides){
        art.line(b,ash,[V(0,.61,0),V(.171*s,.727,0),V(.21*s,.884,0),V(.275*s,1.06,0)],[.051,.056,.036,.001],7)
        art.line(b,ember,[V(.018*s,.653,.05),V(.156*s,.739,.057),V(.192*s,.881,.039),V(.275*s,1.06,0)],[.004,.012,.011,.001])
      }
    }else{
      for(const s of sides){
        art.line(b,gold,[V(0,.14,0),V(s*.119,.127,0),V(s*.199,.2,0)],[.043,.029,.001],7)
      }
      art.gem(b,gold,V(0,.139,0),.062,.071,.056)
      art.gem(b,glow,V(0,.139,.056),.028,.035,.01)
      art.shell(b,guard?plate(0x867a75):steel,V(),[[.16,.061,.024],[.285,.074,.026],[.49,.056,.023],[.785,.037,.017],[.946,.001,.001]],4)
      for(const s of sides){
        art.line(b,edge,[V(.055*s,.19,0),V(.074*s,.285,0),V(.056*s,.49,0),V(.037*s,.785,0),V(0,.946,0)],[.007,.007,.006,.005,.001])
      }
      art.line(b,gold,[V(0,.19,.024),V(0,.366,.026),V(0,.737,.026)],[.009,.006,.001])
    }
  })
  if(ranger){
    // A carved longbow follows the original string and release bones.
    art.local(left,()=>{
      for(const s of sides){
        const arc=[V(),V(0,s*.16,.052),V(0,s*.39,.082),V(0,s*.57,.009),V(0,s*.662,-.128)]
        art.line(8,hide,arc,[.024,.031,.022,.013,.008],8)
        art.line(8,gold,arc.map((v,i)=>v.clone().add(V(0,0,[.022,.03,.021,.013,.009][i]))),.005)
        art.leaf(8,gold,V(0,s*.127,.03),V(0,s*.391,.121),.044,.016)
        art.gem(8,glow,V(0,s*.16,.087),.019)
        for(let i=0;i<3;i++){
          art.leaf(8,i===0?edge:gold,V(0,s*(.24+i*.064),.071),V(.033,s*(.393+i*.068),.158-i*.034),.025,.019)
        }
        art.gem(8,edge,arc[4],.019,.025,.018)
        art.grid((_u,v)=>[24,25,v],fabric(0xdacba8),4,1,(u,v)=>{
          return arc[4].clone().lerp(V(0,0,-.12),v).add(V(.003*cos(tau*u),0,.003*sin(tau*u)))
        },undefined,true)
      }
      art.line(26,gold,[V(.011,0,-.125),V(.011,0,.57)],.007)
      art.gem(26,glow,V(.011,0,.588),.017,.013,.038,5)
    })
    art.axis(V(.13,.925,-.16),V(-.27,1.484,-.142),L=>{
      art.shell(4,hide,V(),[[0,.068],[L,.102]],12)
      for(const y of [.025,L-.06,L-.02])art.shell(4,gold,V(),[[y,y<.07?.075:.106],[y+.016,y<.07?.075:.106]],12)
      for(let i=0;i<6;i++){
        const o=V(.063*cos(i),L,.063*sin(i)),tip=o.clone().add(V(.047*cos(i),.316+.037*sin(i*8),.047*sin(i)))
        art.line(4,hide,[o,tip],.006)
        art.leaf(4,edge,o.clone().lerp(tip,.58),tip,.023,.009)
      }
    })
  }
  return art.done()
}

/** Call on an unscaled SkeletonUtils.clone of the stock Bandit.table scene. */
export function dress(model:T.Object3D,role:Role):void {
  const body=model.getObjectByName('BanditTable_skin') as T.SkinnedMesh
  if(!body?.isSkinnedMesh||!body.parent||body.skeleton.bones[48]?.name!=='head') return
  let suit=cache.get(role)
  if(!suit){
    suit=build(role,body.skeleton)
    cache.set(role,suit)
  }
  for(const child of [...body.parent.children]){
    if(child.userData.khnumSuit)child.removeFromParent()
    else if((child as T.SkinnedMesh).isSkinnedMesh)child.visible=false
  }
  for(const {geometry,material} of suit){
    const mesh=new T.SkinnedMesh(geometry,material)
    mesh.name='Khnum_'+role
    mesh.userData.khnumSuit=true
    mesh.bind(body.skeleton,body.bindMatrix)
    mesh.castShadow=!(material instanceof T.MeshBasicMaterial)
    mesh.receiveShadow=true
    mesh.boundingSphere=geometry.boundingSphere!.clone()
    body.parent.add(mesh)
  }
}
