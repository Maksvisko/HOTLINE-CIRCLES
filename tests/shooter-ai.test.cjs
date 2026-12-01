const {test}=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../src/shooter-ai.js');
const World=require('../src/world.js');
function harness(seed=1,cover=false){
    const walls=[{x:0,y:0,width:1600,height:25},{x:0,y:975,width:1600,height:25},
        {x:0,y:0,width:25,height:1000},{x:1575,y:0,width:25,height:1000},
        ...(cover?[{x:650,y:250,width:110,height:210},{x:900,y:620,width:200,height:95}]:[])];
    const nav=World.navigation(1600,1000,walls);
    const e=AI.create(1000,500,World.seeded(seed)), p={x:600,y:500,hp:100},shots=[];
    let time=0;
    const env={clear:(x,y,tx,ty)=>World.clearLine(x,y,tx,ty,walls,3),
        blocked:(x,y,r)=>x<r+25||y<r+25||x>1575-r||y>975-r||World.circleBlocked(x,y,r,walls),
        waypoint:nav.waypoint,move:(e,x,y)=>World.moveBody(e,x,y,walls),
        fire:(e,angle)=>shots.push({time,angle,state:e.state,x:e.x,y:e.y})};
    const tick=()=>{time+=1/60;AI.update(e,p,env,1/60);assert.ok(!World.circleBlocked(e.x,e.y,e.radius,walls));};
    const until=predicate=>{for(let i=0;i<1800&&!predicate();i++)tick();assert.ok(predicate(),'state not reached: '+e.state);};
    const advance=n=>{for(let i=0;i<n;i++)tick();};
    return {e,p,shots,tick,until,advance,walls,env};
}
test('reaction and telegraph precede bounded burst; recover gives player a real pause',()=>{
    const h=harness();h.until(()=>h.shots.length>0);
    assert.ok(h.shots[0].time>=0.7);
    h.until(()=>h.e.state==='recover');
    assert.ok(h.shots.length>=3&&h.shots.length<=4);
    for(let i=1;i<h.shots.length;i++)assert.ok(h.shots[i].time-h.shots[i-1].time>=0.15);
    const count=h.shots.length;h.advance(40);assert.equal(h.shots.length,count);
    h.until(()=>h.e.state==='relocate');assert.ok(h.e.goal);
    const old={x:h.e.x,y:h.e.y};h.advance(20);
    assert.ok(Math.hypot(old.x-h.e.x,old.y-h.e.y)>20);
});
test('no sight means no live target knowledge or shots; memory expires and reacquisition reacts',()=>{
    const h=harness();h.advance(1);const seen={...h.e.lastSeen};
    h.env.clear=()=>false;h.p.x=100;h.p.y=100;h.advance(60);
    assert.deepEqual(h.e.lastSeen,seen);assert.equal(h.shots.length,0);
    assert.equal(h.e.state,'search');h.advance(250);
    assert.equal(h.e.state,'idle');assert.equal(h.e.lastSeen,null);
    h.env.clear=()=>true;h.p.x=h.e.x-300;h.p.y=h.e.y;h.tick();
    assert.equal(h.e.state,'react');assert.equal(h.shots.length,0);
});
test('burst locks aim; losing LOS immediately interrupts it',()=>{
    const h=harness();h.until(()=>h.e.state==='burst');const locked=h.e.aim;
    h.p.y+=100;h.until(()=>h.shots.length>0);
    assert.ok(Math.abs(h.shots[0].angle-locked)<=0.06);
    h.env.clear=()=>false;const before=h.shots.length;h.advance(60);
    assert.equal(h.shots.length,before);assert.equal(h.e.state,'search');
});
test('damage provokes bounded reposition decisions, not frame-by-frame random jitter',()=>{
    const h=harness();h.until(()=>h.e.state==='recover');h.e.hp-=25;h.tick();
    assert.equal(h.e.state,'relocate');const goal=h.e.goal;
    h.e.hp-=10;h.advance(10);assert.equal(h.e.goal,goal);
    h.e.hp=0;const snapshot=JSON.stringify({...h.e,random:null});h.advance(60);
    assert.equal(JSON.stringify({...h.e,random:null}),snapshot);
});
test('seeds vary sensible actions, same seed replays; cover paths stay collision-free',()=>{
    function replay(seed){const h=harness(seed,true);h.p.x=430;
        h.advance(1200);return {x:h.e.x,y:h.e.y,shots:h.shots,history:h.e.history};}
    assert.deepEqual(replay(3),replay(3));
    assert.notDeepEqual(replay(3),replay(9));
    for(let seed=1;seed<=12;seed++){
        const h=harness(seed,true);h.p.x=430;h.advance(1200);assert.ok(h.shots.length>0);
    }
});
