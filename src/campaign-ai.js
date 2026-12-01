/* Adapter for the shared AI LAB brains on campaign floor 1.
   Uses campaign bodies, weapons, damage and session timing; no independent simulation. */
(function(root){
    'use strict';
    const World=typeof module!=='undefined'&&module.exports?require('./world.js'):root.GameWorld;
    const AI=typeof module!=='undefined'&&module.exports?require('./shooter-ai.js'):root.ShooterAI;
    function create(x,y,type,id,seed){
        return Object.assign(AI.create(x,y,World.seeded((seed^Math.imul(id,7919))>>>0),type),
            {id,ai:true,color:AI.profiles[type].color,hitFlash:0,isTutorialEnemy:false});
    }
    function update(e,player,enemies,walls,nav,fire,strike){
        const others=enemies.filter(o=>o!==e&&o.hp>0);
        const env={
            clear:(x,y,tx,ty)=>World.clearLine(x,y,tx,ty,walls,3),
            blocked:(x,y,r)=>World.circleBlocked(x,y,r,walls),
            reachable:(x,y,tx,ty)=>{
                const a=nav.nearest(x,y),b=nav.nearest(tx,ty);
                return a>=0&&b>=0&&(nav.connected||nav.distances(a)[b]>=0);
            },
            waypoint:nav.waypoint,move:(body,dx,dy)=>World.moveBody(body,dx,dy,walls),fire,
            strike:body=>Math.hypot(body.x-player.x,body.y-player.y)<body.radius+player.radius+10&&
                World.clearLine(body.x,body.y,player.x,player.y,walls,3)&&strike(body),
            canAttack:body=>{
                // Local attack budget, not a global queue that locks an entire large floor.
                const active=others.filter(o=>o.ai&&Math.hypot(o.x-body.x,o.y-body.y)<900&&['aim','burst','lunge'].includes(o.state));
                if(active.length>=2||active.some(o=>(o.type==='rusher')===(body.type==='rusher')))return false;
                return body.type==='rusher'||!others.some(o=>World.segmentCircle(body.x,body.y,body.lastSeen.x,body.lastSeen.y,o,8)!==null);
            }
        };
        AI.update(e,player,env,1/60);
    }
    function separate(enemies,walls){
        for(let i=0;i<enemies.length;i++)for(let j=i+1;j<enemies.length;j++){
            const a=enemies[i],b=enemies[j];if(!a.ai||!b.ai||a.hp<=0||b.hp<=0)continue;
            const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),gap=a.radius+b.radius+6-d;
            if(gap<=0)continue;
            const nx=d?dx/d:1,ny=d?dy/d:0,shift=Math.min(gap/2,3);
            World.moveBody(a,-nx*shift,-ny*shift,walls);World.moveBody(b,nx*shift,ny*shift,walls);
        }
    }
    function advanceBullet(b,player,enemies,walls){
        const x=b.x,y=b.y,tx=x+b.speedX,ty=y+b.speedY;
        let hit=1,consumed=false,victim=null;
        for(const w of walls){const t=World.segmentRect(x,y,tx,ty,w,b.radius);
            if(t!==null&&t<=hit){hit=t;consumed=true;}}
        for(const target of [player,...enemies.filter(e=>e.id!==b.ownerId&&e.hp>0)]){
            const t=World.segmentCircle(x,y,tx,ty,target,b.radius);
            if(t!==null&&t<hit){hit=t;victim=target;consumed=true;}
        }
        b.x=x+(tx-x)*hit;b.y=y+(ty-y)*hit;
        return {consumed,hitPlayer:victim===player};
    }
    const api={create,update,separate,advanceBullet};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;
    else root.CampaignAI=api;
})(globalThis);
