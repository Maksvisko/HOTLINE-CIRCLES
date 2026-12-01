const {test}=require('node:test');
const assert=require('node:assert/strict');
const Lab=require('../src/lab-simulation.js');
const World=require('../src/world.js');
const AI=require('../src/shooter-ai.js');
const run=(sim,n,input={})=>{for(let i=0;i<n;i++)sim.step(1/60,input);};

test('all rooms, roles and encounters have safe connected layouts and bounded actors',()=>{
    for(const scene of Object.keys(Lab.scenes))for(const type of Object.keys(AI.profiles))for(const encounter of ['solo','pair','mixed']){
        const s=Lab.create({scene,type,encounter,seed:7});assert.ok(s.nav.connected,scene);
        assert.equal(s.enemies.length,encounter==='mixed'?4:encounter==='pair'?2:1);
        for(let i=0;i<600;i++){
            s.step(1/60);
            for(const e of [s.player,...s.enemies]){
                assert.ok(!World.circleBlocked(e.x,e.y,e.radius,s.walls),`${scene}/${type}/${encounter}/${i}`);
                assert.ok(Number.isFinite(e.x)&&Number.isFinite(e.y));
            }
            const active=s.enemies.filter(e=>e.hp>0&&e.type!=='rusher'&&['aim','burst'].includes(e.state));
            assert.ok(active.length<=1,'ranged enemies must take turns');
        }
        assert.equal(s.player.hp,100);assert.ok(s.traces.length<=160);
    }
});
test('group reset replays exactly; all types have independent RNG and observation state',()=>{
    function replay(){const s=Lab.create({encounter:'mixed',scene:'search',seed:42});run(s,720);
        return s.enemies.map(e=>({x:e.x,y:e.y,hp:e.hp,history:e.history,goal:e.goal}));}
    assert.deepEqual(replay(),replay());
    const s=Lab.create({encounter:'mixed'});
    s.enemies[0].lastSeen={x:100,y:100};assert.equal(s.enemies[1].lastSeen,null);
    assert.notEqual(s.enemies[0].random,s.enemies[1].random);
});
test('nearest enemy is hit, dead bodies do not shield, allies stop hostile bullets',()=>{
    const s=Lab.create({scene:'open',encounter:'pair'});
    s.enemies.forEach(e=>{e.state='recover';e.timer=100;});
    Object.assign(s.enemies[0],{x:700,y:500});Object.assign(s.enemies[1],{x:850,y:500});
    run(s,18,{fire:true,aimX:1000,aimY:500});
    assert.equal(s.enemies[0].hp,50);assert.equal(s.enemies[1].hp,75);
    s.enemies[0].hp=0;s.cooldown=0;s.bullets=[];
    run(s,30,{fire:true,aimX:1000,aimY:500});assert.ok(s.enemies[1].hp<75);
    const t=Lab.create({scene:'open',encounter:'pair'});
    Object.assign(t.enemies[0],{x:1000,y:500,state:'recover',timer:100});
    Object.assign(t.enemies[1],{x:700,y:500,state:'recover',timer:100});
    t.bullets.push({x:950,y:500,vx:-480,vy:0,friendly:false,owner:t.enemies[0],damage:8,life:2});
    run(t,60,{god:false});assert.equal(t.player.hp,100);assert.equal(t.enemies[1].hp,75);
});
test('melee respects walls, damage toggle and one hit per lunge',()=>{
    for(const god of [true,false]){
        const s=Lab.create({scene:'open',type:'rusher'}),e=s.enemies[0];
        Object.assign(e,{x:500,y:500});run(s,85,{god});
        assert.equal(s.player.hp,god?100:86);
    }
    const s=Lab.create({scene:'corridor',type:'rusher'});
    // Isolate an ongoing lunge into the middle block; it must not hit through it.
    Object.assign(s.player,{x:690,y:500});Object.assign(s.enemies[0],{x:850,y:500,state:'lunge',timer:0.24,aim:Math.PI,lastSeen:{x:690,y:500},memory:16});
    run(s,20,{god:false});assert.equal(s.player.hp,100);
});
test('invalid settings fail explicitly',()=>{
    assert.throws(()=>Lab.create({scene:'missing'}),RangeError);
    assert.throws(()=>Lab.create({type:'missing'}),RangeError);
    assert.throws(()=>Lab.create({encounter:'missing'}),RangeError);
});

test('mixed group keeps taking turns instead of deadlocking behind an ally',()=>{
    const s=Lab.create({scene:'open',encounter:'mixed'}),attacks=[0,0,0,0];
    for(let i=0;i<3600;i++){
        const states=s.enemies.map(e=>e.state);s.step(1/60);
        s.enemies.forEach((e,j)=>{if(['burst','lunge'].includes(e.state)&&states[j]!==e.state)attacks[j]++;});
    }
    assert.ok(attacks.every(n=>n>=2),String(attacks));
});

test('real room search visits neighbours, resumes patrol and can discover the player again',()=>{
    const s=Lab.create({scene:'search'}),e=s.enemies[0];
    Object.assign(s.player,{x:1000,y:300});s.step(1/60);assert.equal(e.visible,true);
    Object.assign(s.player,{x:60,y:940});
    const states=new Set();let reachedPatrol=false;
    for(let i=0;i<1800;i++){
        s.step(1/60);states.add(e.state);
        if(e.state==='patrol')reachedPatrol=true;
        if(!reachedPatrol){assert.equal(e.visible,false);assert.deepEqual(e.lastSeen,{x:1000,y:300});}
        if(reachedPatrol&&e.visible)break;
    }
    for(const state of ['search','inspect','sweep','patrol','react'])assert.ok(states.has(state),state);
    assert.equal(e.state,'react');
    assert.deepEqual(e.lastSeen,{x:60,y:940});
});
