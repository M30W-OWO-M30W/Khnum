import * as T from 'three';
import {grain, painted, pavement, tide} from './scenery/inlay';
import {Masonry} from './scenery/stone';
import {buildCloister} from './scenery/cloister';
import {buildFire, windowAndBanners} from './scenery/devotions';

export function buildEnvironment(scene:T.Scene,low:boolean):{update(t:number,open:boolean):void}{
  let seed=1717;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  scene.background=new T.Color(0x07131f);
  scene.fog=new T.Fog(0x0c2534,15.8,22.7);
  const sky=new T.HemisphereLight(0xccecff,0xcb9077,1.52);
  const rim=new T.DirectionalLight(0x8ee7ff,2.53);rim.position.set(-4,5,-7);
  const sun=new T.DirectionalLight(0xffdeb2,2.11);sun.position.set(5,8,5);
  scene.add(sky,rim,sun);
  const floor=(texture:T.Texture,width:number,depth:number,y:number)=>{
    const g=new T.PlaneGeometry(width,depth,y<0?8:1,y<0?8:1);
    if(y<0){
      // A dark outer skirt covers the horizon on ultrawide and portrait screens.
      const p=g.attributes.position,uv=g.attributes.uv;
      for(let i=0;i<p.count;i++){
        if(Math.abs(p.getX(i))>=width/2-.01)p.setX(i,p.getX(i)*4);
        if(Math.abs(p.getY(i))>=depth/2-.01)p.setY(i,p.getY(i)*4);
        uv.setXY(i,p.getX(i)/width+.5,p.getY(i)/depth+.5);
      }
    }
    const p=new T.Mesh(g,new T.MeshBasicMaterial({map:texture}));
    p.rotation.x=-Math.PI/2;p.position.set(4,y,3);scene.add(p);
  };
  const grit=grain(rand);
  floor(pavement(rand,low,grit),9,7,0);
  const rock=painted(grit,true);rock.colorSpace=T.NoColorSpace;
  const masonry=new Masonry(),gate=new Masonry(),arcade=new Masonry();
  buildCloister(masonry,gate,arcade,rand,low);
  const water=tide(rand,low,[...masonry.waterContacts,...arcade.waterContacts]);
  floor(water,24,20,-.462);
  const rear=new T.Group();
  rear.name='khnum-arcade';
  rear.add(arcade.mesh(rock));
  windowAndBanners(rear);
  scene.add(rear);
  // Hide the arcade when a reversed camera would place its upper storey
  // between the viewer and the board. The landing and playable area stay put.
  const direction=new T.Vector3();
  const flame=buildFire(scene,masonry,rand,low);
  let last=0,lift=0;
  const before=scene.onBeforeRender;
  scene.onBeforeRender=function(...args){
    before.call(this,...args);
    const camera=args[2];
    camera.getWorldDirection(direction);
    const incidence=direction.z/Math.max(.01,-direction.y);
    rear.visible=incidence<.38;
    flame(last,camera);
  };
  const bulk=masonry.mesh(rock),door=gate.mesh(rock);
  door.name="khnum-gate";
  bulk.name="khnum-cloister";
  scene.add(bulk,door);
  return {
    update(t,open){
      const step=Math.max(0,t-last)*1.85;
      lift=T.MathUtils.clamp(lift+(open?step:-step),0,1);
      // The portcullis sinks into the grate so the adjacent pier never shows bars.
      door.position.y=-lift*lift*(3-2*lift)*1.065;
      last=t;
    }
  };
}
