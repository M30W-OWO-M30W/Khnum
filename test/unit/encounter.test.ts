import {it,expect} from 'vitest'
import {act,alive,byId,canHit,clear,enemyMove,enemyStrike,key,nextRound,reach,selected,start,wall,type State} from '../../src/encounter/rules'
const click=(s:State,x:number,z:number)=>act(s,{x,z})
const foes=(s:State)=>{
  s.phase='enemy'
  for(const f of alive(s,'enemy')){enemyMove(s,f);enemyStrike(s,f)}
  nextRound(s)
}
it('honors movement, obstacles, action costs and auto-selection',()=>{
  const s=start()
  expect(click(s,4,3)).toBeUndefined()
  expect(click(s,1,5)?.kind).toBe('walk')
  expect(click(s,1,4)?.kind).toBe('walk')
  expect(click(s,1,3)?.kind).toBe('strike')
  expect(byId(s,'guard-west').hp).toBe(3)
  expect(selected(s).role).toBe('ranger')
  expect(click(s,5,6)).toBeUndefined()
  expect(selected(s).ap).toBe(3)
})
it('awakens the boss only when a hero stops on the seal',()=>{
  const s=start()
  expect(wall(s,{x:4,z:1})).toBe(true)
  click(s,4,4);click(s,4,3)
  expect(s.gate).toBe(true)
  expect(clear(s,{x:4,z:0},{x:4,z:3})).toBe(true)
  expect(clear(s,{x:2,z:0},{x:2,z:5})).toBe(false)
})
it('a real legal action sequence wins even when enemies fight back',()=>{
  const s=start()
  click(s,4,4);click(s,4,3);click(s,4,2)
  click(s,4,4);click(s,4,0);click(s,4,0)
  foes(s)
  const boss=byId(s,'warden')
  for(const hero of alive(s,'party')){
    click(s,hero.x,hero.z)
    while(s.phase==='player'&&hero.ap&&canHit(s,hero,boss))click(s,boss.x,boss.z)
  }
  expect(s.phase).toBe('won')
  expect(click(s,4,5)).toBeUndefined()
})
it('allows a flask once and resolves a loss if the player waits',()=>{
  const s=start();foes(s);foes(s)
  const target=alive(s,'party').find(u=>u.hp<u.max)!
  click(s,target.x,target.z)
  expect(act(s,'heal')?.kind).toBe('heal')
  expect(act(s,'heal')).toBeUndefined()
  for(let i=0;i<10&&s.phase==='player';i++)foes(s)
  expect(s.phase).toBe('lost')
})
it('keeps paths contiguous, in bounds, and clear of all units',()=>{
  const s=start()
  for(const u of s.units)for(const path of reach(s,u).values()){
    let prev={x:u.x,z:u.z}
    for(const p of path){
      expect(Math.abs(prev.x-p.x)+Math.abs(prev.z-p.z)).toBe(1)
      expect(wall(s,p)||s.units.some(v=>key(v)===key(p))).toBe(false);prev=p
    }
  }
})
