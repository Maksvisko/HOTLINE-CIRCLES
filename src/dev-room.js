/* Isolated development room. Campaign state is never loaded or modified. */
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const canvas = $('labCanvas'), ctx = canvas.getContext('2d'), W = 1600, H = 1000;
    const keys = new Set(), mouse = { x: 1000, y: 500, held: false };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let seed = 1, model, player, enemies, enemy, walls, paused = false, selectedId = 1;
    function reset() {
        $('enemyType').disabled = $('encounter').value === 'mixed';
        model = GameLab.create({ seed, scene: $('scenario').value, type: $('enemyType').value, encounter: $('encounter').value });
        ({player, enemies, walls} = model);
        selectedId = 1; enemy = enemies[0];
        $('watch').replaceChildren(...enemies.map(e => {
            const option = document.createElement('option');
            option.value = e.id; option.textContent = `#${e.id} ${e.profile.name}`; return option;
        }));
        paused = false; clearInput(); updateUI();
    }
    function clearInput() { keys.clear(); mouse.held = false; }
    function setPause(value) { paused = value; clearInput(); updateUI(); }
    function step(dt) {
        if (paused) return;
        model.step(dt, {
            dx: Number(keys.has('d')) - Number(keys.has('a')),
            dy: Number(keys.has('s')) - Number(keys.has('w')),
            fire: mouse.held, aimX: mouse.x, aimY: mouse.y, god: $('god').checked
        });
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
        ctx.font='bold 17px Courier New';ctx.fillStyle='#52617b';ctx.fillText('HOTLINE LAB / BEHAVIOR 02',50,65);
        for(const w of walls){ctx.fillStyle='#25344a';ctx.fillRect(w.x,w.y,w.width,w.height);ctx.strokeStyle='#526783';ctx.strokeRect(w.x,w.y,w.width,w.height);}
        for (const e of enemies) drawEnemy(e);
        const angle=Math.atan2(mouse.y-player.y,mouse.x-player.x);
        line(player.x,player.y,player.x+Math.cos(angle)*30,player.y+Math.sin(angle)*30,'#ff72b6');
        ctx.beginPath();ctx.arc(player.x,player.y,player.radius,0,Math.PI*2);ctx.fillStyle='#ff468e';ctx.fill();ctx.strokeStyle='#ffe5f0';ctx.lineWidth=2;ctx.stroke();
        for(const t of model.traces){ctx.globalAlpha=Math.max(0,t.life/0.1);line(t.x,t.y,t.tx,t.ty,t.friendly?'#ff72b6':'#ffd166');}ctx.globalAlpha=1;
        for(const b of model.bullets){ctx.fillStyle=b.friendly?'#ffb8d4':'#ffd166';ctx.beginPath();ctx.arc(b.x,b.y,4,0,Math.PI*2);ctx.fill();}
        ctx.strokeStyle='#ffffff99';ctx.beginPath();ctx.arc(mouse.x,mouse.y,8,0,Math.PI*2);ctx.stroke();
        if(paused||player.hp<=0||enemies.every(e=>e.hp<=0)){ctx.fillStyle='#090b16aa';ctx.fillRect(0,H/2-45,W,90);ctx.fillStyle='#fff';ctx.font='bold 28px Courier New';ctx.textAlign='center';ctx.fillText(paused?'ПАУЗА':player.hp<=0?'Ты погиб · R — повторить':'Все противники уничтожены · R — повторить',W/2,H/2+10);ctx.textAlign='left';}
    }
    function drawEnemy(e) {
        if(e.hp<=0)return;
        const selected=e.id===selectedId;
        if($('debug').checked && selected){
            const last=e.lastSeen;
            if(last){line(last.x-9,last.y,last.x+9,last.y,'#ff91d9');line(last.x,last.y-9,last.x,last.y+9,'#ff91d9');}
            if(e.goal)line(e.x,e.y,e.goal.x,e.goal.y,'#75f8e7',true);
            if(e.searchAnchor){ctx.strokeStyle='#ff91d933';ctx.beginPath();ctx.arc(e.searchAnchor.x,e.searchAnchor.y,220,0,Math.PI*2);ctx.stroke();}
        }
        const warning=['aim','burst','lunge'].includes(e.state);
        if(warning)line(e.x,e.y,e.x+Math.cos(e.aim)*(e.type==='rusher'?130:550),e.y+Math.sin(e.aim)*(e.type==='rusher'?130:550),'#ffd16666',true);
        ctx.save();ctx.translate(e.x,e.y);ctx.rotate(warning?e.aim:e.angle);
        ctx.fillStyle=warning?'#ffd166':e.profile.color;ctx.strokeStyle=selected?'#fff':'#a9b8cb';ctx.lineWidth=selected?3:1.5;
        ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=reducedMotion?0:12;
        const r=e.radius;
        ctx.beginPath();
        if(e.profile.shape==='circle')ctx.arc(0,0,r,0,Math.PI*2);
        else if(e.profile.shape==='square')ctx.rect(-r*0.8,-r*0.8,r*1.6,r*1.6);
        else{ctx.moveTo(r+4,0);ctx.lineTo(-r*0.85,-r*0.9);ctx.lineTo(-r*0.85,r*0.9);ctx.closePath();}
        ctx.fill();ctx.stroke();
        // Internal markers distinguish two triangle roles without relying on colour.
        ctx.shadowBlur=0;ctx.strokeStyle='#0d111c';ctx.lineWidth=3;ctx.beginPath();
        if(e.type==='flanker'){ctx.moveTo(-8,-7);ctx.lineTo(0,0);ctx.lineTo(-8,7);}
        else{ctx.moveTo(-5,0);ctx.lineTo(r*0.6,0);}
        ctx.stroke();ctx.restore();
        ctx.fillStyle='#172235';ctx.fillRect(e.x-30,e.y-r-14,60,5);
        ctx.fillStyle=e.profile.color;ctx.fillRect(e.x-30,e.y-r-14,60*e.hp/e.maxHP,5);
        ctx.fillStyle='#d9e5f8';ctx.font='13px Courier New';ctx.textAlign='center';
        ctx.fillText(`#${e.id} ${e.profile.name}`,e.x,e.y-r-24);
        if($('debug').checked)ctx.fillText(ShooterAI.labels[e.state],e.x,e.y+r+24);
        ctx.textAlign='left';
    }
    function updateUI(){
        enemy=enemies.find(e=>e.id===selectedId)||enemies[0];
        $('pause').textContent=paused?'Продолжить':'Пауза';
        $('decision').textContent=enemy.hp>0?ShooterAI.labels[enemy.state]:'Уничтожен';
        $('reason').textContent=enemy.hp>0?enemy.reason:'Выбери другого противника для наблюдения или нажми R';
        $('sight').textContent=enemy.hp>0?(enemy.visible?'Да':'Нет'):'—';
        $('memory').textContent=enemy.memory.toFixed(1)+' с';$('seed').textContent=seed;
        $('checks').textContent=`${enemy.checked}/${enemy.profile.checks}`;
        $('history').textContent=enemy.history.map(s=>ShooterAI.labels[s]).join(' → ');
        const alive=enemies.filter(e=>e.hp>0).length;
        const health=enemies.length===1?`${enemy.profile.name} ${enemy.hp}/${enemy.maxHP}`:`Враги ${alive}/${enemies.length}`;
        $('status').textContent=`HP ${player.hp}/100 · ${health} · ${$('god').checked?'Бессмертие включено':'Боевой урон'} · ${paused?'Пауза':model.time.toFixed(1)+' с'}`;
        $('roster').textContent=enemies.map(e=>`#${e.id} ${e.profile.name}: ${e.hp}/${e.maxHP} — ${e.hp>0?ShooterAI.labels[e.state]:'Уничтожен'}`).join('\n');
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
    for(const id of ['scenario','enemyType','encounter'])$(id).onchange=()=>{reset();canvas.focus();};
    $('watch').onchange=()=>{selectedId=Number($('watch').value);updateUI();canvas.focus();};
    $('nextSeed').onclick=()=>{seed++;reset();canvas.focus();};
    reset();
    let previous=performance.now(),acc=0;
    function frame(now){
        acc+=Math.max(0,Math.min(0.1,(now-previous)/1000));previous=now;
        while(acc>=1/60){step(1/60);acc-=1/60;}
        draw();updateUI();requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();
