import {test} from 'vitest'; import {Mind,STEP} from '../src/fish/mind';
const world=()=>{const solids:any[]=[[-0.3,0.12,-0.28,0.12],[-0.12,0.1,-0.33,0.1],[0.36,0.11,-0.3,0.11],[0.06,0.105,-0.22,0.045]];for(let i=0;i<60;i++){const a=i*2.4,r=0.1+0.05*Math.sin(i*5.1);solids.push([-0.28+Math.cos(a)*r,0.1+0.14*(i/60),-0.3+Math.sin(a)*r*0.7,0.022]);}return{solids,host:{at:[0.06,0.17,-0.22] as any,radius:0.07,top:0.2}}};
test('d',()=>{const m=new Mind(world(),6);
 const T:any={};let gl=0,cr=0; for(let i=0;i<600*60;i++){m.step();for(const f of m.fish){const k=f.kind+':'+f.state;(T[k]??=[0,0,0])[0]++;T[k][1]+=f.u;T[k][2]=Math.max(T[k][2],f.u)}}
 for(const k in T)console.log(k,(T[k][0]/600/60).toFixed(2),(T[k][1]/T[k][0]).toFixed(2),T[k][2].toFixed(2));
 m.setNight(1);for(let i=0;i<120*60;i++)m.step();
 for(const f of m.fish)console.log(f.id,f.asleep,f.state,f.p.map(v=>v.toFixed(3)).join(),f.nook.map(v=>v.toFixed(3)).join(),f.u.toFixed(2),f.hovering)})
