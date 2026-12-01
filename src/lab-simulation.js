/* Test-room simulation only. Campaign never loads this module. */
(function (root) {
    'use strict';
    const World = typeof module !== 'undefined' && module.exports ? require('./world.js') : root.GameWorld;
    const AI = typeof module !== 'undefined' && module.exports ? require('./shooter-ai.js') : root.ShooterAI;
    const scenes = {
        cover: { name: 'Укрытия', blocks: [[650,250,110,210],[900,620,200,95],[300,680,140,90]] },
        open: { name: 'Открытая дуэль', blocks: [] },
        search: { name: 'Поиск за перегородками', blocks: [[650,100,100,270],[650,630,100,270],[970,650,80,220],[300,240,120,110]] },
        corridor: { name: 'Узкие проходы', blocks: [[550,150,650,80],[550,770,650,80],[720,380,100,240]] }
    };
    function create({ seed = 1, scene = 'cover', type = 'shooter', encounter = 'solo' } = {}) {
        if (!Object.hasOwn(scenes, scene)) throw new RangeError('Unknown lab scene: ' + scene);
        if (!Object.hasOwn(AI.profiles, type)) throw new RangeError('Unknown lab enemy: ' + type);
        if (!['solo','pair','mixed'].includes(encounter)) throw new RangeError('Unknown lab encounter: ' + encounter);
        const W=1600,H=1000;
        const walls=[{x:0,y:0,width:W,height:25},{x:0,y:H-25,width:W,height:25},
            {x:0,y:0,width:25,height:H},{x:W-25,y:0,width:25,height:H},
            ...scenes[scene].blocks.map(([x,y,width,height])=>({x,y,width,height}))];
        const nav=World.navigation(W,H,walls,32);
        const types=encounter==='mixed'?['shooter','flanker','heavy','rusher']:encounter==='pair'?[type,type]:[type];
        const positions=[[1000,500],[1200,300],[1200,730],[900,110]];
        const enemies=types.map((kind,i)=>{
            const [x,y]=positions[i];
            const e=AI.create(x,y,World.seeded((seed+i*7919)>>>0),kind);e.id=i+1;return e;
        });
        const sim={ player:{x:430,y:500,radius:17,hp:100}, enemies,walls,nav,bullets:[],traces:[],time:0,cooldown:0 };
        const blocked=(x,y,r)=>x<25+r||y<25+r||x>W-25-r||y>H-25-r||World.circleBlocked(x,y,r,walls);
        function bullet(x,y,angle,friendly,owner=null){
            const speed=friendly?950:owner.profile.bulletSpeed;
            sim.bullets.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,
                friendly,owner,damage:friendly?25:owner.profile.damage,life:2.5});
        }
        function damagePlayer(amount,god){if(!god)sim.player.hp=Math.max(0,sim.player.hp-amount);}
        let god=true;
        const env={
            clear:(x,y,tx,ty)=>World.clearLine(x,y,tx,ty,walls,3), blocked,
            waypoint:nav.waypoint,
            reachable:(x,y,tx,ty)=>{
                const start=nav.nearest(x,y),end=nav.nearest(tx,ty);
                return start>=0&&end>=0&&(nav.connected||nav.distances(start)[end]>=0);
            },
            move:(e,dx,dy)=>World.moveBody(e,dx,dy,walls),
            fire:(e,angle)=>bullet(e.x,e.y,angle,false,e),
            strike:e=>{
                if(Math.hypot(e.x-sim.player.x,e.y-sim.player.y)>e.radius+sim.player.radius+10||
                    !env.clear(e.x,e.y,sim.player.x,sim.player.y))return false;
                damagePlayer(e.profile.damage,god);return true;
            },
            canAttack:e=>{
                const others=enemies.filter(o=>o!==e&&o.hp>0);
                const active=others.filter(o=>['aim','burst','lunge'].includes(o.state));
                if(active.length>=2||active.some(o=>(o.type==='rusher')===(e.type==='rusher')))return false;
                if(e.type==='rusher')return true;
                return !others.some(o=>World.segmentCircle(e.x,e.y,e.lastSeen.x,e.lastSeen.y,o,8)!==null);
            }
        };
        function separate(){
            for(let i=0;i<enemies.length;i++)for(let j=i+1;j<enemies.length;j++){
                const a=enemies[i],b=enemies[j];if(a.hp<=0||b.hp<=0)continue;
                const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),gap=a.radius+b.radius+6-d;
                if(gap<=0)continue;
                const nx=d?dx/d:1,ny=d?dy/d:0,shift=Math.min(gap/2,3);
                World.moveBody(a,-nx*shift,-ny*shift,walls);World.moveBody(b,nx*shift,ny*shift,walls);
            }
        }
        function step(dt,input={}){
            if(sim.player.hp<=0||enemies.every(e=>e.hp<=0))return;
            god=input.god!==false;
            sim.time+=dt;sim.cooldown=Math.max(0,sim.cooldown-dt);
            const dx=input.dx||0,dy=input.dy||0,length=Math.hypot(dx,dy);
            if(length)World.moveBody(sim.player,dx/length*280*dt,dy/length*280*dt,walls);
            if(input.fire&&sim.cooldown===0){
                bullet(sim.player.x,sim.player.y,Math.atan2(input.aimY-sim.player.y,input.aimX-sim.player.x),true);
                sim.cooldown=0.22;
            }
            for(const e of enemies)AI.update(e,sim.player,env,dt);
            separate();
            for(let i=sim.bullets.length-1;i>=0;i--){
                const b=sim.bullets[i],tx=b.x+b.vx*dt,ty=b.y+b.vy*dt;
                let hit=1,collision=false,victim=null;
                for(const wall of walls){const t=World.segmentRect(b.x,b.y,tx,ty,wall,3);
                    if(t!==null&&t<=hit){hit=t;collision=true;}}
                // Allies block hostile bullets without taking damage. No shooting through bodies.
                const targets=b.friendly?enemies:[sim.player,...enemies.filter(e=>e!==b.owner)];
                for(const target of targets){
                    if(target.hp<=0)continue;
                    const t=World.segmentCircle(b.x,b.y,tx,ty,target,3);
                    if(t!==null&&t<hit){hit=t;collision=true;victim=target;}
                }
                const x=b.x+(tx-b.x)*hit,y=b.y+(ty-b.y)*hit;
                sim.traces.push({x:b.x,y:b.y,tx:x,ty:y,life:0.1,friendly:b.friendly});
                b.x=x;b.y=y;b.life-=dt;
                if(victim){if(b.friendly)victim.hp=Math.max(0,victim.hp-b.damage);
                    else if(victim===sim.player)damagePlayer(b.damage,god);}
                if(collision||b.life<=0)sim.bullets.splice(i,1);
            }
            sim.traces=sim.traces.filter(t=>(t.life-=dt)>0).slice(-160);
        }
        return Object.assign(sim,{step});
    }
    const api={create,scenes};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;
    else root.GameLab=api;
})(globalThis);
