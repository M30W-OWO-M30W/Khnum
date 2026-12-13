// Self-contained tactics for the monastery. The Foundry scene always uses PF2e instead.
export type Role = 'knight'|'ranger'|'guard'|'warden'
export type Pos = {x: number, z: number}
export interface Unit extends Pos {
  id: string
  role: Role
  team: 'party'|'enemy'
  name: string
  hp: number
  max: number
  ap: number
  range: number
  power: number
  flask: boolean
}
export type Phase = 'player'|'enemy'|'won'|'lost'
export interface State {
  phase: Phase
  round: number
  selected: string
  units: Unit[]
  gate: boolean
  line: string
}
export type Action =
  | {kind:'walk', id:string, path:Pos[], opens:boolean}
  | {kind:'strike', id:string, target:string, damage:number, down:boolean}
  | {kind:'heal',id:string}
const ally = (r:Role) => r==='knight'||r==='ranger'
export function unit(id:string, role:Role, name:string, x:number, z:number, hp:number, power:number, range=1):Unit {
  return {id,role,name,x,z,power,hp,max:hp,range,ap:ally(role)?3:0,team:ally(role)?'party':'enemy',flask:ally(role)}
}
export function start():State {
  return {phase:'player',round:1,gate:false,selected:'knight',line:'Choose a lit stone to move. Reach the gold seal in the center.',units:[
    unit('knight','knight','Alden',3,6,14,3),
    unit('ranger','ranger','Iria',5,6,10,2,4),
    unit('guard-west','guard','West sentinel',1,3,6,2),
    unit('guard-east','guard','East sentinel',7,3,6,2),
    unit('warden','warden','The Warden',4,0,15,4)
  ]}
}
export const key = (p:Pos)=>p.x+','+p.z
export const at = (s:State,p:Pos)=>s.units.find(u=>u.hp>0 && u.x===p.x && u.z===p.z)
export const byId = (s:State,id:string)=>s.units.find(u=>u.id===id)!
export const selected = (s:State)=>byId(s,s.selected)
export const dist = (a:Pos,b:Pos)=>Math.abs(a.x-b.x)+Math.abs(a.z-b.z)
const stones=new Set(['2,2','6,2','2,4','6,4','3,1','5,1'])
export const inside=(p:Pos)=>Number.isInteger(p.x)&&Number.isInteger(p.z)&&p.x>=0&&p.x<=8&&p.z>=0&&p.z<=6
export const wall=(s:State,p:Pos)=>!inside(p)||stones.has(key(p))||(!s.gate&&key(p)==='4,1')
export const awake=(s:State,u:Unit)=>u.role!=='warden'||s.gate
// Traverse the supercover of a segment between two cell centres. Crossing a
// corner between two solids also blocks sight. Other characters never block.
export function clear(s:State,a:Pos,b:Pos) {
  const dx=Math.abs(b.x-a.x),dz=Math.abs(b.z-a.z),sx=Math.sign(b.x-a.x),sz=Math.sign(b.z-a.z)
  let x=a.x,z=a.z,i=0,j=0
  while(i<dx||j<dz) {
    const p=(1+2*i)*dz-(1+2*j)*dx
    if(!p && wall(s,{x:x+sx,z}) && wall(s,{x,z:z+sz}))return false
    if(p<=0){i++;x+=sx}
    if(p>=0){j++;z+=sz}
    if(wall(s,{x,z}))return false
  }
  return true
}
export const canHit=(s:State,u:Unit,v:Unit)=>u.hp>0&&v.hp>0&&u.team!==v.team&&awake(s,u)&&awake(s,v)&&
  Math.max(Math.abs(u.x-v.x),Math.abs(u.z-v.z))<=u.range&&clear(s,u,v)
export function reach(s:State,u:Pos,steps=3) {
  const q:{pos:Pos,path:Pos[]}[]=[{pos:u,path:[]}]
  const out=new Map<string,Pos[]>()
  for(let i=0;i<q.length;i++){
    const {pos,path}=q[i]
    if(path.length>=steps) continue
    for(const [dx,dz] of [[0,-1],[1,0],[0,1],[-1,0]]){
      const p={x:pos.x+dx,z:pos.z+dz},k=key(p)
      if(wall(s,p)||at(s,p)||out.has(k)||key(u)===k)continue
      const next=[...path,p]
      out.set(k,next);q.push({pos:p,path:next})
    }
  }
  return out
}
export const alive=(s:State,team:Unit['team'])=>s.units.filter(u=>u.team===team&&u.hp>0)
function available(s:State){return alive(s,'party').find(u=>u.ap>0)}
function walk(s:State,u:Unit,path:Pos[]):Action {
  const goal=path[path.length-1]
  u.x=goal.x;u.z=goal.z
  const opens=!s.gate && u.team==='party' && u.x===4 && u.z===3
  if(opens)s.gate=true
  s.line=opens?'The seal breaks. The Warden awakens.':u.name+' moved '+path.length+' '+(path.length===1?'square.':'squares.')
  return {kind:'walk',id:u.id,path,opens}
}
function strike(s:State,u:Unit,v:Unit):Action {
  const damage=Math.min(v.hp,u.power);v.hp-=damage
  s.line=u.name+' hit '+v.name+' for '+damage+'.'+(!v.hp?' '+v.name+' fell.':'')
  if(!v.hp&&v.role==='warden'){s.phase='won';s.line='The bell falls silent. The sentinels are released.'}
  if(!alive(s,'party').length){s.phase='lost';s.line='The Warden holds the chapel.'}
  return {kind:'strike',id:u.id,target:v.id,damage,down:!v.hp}
}
export function act(s:State,p:Pos|'heal'):Action|undefined {
  if(s.phase!=='player')return
  const u=selected(s),v=p==='heal'?undefined:at(s,p)
  if(v?.team==='party'){
    s.selected=v.id;s.line=v.ap?v.name+' is ready.':v.name+' has no actions left.'
    return
  }
  if(!u?.hp||!u.ap){s.line='Select a companion with actions left or end the turn.';return}
  let result:Action
  if(p==='heal'){
    if(!u.flask||u.hp>=u.max){s.line='The flask restores lost health once per encounter.';return}
    const n=Math.min(u.max-u.hp,6)
    u.hp+=n;u.flask=false;s.line=u.name+' recovered '+n+' health.'
    result={kind:'heal',id:u.id}
  }else if(v){
    if(!awake(s,v)){s.line='Stand on the central seal to break the Warden’s protection.';return}
    if(!canHit(s,u,v)){s.line='Target out of reach or behind stone. Move closer.';return}
    result=strike(s,u,v)
  }else{
    const path=reach(s,u).get(key(p))
    if(!path){s.line='Choose a lit stone within three steps.';return}
    result=walk(s,u,path)
  }
  u.ap--
  if(s.phase==='player'&&!u.ap){
    const next=available(s)
    if(next)s.selected=next.id
    else s.phase='enemy'
  }
  return result
}
export function enemyMove(s:State,u:Unit):Action|undefined {
  if(s.phase!=='enemy'||!u.hp||!awake(s,u))return
  const party=alive(s,'party')
  if(party.some(v=>canHit(s,u,v)))return
  const routes=reach(s,u,63)
  let best:Pos[]|undefined
  for(const path of routes.values()){
    if(party.some(v=>canHit(s,{...u,...path[path.length-1]},v))){best=path;break}
  }
  if(best)return walk(s,u,best.slice(0,2))
}
export function enemyStrike(s:State,u:Unit):Action|undefined {
  if(s.phase!=='enemy'||!u.hp)return
  const v=alive(s,'party').filter(v=>canHit(s,u,v)).sort((a,b)=>a.hp-b.hp)[0]
  if(v)return strike(s,u,v)
}
export function nextRound(s:State){
  if(s.phase!=='enemy')return
  s.round++;s.phase='player'
  const party=alive(s,'party')
  for(const u of party)u.ap=3
  if(!selected(s).hp)s.selected=party[0].id
  s.line='Your party has three actions each.'
}
