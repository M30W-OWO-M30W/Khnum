import * as T from "three";

const tau = Math.PI * 2;

export function parchment(w: number, h: number) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el.getContext("2d")!;
}

export function painted(c: CanvasRenderingContext2D, repeat = false) {
  const t = new T.CanvasTexture(c.canvas);
  t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 2;
  return t;
}

export function wash(c: CanvasRenderingContext2D, x: number, y: number, r: number, ...colors: string[]) {
  const g = c.createRadialGradient(x,y,0,x,y,r);
  colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));
  c.fillStyle=g;
  c.fillRect(x-r,y-r,2*r,2*r);
}

export function grain(rand: ()=>number) {
  const c=parchment(256,256);
  c.fillStyle="#a6a6a6";
  c.fillRect(0,0,256,256);
  for(const side of [8,16,32,64,128,256]) {
    const n=parchment(side,side);
    const im=n.createImageData(side,side);
    for(let i=0;i<im.data.length;i+=4){
      im.data[i]=im.data[i+1]=im.data[i+2]=Math.floor(255*rand());
      im.data[i+3]=255;
    }
    n.putImageData(im,0,0);
    c.globalAlpha=side===256?.22:.17;
    c.drawImage(n.canvas,0,0,256,256);
  }
  return c;
}

function sun(c: CanvasRenderingContext2D) {
  const ring=(r:number, width:number, color:string)=>{
    c.strokeStyle=color;
    c.lineWidth=width;
    c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
  };
  const metal=c.createLinearGradient(-.65,-.62,.6,.9);
  ["#8c5730","#fff6b6","#ad7933","#fddd81","#a06735"].forEach((s,i)=>metal.addColorStop(i/4,s));
  ring(.94,.024,"#c7a36691");
  ring(.8,.05,"#0c1920");
  ring(.8,.026,"#bd9358");
  ring(.68,.19,"#142632");
  for(let i=0;i<80;i++){
    c.rotate(tau/80);
    c.fillStyle=i%5===0? "#f3d48b" : i%2 ? "#8d693b" : "#578485";
    c.fillRect(-.017,.637,.034,i%5===0?.122:.078);
  }
  ring(.595,.022,"#cda660");
  ring(.53,.015,"#665434");
  ring(.435,.145,"#162732");
  for(let i=0;i<16;i++){
    c.rotate(tau/16);
    const r=(i+1)%4===0?.94:(i+1)%2===0?.74:.51;
    c.fillStyle=metal;
    c.beginPath();
    c.moveTo(-.065,.195);c.lineTo(0,r);c.lineTo(.065,.195);c.lineTo(0,.16);
    c.closePath(); c.lineWidth=.018;c.strokeStyle="#17232a";c.stroke();c.fill();
    c.beginPath(); c.moveTo(0,r-.10);c.lineTo(.048,.21);c.lineTo(0,.17);
    c.fillStyle="#85532d"; c.fill();
  }
  c.beginPath();c.arc(0,0,.21,0,tau);c.fillStyle=metal;c.fill();
  ring(.225,.021,"#724628");
  ring(.16,.022,"#6d4626");
  wash(c,0,0,.156,"#faffed","#ffeb8f","#da8123");
  c.globalCompositeOperation="lighter";
  wash(c,0,0,.73,"#ffaf253a","#ffaf2500");
  c.globalCompositeOperation="source-over";
}

// The walkable surface, its lighting, stone aggregate and shallow relief are one draw.
export function pavement(rand: ()=>number, low:boolean, grit:CanvasRenderingContext2D) {
  const s=low?104:192;
  const c=parchment(s*9,s*7);
  c.scale(s,s);
  c.fillStyle="#101820";c.fillRect(0,0,9,7);
  for(let j=0;j<7;j++)for(let i=0;i<9;i++){
    c.save();c.translate(i,j);
    const k=Math.floor(rand()*17)+((i+j)%2?3:0);
    const g=c.createLinearGradient(0,0,.78,1);
    g.addColorStop(0,`rgb(${81+k},${109+k},${120+k})`);
    g.addColorStop(1,`rgb(${58+k},${82+k},${94+k})`);
    c.fillStyle=g;
    const bevel=.065;
    c.beginPath(); c.moveTo(.012,bevel);c.lineTo(bevel,.012);c.lineTo(.97,.012);c.lineTo(.988,.05);
    c.lineTo(.988,.953);c.lineTo(.95,.986);c.lineTo(.06,.986);c.lineTo(.012,.95);
    c.closePath(); c.fill();
    c.strokeStyle="#cde6d795"; c.lineWidth=.012; c.beginPath(); c.moveTo(.017,.941);
    c.lineTo(.017,.065);c.lineTo(.065,.017);c.lineTo(.968,.017);c.stroke();
    c.fillStyle="#26343b99";c.fillRect(.05,.964,.893,.021);
    c.clip();
    for(let v=0;v<7;v++)wash(c,rand(),rand(),.11+rand()*.45,v%2?"#24354665":"#a5c1b038","#28373e00");
    for(let v=0;v<3;v++){
      c.save();c.translate(.5,.5);c.rotate(Math.floor(rand()*4)*tau/4);
      c.beginPath();let x=rand()-.5; c.moveTo(x,-.51);
      for(let w=0;w<5;w++){x+=(rand()-.4)*.127;c.lineTo(x,-.5+.04*w*rand()+.05*w)}
      c.lineWidth=.004+rand()*.009; c.strokeStyle="#11263070";c.stroke();c.restore();
    }
    if(i===4||j===3){
      c.strokeStyle="#e5c08054";c.lineWidth=.012;
      c.strokeRect(.086,.086,.828,.828);
      c.translate(.5,.5);c.rotate(tau/8); c.strokeRect(-.08,-.08,.16,.16);
    }
    c.restore();
  }
  c.save();c.translate(4.5,3.5);
  for (const r of [1.41,1.45,2.39,2.46]){
    c.lineWidth=.015;c.strokeStyle="#eccb86a3";c.beginPath();c.arc(0,0,r,0,tau);c.stroke();
  }
  for (let i=0;i<24;i++){
    c.rotate(tau/24);c.beginPath();c.moveTo(-.16,1.465);c.lineTo(0,2.36);c.lineTo(.16,1.465);
    c.strokeStyle="#ebc17656";c.lineWidth=.012;c.stroke();
  }
  c.restore();
  for (let i=0;i<=9;i++)for(let j=0;j<=7;j++){
    c.save(); c.translate(i,j); c.rotate(tau/8);
    c.fillStyle="#212c32";c.fillRect(-.061,-.061,.122,.122);
    c.fillStyle="#a7834e";c.fillRect(-.038,-.038,.076,.076);
    c.fillStyle="#e1c383";c.fillRect(-.021,-.021,.042,.042);
    c.restore();
  }
  // A narrow band of tesserae sets the playable edge apart from the stairs.
  for(let i=0;i<4;i++) {
    c.save();
    c.translate([0,9,9,0][i],[0,0,7,7][i]);c.rotate(i*tau/4);
    const length=i%2?7:9;
    c.fillStyle="#1a2b35";c.fillRect(0,0,length,.125);
    for(let j=0;j<length*12;j++){
      c.fillStyle=["#ac8c56","#416168","#7c927f","#305460"][j%4];
      c.fillRect(j/12+.004,.023,.073,.072);
    }
    c.fillStyle="#dcc284";c.fillRect(0,.108,length,.014);
    c.restore();
  }
  // Patina, damp edges and drifting moonlight.
  c.globalCompositeOperation="overlay";
  c.globalAlpha=.8;
  for(let j=0;j<7;j+=2)for(let i=0;i<9;i+=2)c.drawImage(grit.canvas,i,j,2,2);
  c.globalCompositeOperation="source-over";c.globalAlpha=1;
  wash(c,4.5,3.25,5.6,"#08223905","#061e3359","#03121ec0");
  for(const [x,z] of [[2,2],[6,2],[2,4],[6,4],[3,1],[5,1]]){
    c.save();c.translate(.52+x,.58+z);c.scale(1,1.17);
    wash(c,0,0,.84,"#04101aff","#050f19b0","#06132500");
    c.restore();
  }
  // Preserve the glow on the seal while breaking up the long sight-lines with
  // cast shadows from the four broken columns and the high rear cloister.
  for(const [x,z] of [[2,2],[6,2],[2,4],[6,4]]){
    c.save();c.translate(x+.5,z+.5);c.rotate(-.43);
    const g=c.createLinearGradient(0,0,0,1.24);
    g.addColorStop(0,"#02101ba1");g.addColorStop(.72,"#05182165");g.addColorStop(1,"#00142600");
    c.fillStyle=g;c.fillRect(-.31,0,.62,1.08);c.restore();
  }
  c.save();c.globalCompositeOperation="screen";c.translate(4.5,3.5);
  c.rotate(.51);c.scale(1.3,6.7);
  wash(c,-.38,0,1.19,"#83d1df34","#5d869500");
  wash(c,-1.57,-.22,.49,"#83d1df26","#46719900");
  c.restore();
  for(let j=0;j<1300;j++){
    const x=rand()*9,z=rand()*7;
    if(Math.min(x,9-x,z,7-z)>1.05) continue;
    c.fillStyle=rand()<.42?"#1925287f":"#58675175";
    const w=.008+rand()**3*.055;c.fillRect(x,z,w,w*.78);
  }
  c.globalCompositeOperation="lighter";
  for(const [x,z] of [[-.13,1.6],[9.13,1.6],[-.13,5.45],[9.13,5.45],[2,-.21],[7,-.21],[3,7.15],[6,7.15]]){
    wash(c,x,z,2.25,"#ff9b33ee","#cf591265","#ea6d090d","#d64b0000");
  }
  c.globalCompositeOperation="source-over";
  c.translate(4.5,3.5);sun(c);
  return painted(c);
}

export function tide(rand:()=>number,low:boolean,contacts:[number,number,number,number][]) {
  const s=low?40:72;
  const c=parchment(s*24,s*20);
  c.scale(s,s);c.translate(8,7);
  c.fillStyle="#081524";c.fillRect(-8,-7,24,20);
  wash(c,2,-.85,10,"#396f78","#12384c","#0b243100");
  wash(c,8,4,8.5,"#255661","#0c3042","#08243f00");
  for(const [x,z] of [[-1.14,1],[9.14,1],[-1.14,5],[9.14,5],[2.5,7],[5.5,7]]) {
    c.save();c.translate(x,z);c.scale(.58,1.5);
    wash(c,0,0,1.6,"#d67f3d","#733e258a","#371c1100");c.restore();
  }
  for(const [x,z,w,d] of contacts){
    c.save();c.translate(x,z);
    c.scale(.37+w,.28+d);
    wash(c,0,0,1.1,"#020c16c0","#020c16a1","#03121b00");c.restore();
    c.save();c.translate(x,z+.27);c.scale(w*.66,d+.67);
    wash(c,0,0,.88,"#02122090","#02131a00");c.restore();
  }
  const g=grain(rand);
  c.globalCompositeOperation="overlay";c.globalAlpha=.72;
  for(let j=-7;j<13;j+=2)for(let i=-8;i<16;i+=6)c.drawImage(g.canvas,i,j,6,2);
  c.globalAlpha=1;c.globalCompositeOperation="source-over";
  for(let i=0;i<7300;i++){
    const x=rand()*23-7.5,z=rand()*19-6.5;
    c.fillStyle=rand()<.66?"#0211256a":rand()<.94?"#66aac327":"#a7d9df69";
    c.fillRect(x,z,.019+rand()**3*.36,.005+rand()**2*.023);
  }
  for (const [x,z,w,d] of contacts){
    const size=(w+d)*.25;
    c.save();c.translate(x,z);
    for(let i=0;i<9;i++){
      const a=tau*rand(),r=size*(1.24+rand()**2*.9);
      c.lineWidth=.008+rand()*.012;c.strokeStyle=rand()>.27?"#51919866":"#94ccca76";
      c.beginPath();c.ellipse(0,0,r,r*.91,0,a,a+.12+rand()*.88);c.stroke();
    }
    c.restore();
    for(let i=0;i<22;i++){
      c.fillStyle=i%4?"#07202a9e":"#73bbcd60";
      c.fillRect(x+(rand()-.5)*w*1.55,z+d*.49+rand()*.88,.015+rand()**2*.146,.009+rand()*.015);
    }
  }
  for (const [x,z] of [[-.95,1],[8.95,1],[-.95,5],[8.95,5],[2.5,7],[5.5,7]]) {
    for(let i=0;i<62;i++){
      c.fillStyle=rand()<.5?"#ffdaa36b":"#ff994a51";
      c.fillRect(x+(rand()-.5)*rand()*.96,z+.35+rand()**2*2,.02+rand()*.18,.014);
    }
  }
  // Fade the rectangular texture into the same deep blue as the scene's horizon.
  for(const [x,z,angle,w] of [[-8,-7,0,24],[16,-7,tau/4,20],[16,13,tau/2,24],[-8,13,3*tau/4,20]]){
    c.save();c.translate(x,z);c.rotate(angle);
    const g=c.createLinearGradient(0,0,0,3.25);
    g.addColorStop(0,"#07131f");g.addColorStop(1,"#07131f00");
    c.fillStyle=g;c.fillRect(0,0,w,3.25);c.restore();
  }
  return painted(c);
}
