const {test}=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../src/campaign-ai.js');
const World=require('../src/world.js');
const Campaign=require('../src/levels.js');
test('campaign brain advances with seconds converted from fixed ticks and no instant fire',()=>{
 const walls=Campaign.geometry(0,1600,1000),nav=World.navigation(1600,1000,walls);
 const e=AI.create(900,500,'shooter',1,3),player={x:500,y:500,radius:15,hp:100};let shots=0;
 for(let i=0;i<30;i++)AI.update(e,player,[e],walls,nav,()=>shots++,()=>true);
 assert.equal(shots,0);
 for(let i=0;i<100;i++)AI.update(e,player,[e],walls,nav,()=>shots++,()=>true);
 assert.ok(shots>=3);assert.ok(!World.circleBlocked(e.x,e.y,e.radius,walls));
});
test('campaign AI bullets sweep walls before player, allies stop bullets without damage',()=>{
 const player={x:100,y:100,radius:15,hp:100};
 const bullet=()=>({x:200,y:100,speedX:-150,speedY:0,radius:4,ownerId:1});
 let b=bullet();assert.deepEqual(AI.advanceBullet(b,player,[],[{x:140,y:30,width:5,height:200}]),{consumed:true,hitPlayer:false});
 assert.ok(b.x>140);
 b=bullet();assert.equal(AI.advanceBullet(b,player,[{x:155,y:100,radius:20,id:2,hp:50}],[]).hitPlayer,false);
 b=bullet();assert.equal(AI.advanceBullet(b,player,[],[]).hitPlayer,true);
});
test('local attack budgets do not let distant enemies freeze a large campaign floor',()=>{
 const walls=Campaign.geometry(0,3600,2200),nav=World.navigation(3600,2200,walls);
 const e=AI.create(900,500,'heavy',1,9),far=AI.create(2700,500,'shooter',2,9);
 e.state='approach';e.lastSeen={x:500,y:500};far.state='aim';
 AI.update(e,{x:500,y:500,hp:100},[e,far],walls,nav,()=>{},()=>true);
 assert.equal(e.state,'aim');
});
