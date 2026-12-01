/* Isolated development room. Campaign state is never loaded or modified. */
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const canvas = $('labCanvas'), ctx = canvas.getContext('2d'), W = 1600, H = 1000;
    const keys = new Set(), mouse = { x: 1000, y: 500, held: false };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let seed = 1, player, enemy, walls, nav, bullets, traces, cooldown, paused = false, time = 0;
    function reset() {
        const border = [{ x: 0, y: 0, width: W, height: 25 }, { x: 0, y: H-25, width: W, height: 25 },
            { x: 0, y: 0, width: 25, height: H }, { x: W-25, y: 0, width: 25, height: H }];
        walls = [...border, ...($('scenario').value === 'cover' ? [
            { x: 650, y: 250, width: 110, height: 210 }, { x: 900, y: 620, width: 200, height: 95 },
            { x: 300, y: 680, width: 140, height: 90 }
        ] : [])];
        nav = GameWorld.navigation(W, H, walls);
        player = { x: 430, y: 500, radius: 17, hp: 100 };
        enemy = ShooterAI.create(1000, 500, GameWorld.seeded(seed));
        bullets = []; traces = []; cooldown = 0; time = 0; paused = false;
        clearInput(); updateUI();
    }
    function clearInput() { keys.clear(); mouse.held = false; }
    function setPause(value) { paused = value; clearInput(); updateUI(); }
    const env = {
        clear: (x, y, tx, ty) => GameWorld.clearLine(x, y, tx, ty, walls, 3),
        blocked: (x, y, r) => x < r+25 || y < r+25 || x > W-r-25 || y > H-r-25 || GameWorld.circleBlocked(x, y, r, walls),
        waypoint: (x, y, tx, ty) => nav.waypoint(x, y, tx, ty),
        move: (body, dx, dy) => GameWorld.moveBody(body, dx, dy, walls),
        fire: (e, angle) => addBullet(e.x, e.y, angle, false)
    };
    function addBullet(x, y, angle, friendly) {
        // Start at centre; swept collision cannot skip a nearby wall or target.
        bullets.push({ x, y, vx: Math.cos(angle) * (friendly ? 950 : 480),
            vy: Math.sin(angle) * (friendly ? 950 : 480), friendly, life: 2.5 });
    }
    function step(dt) {
        if (paused || player.hp <= 0) return;
        time += dt; cooldown = Math.max(0, cooldown-dt);
        let dx = Number(keys.has('d')) - Number(keys.has('a'));
        let dy = Number(keys.has('s')) - Number(keys.has('w'));
        const length = Math.hypot(dx, dy);
        if (length) GameWorld.moveBody(player, dx/length * 280 * dt, dy/length * 280 * dt, walls);
        if (mouse.held && !cooldown) {
            addBullet(player.x, player.y, Math.atan2(mouse.y-player.y, mouse.x-player.x), true);
            cooldown = 0.22;
        }
        ShooterAI.update(enemy, player, env, dt);
        for (let i = bullets.length-1; i >= 0; i--) {
            const b = bullets[i], tx = b.x+b.vx*dt, ty = b.y+b.vy*dt;
            let hit = 1, wallHit = false;
            for (const wall of walls) {
                const t = GameWorld.segmentRect(b.x,b.y,tx,ty,wall,3);
                if (t !== null && t <= hit) { hit=t; wallHit=true; }
            }
            const target = b.friendly ? enemy : player;
            const t = target.hp > 0 ? GameWorld.segmentCircle(b.x,b.y,tx,ty,target,3) : null;
            let bodyHit = false;
            if (t !== null && t < hit) { hit=t; wallHit=false; bodyHit=true; }
            const x = b.x+(tx-b.x)*hit, y = b.y+(ty-b.y)*hit;
            traces.push({ x:b.x,y:b.y,tx:x,ty:y,life:0.1,friendly:b.friendly });
            b.x=x; b.y=y; b.life-=dt;
            if (bodyHit) {
                if (b.friendly) enemy.hp=Math.max(0,enemy.hp-25);
                else if (!$('god').checked) player.hp=Math.max(0,player.hp-8);
            }
            if (wallHit || bodyHit || b.life<=0) bullets.splice(i,1);
        }
        traces = traces.filter(t => (t.life-=dt)>0).slice(-120);
    }
    function line(x,y,tx,ty,color,dashed=false) {
        ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash(dashed?[8,8]:[]);
        ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke();ctx.setLineDash([]);
    }
    function draw() {
        ctx.fillStyle='#0d111c';ctx.fillRect(0,0,W,H);
        ctx.strokeStyle='#1a2333';ctx.lineWidth=1;
        ctx.beginPath();
        for(let x=0;x<W;x+=50){ctx.moveTo(x,0);ctx.lineTo(x,H);}
        for(let y=0;y<H;y+=50){ctx.moveTo(0,y);ctx.lineTo(W,y);}
        ctx.stroke();
        ctx.font='bold 17px Courier New';ctx.fillStyle='#52617b';ctx.fillText('HOTLINE LAB / SHOOTER 01',50,65);
        for(const w of walls){ctx.fillStyle='#25344a';ctx.fillRect(w.x,w.y,w.width,w.height);ctx.strokeStyle='#526783';ctx.strokeRect(w.x,w.y,w.width,w.height);}
        if($('debug').checked && enemy.hp>0){
            const last=enemy.lastSeen;
            if(last){line(last.x-9,last.y,last.x+9,last.y,'#ff91d9');line(last.x,last.y-9,last.x,last.y+9,'#ff91d9');}
            if(enemy.goal) line(enemy.x,enemy.y,enemy.goal.x,enemy.goal.y,'#75f8e7',true);
            else if(enemy.state==='search' && last) line(enemy.x,enemy.y,last.x,last.y,'#ff91d9',true);
            ctx.strokeStyle='#75f8e722';ctx.beginPath();ctx.arc(enemy.x,enemy.y,enemy.preferred,0,Math.PI*2);ctx.stroke();
        }
        if(enemy.hp>0){
            const warning=['aim','burst'].includes(enemy.state);
            if(warning) line(enemy.x,enemy.y,enemy.x+Math.cos(enemy.aim)*550,enemy.y+Math.sin(enemy.aim)*550,'#ffd16666',true);
            ctx.save();ctx.translate(enemy.x,enemy.y);ctx.rotate(warning?enemy.aim:enemy.angle);
            ctx.fillStyle=warning?'#ffd166':'#37b9e7';ctx.strokeStyle='#d4f8ff';ctx.lineWidth=2;
            ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=reducedMotion?0:14;
            ctx.beginPath();ctx.moveTo(25,0);ctx.lineTo(-17,-18);ctx.lineTo(-17,18);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
            ctx.fillStyle='#172235';ctx.fillRect(enemy.x-30,enemy.y-42,60,5);
            ctx.fillStyle='#75f8e7';ctx.fillRect(enemy.x-30,enemy.y-42,60*enemy.hp/enemy.maxHP,5);
            ctx.fillStyle='#d9e5f8';ctx.font='13px Courier New';ctx.textAlign='center';
            ctx.fillText(ShooterAI.labels[enemy.state],enemy.x,enemy.y-53);ctx.textAlign='left';
        }
        const angle=Math.atan2(mouse.y-player.y,mouse.x-player.x);
        line(player.x,player.y,player.x+Math.cos(angle)*30,player.y+Math.sin(angle)*30,'#ff72b6');
        ctx.beginPath();ctx.arc(player.x,player.y,player.radius,0,Math.PI*2);ctx.fillStyle='#ff468e';ctx.fill();ctx.strokeStyle='#ffe5f0';ctx.lineWidth=2;ctx.stroke();
        for(const t of traces){ctx.globalAlpha=Math.max(0,t.life/0.1);line(t.x,t.y,t.tx,t.ty,t.friendly?'#ff72b6':'#ffd166');}ctx.globalAlpha=1;
        for(const b of bullets){ctx.fillStyle=b.friendly?'#ffb8d4':'#ffd166';ctx.beginPath();ctx.arc(b.x,b.y,4,0,Math.PI*2);ctx.fill();}
        ctx.strokeStyle='#ffffff99';ctx.beginPath();ctx.arc(mouse.x,mouse.y,8,0,Math.PI*2);ctx.stroke();
        if(paused||player.hp<=0||enemy.hp<=0){ctx.fillStyle='#090b16aa';ctx.fillRect(0,H/2-45,W,90);ctx.fillStyle='#fff';ctx.font='bold 28px Courier New';ctx.textAlign='center';ctx.fillText(paused?'ПАУЗА':player.hp<=0?'Ты погиб · R — повторить':'Стрелок уничтожен · R — повторить',W/2,H/2+10);ctx.textAlign='left';}
    }
    function updateUI(){
        $('pause').textContent=paused?'Продолжить':'Пауза';
        $('decision').textContent=enemy.hp>0?ShooterAI.labels[enemy.state]:'Уничтожен';
        $('reason').textContent=enemy.hp>0?enemy.reason:'R — новый тест с тем же seed';
        $('sight').textContent=enemy.hp>0?(enemy.visible?'Да':'Нет'):'—';
        $('memory').textContent=enemy.memory.toFixed(1)+' с';$('seed').textContent=seed;
        $('history').textContent=enemy.history.map(s=>ShooterAI.labels[s]).join(' → ');
        $('status').textContent=`HP ${player.hp}/100 · Стрелок ${enemy.hp}/75 · ${$('god').checked?'Бессмертие включено':'Боевой урон'} · ${paused?'Пауза':time.toFixed(1)+' с'}`;
    }
    const aliases={ц:'w',ф:'a',ы:'s',в:'d'};
    window.addEventListener('keydown',e=>{
        if(['INPUT','SELECT','BUTTON'].includes(document.activeElement?.tagName)) return;
        const key=e.key.toLowerCase();
        if(['w','a','s','d','ц','ф','ы','в','r','к','escape',' '].includes(key)) e.preventDefault();
        if(!e.repeat && (key==='r'||key==='к')) reset();
        if(!e.repeat && key==='escape') setPause(!paused);
        keys.add(aliases[key]||key);
    });
    window.addEventListener('keyup',e=>{const k=e.key.toLowerCase();keys.delete(aliases[k]||k);});
    canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();mouse.x=(e.clientX-r.left)*W/r.width;mouse.y=(e.clientY-r.top)*H/r.height;});
    canvas.addEventListener('pointerdown',e=>{if(e.button===0){canvas.focus();mouse.held=true;}});
    window.addEventListener('pointerup',()=>{mouse.held=false;});
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    window.addEventListener('blur',()=>setPause(true));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)setPause(true);});
    $('reset').onclick=()=>{reset();canvas.focus();};
    $('pause').onclick=()=>{setPause(!paused);canvas.focus();};
    $('scenario').onchange=()=>{reset();canvas.focus();};
    $('nextSeed').onclick=()=>{seed++;reset();canvas.focus();};
    reset();
    let previous=performance.now(),acc=0;
    function frame(now){
        acc+=Math.min(0.1,(now-previous)/1000);previous=now;
        while(acc>=1/60){step(1/60);acc-=1/60;}
        draw();updateUI();requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
