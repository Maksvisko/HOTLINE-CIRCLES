/* Execute the real browser scripts with a minimal DOM/Canvas adapter.
   This catches runtime wiring errors, but is not a substitute for visual browser tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function boot() {
    const callbacks = new Map(), timeouts = [];
    const context2d = new Proxy({}, { get(_, key) {
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        if (key === 'measureText') return () => ({ width: 100 });
        return () => {};
    }, set() { return true; } });
    const elements = new Map();
    for (const [, id] of fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/id="([^"]+)"/g)) {
        const el = { style: {}, value: id === 'volumeSlider' ? '1' : '', classList: { add() {}, remove() {}, toggle() {} },
            width: 1920, height: 1080, getContext: () => context2d,
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }),
            addEventListener: (name, fn) => callbacks.set(id + ':' + name, fn),
            play: () => Promise.reject(new Error('Missing test audio')), pause() {}, focus() {} };
        elements.set(id, el);
    }
    const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 1 };
    const audioNode = { connect() {}, start() {}, stop() {}, frequency: param, gain: param, Q: param };
    class AudioContext {
        currentTime = 0; sampleRate = 1000; destination = {};
        createGain() { return audioNode; } createOscillator() { return audioNode; }
        createBiquadFilter() { return audioNode; } createBufferSource() { return { ...audioNode }; }
        createWaveShaper() { return { ...audioNode }; }
        createBuffer() { return { getChannelData: () => new Float32Array(1000) }; }
    }
    const document = { hidden: false,
        getElementById: id => { assert.ok(elements.has(id), 'missing DOM element: ' + id); return elements.get(id); },
        querySelectorAll: () => [], querySelector: () => null,
        addEventListener: (name, fn) => callbacks.set('document:' + name, fn) };
    const window = { innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, AudioContext,
        matchMedia: () => ({ matches: false }),
        addEventListener: (name, fn) => callbacks.set('window:' + name, fn) };
    const context = vm.createContext({ document, window, console, CanvasRenderingContext2D: function () {},
        setTimeout: callback => { timeouts.push(callback); return timeouts.length; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {} });
    for (const file of ['world.js', 'levels.js', 'effects.js', 'inventory.js', 'shooter-ai.js', 'campaign-ai.js', 'game.js']) {
        vm.runInContext(fs.readFileSync(path.join(root, 'src', file), 'utf8'), context, { filename: file });
    }
    const run = code => vm.runInContext(code, context);
    run('musicEnabled = false');
    window.onload(); // Audio rejection must be handled rather than becoming unhandled.
    return { run, callbacks, elements, timeouts };
}

test('every campaign level and retained character initializes, updates, draws and restarts', () => {
    const { run } = boot();
    for (const character of ['standard', 'tank', 'ammo', 'machete_char', 'pyro']) {
        for (let level = 0; level <= 5; level++) {
            run(`selectedCharacter = '${character}'; startGame(${level}); update(); draw();`);
            assert.equal(run('currentLevel'), level);
            assert.ok(run('player.hp > 0 && navigation.connected'));
            const before = run('JSON.stringify({obstacles, enemies: enemies.map(e => [e.x,e.y,e.type]), pickups:weaponPickups})');
            // Re-initialize immediately, without simulating movement, to compare starting state.
            run('initLevel(currentLevel)');
            const initial = run('JSON.stringify({obstacles, enemies: enemies.map(e => [e.x,e.y,e.type]), pickups:weaponPickups})');
            run('restartLevel()');
            assert.equal(run('JSON.stringify({obstacles, enemies: enemies.map(e => [e.x,e.y,e.type]), pickups:weaponPickups})'), initial);
            assert.ok(before.length > 0);
            assert.ok(run('enemies.every(e => !checkWallCollision(e.x,e.y,e.radius))'));
            run('backToMainMenuFromGame()');
        }
    }
    assert.throws(() => run('startGame(101)'), /Unknown campaign level/);
    assert.equal(run('typeof selectChapter2Level'), 'undefined');
});

test('ballistic hits, walls, piercing, training and boss damage share the actual collision pipeline', () => {
    const { run } = boot();
    run(`startGame(1); walls=[]; enemies=[createEnemy(200,150,'melee',1)];
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:25,color:'#fff'}]; updatePlayerProjectiles();`);
    assert.equal(run('enemies[0].hp'), 30);
    assert.equal(run('bullets.length'), 0);
    assert.ok(run('combatEffects.particles.length > 0 && combatEffects.traces.length > 0'));
    run(`walls=[{x:150,y:0,width:5,height:300}];
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:25,color:'#fff'}]; updatePlayerProjectiles();`);
    assert.equal(run('enemies[0].hp'), 30);
    run(`walls=[]; enemies=[createEnemy(200,150,'melee',1),createEnemy(240,150,'melee',1)];
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:25,pierce:1,color:'#fff'}]; updatePlayerProjectiles();`);
    assert.ok(run('enemies.every(e => e.hp===30)'));
    run(`startGame(0); walls=[]; tutorialTargets=[{x:200,y:150,radius:25,hp:25,hit:false}];
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:25,color:'#fff'}]; updatePlayerProjectiles();`);
    assert.equal(run('tutorialTargets[0].hit'), true);
    run(`startGame(5); walls=[]; boss.x=200;boss.y=150;
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:25,color:'#fff'}]; updatePlayerProjectiles();`);
    assert.equal(run('boss.hp'), 1975);
});

test('pause freezes cooldown/effects; reset clears effects and right click never fires', () => {
    const { run, callbacks } = boot();
    run('startGame(1); mouse.worldX=1000;mouse.worldY=150; shoot(); update();');
    assert.ok(run('combatEffects.traces.length > 0'));
    callbacks.get('gameCanvas:mousedown')({ button: 2 });
    assert.equal(run('mouse.clicked'), false);
    run('pauseGame()'); const cooldown = run('shootCooldown'); const traces = run('JSON.stringify(combatEffects.traces)');
    run('update(); draw()');
    assert.equal(run('shootCooldown'), cooldown); assert.equal(run('JSON.stringify(combatEffects.traces)'), traces);
    run('resumeGame(); mouse.clicked=true; keys.w=true');
    callbacks.get('window:blur')();
    assert.ok(run("!mouse.clicked && !keys.w && gameState === 'paused'"));
    run('restartLevel()');
    assert.ok(run('canShoot && combatEffects.traces.length===0 && combatEffects.particles.length===0'));
});

test('leaving HARD-MODE resets mode and simulation kills do not complete twice', () => {
    const { run } = boot();
    run('startHardMode(); backToLevelSelect()'); assert.equal(run('hardMode'), false);
    run('startHardMode(); startGame(1); exitToMenu()'); assert.equal(run('hardMode'), false);
    run('startGame(4); enemies=[]; update()'); assert.ok(run('miniBoss !== null && totalEnemies===21'));
    run(`miniBoss.hp=1; miniBoss.x=200;miniBoss.y=150; walls=[];
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:25,color:'#fff'}]; updatePlayerProjectiles();`);
    assert.equal(run('miniBoss'), null); assert.equal(run('gameState'), 'complete');
});

test('combat timers freeze with pause and old callbacks cannot mutate a new session', () => {
    const { run, timeouts } = boot();
    run('startGame(1); globalThis.fired=0; afterCombat(()=>fired++,100); pauseGame();');
    run('for(let i=0;i<12;i++) update()'); assert.equal(run('fired'), 0);
    run('resumeGame(); for(let i=0;i<7;i++) update()'); assert.equal(run('fired'), 1);
    run('afterCombat(()=>fired++,100); restartLevel(); for(let i=0;i<7;i++) update()');
    assert.equal(run('fired'), 1);
    run('afterSession(()=>fired++,10)'); const stale = timeouts.at(-1);
    run('restartLevel()'); stale(); assert.equal(run('fired'), 1);
});

test('all retained weapons render and attack without chapter-specific dependencies', () => {
    const { run } = boot();
    run('startGame(1); mouse.worldX=800; mouse.worldY=150;');
    for (const type of ['pistol', 'shotgun', 'rifle', 'smg', 'sniper', 'machete', 'flamethrower']) {
        run(`equipWeapon('${type}'); canShoot=true; shoot(); update(); draw();`);
        assert.equal(run('player.weapon'), type);
    }
});

test('shotgun → rifle → same shotgun preserves spent ammo and one secondary slot', () => {
    const { run, elements } = boot();
    run(`startGame(1); walls=[]; weaponPickups=[];
        globalThis.shotgun = createWeaponPickup('shotgun', player.x+25, player.y);
        globalThis.rifle = createWeaponPickup('rifle', player.x+45, player.y);
        pickupWeapon(); canShoot=true; shoot(); canShoot=true; shoot();`);
    assert.equal(run('loadout.current === shotgun && currentWeapon === shotgun.weapon'), true);
    assert.equal(run('shotgun.weapon.ammo'), 10);
    assert.equal(elements.get('weaponName').textContent, 'Дробовик');
    run('pickupWeapon()');
    assert.ok(run('loadout.current === rifle && weaponPickups.length === 1 && weaponPickups[0] === shotgun'));
    run('pickupWeapon()');
    assert.equal(run('currentWeapon.ammo'), 10);
    assert.ok(run('loadout.current === shotgun && weaponPickups[0] === rifle'));
    run('switchToPistol(); switchToPistol()');
    assert.ok(run("loadout.current === loadout.personal && player.weapon === 'pistol' && weaponPickups.length === 2"));
    assert.equal(run('shotgun.weapon.ammo'), 10);
});

test('same-type weapons and empty weapons remain distinct objects', () => {
    const { run } = boot();
    run(`startGame(1); walls=[]; weaponPickups=[];
        globalThis.a = createWeaponPickup('rifle',player.x+20,player.y);
        globalThis.b = createWeaponPickup('rifle',player.x+30,player.y);
        a.weapon.ammo=3; b.weapon.ammo=0; pickupWeapon(); pickupWeapon(); draw();`);
    assert.ok(run('loadout.current === b && currentWeapon.ammo === 0 && weaponPickups[0] === a'));
    run('canShoot=true; shoot()');
    assert.equal(run('currentWeapon.ammo'), 0);
    assert.equal(run('bullets.length'), 0);
    run('pickupWeapon()');
    assert.ok(run('loadout.current === a && currentWeapon.ammo === 3 && weaponPickups[0] === b'));
});

test('E picks only the highlighted reachable target, ignores repeats/pause and accepts Cyrillic', () => {
    const { run, callbacks } = boot();
    const keydown = callbacks.get('document:keydown');
    run(`startGame(1); weaponPickups=[]; walls=[{x:player.x+18,y:player.y-40,width:5,height:80}];
        globalThis.blocked=createWeaponPickup('sniper',player.x+30,player.y);
        globalThis.near=createWeaponPickup('shotgun',player.x-35,player.y);
        createWeaponPickup('rifle',player.x-45,player.y);`);
    assert.ok(run('getPickupCandidate().item === near'));
    keydown({ key: 'У', repeat: false });
    assert.ok(run('loadout.current === near && weaponPickups.length === 2'));
    keydown({ key: 'e', repeat: true });
    assert.ok(run('loadout.current === near'));
    run('pauseGame()');
    keydown({ key: 'e', repeat: false });
    keydown({ key: ' ', preventDefault() {} });
    assert.ok(run('loadout.current === near'));
    assert.equal(run('pickupWeapon()'), false);
    run('resumeGame(); walls=[]');
    keydown({ key: ' ', repeat: false, preventDefault() {} });
    assert.ok(run('loadout.current === loadout.personal && weaponPickups.includes(near)'));
});

test('drop near walls stays reachable; no safe position cancels without losing either gun', () => {
    const { run } = boot();
    run(`startGame(1); weaponPickups=[]; walls=[]; equipWeapon('shotgun');
        player.x=100;player.y=100;mouse.worldX=500;mouse.worldY=100;
        walls=[{x:125,y:30,width:25,height:200}];
        globalThis.held=loadout.current; switchToPistol();`);
    assert.ok(run('weaponPickups[0] === held && !checkWallCollision(held.x,held.y,held.radius)'));
    assert.ok(run('hasLineOfSight(player.x,player.y,held.x,held.y)'));
    run(`pickupWeapon(); walls=[{x:player.x-200,y:player.y-200,width:400,height:400}];
        globalThis.other=createWeaponPickup('smg',player.x,player.y);`);
    assert.equal(run('switchToPistol()'), false);
    assert.ok(run('loadout.current === held && !weaponPickups.includes(held) && weaponPickups.includes(other)'));
});

test('ammo bonus applies once per new item and never mutates weapon templates or another session', () => {
    const { run } = boot();
    run(`selectedCharacter='ammo'; startGame(1);walls=[];weaponPickups=[];
        globalThis.old=createWeaponPickup('shotgun',player.x+20,player.y);
        pickupWeapon(); canShoot=true; shoot(); switchToPistol(); pickupWeapon();`);
    assert.equal(run('currentWeapon.ammo'), 23);
    assert.equal(run('weapons.shotgun.ammo'), 12);
    run(`selectedCharacter='standard'; restartLevel(); walls=[];weaponPickups=[];
        createWeaponPickup('shotgun',player.x+20,player.y);pickupWeapon();`);
    assert.equal(run('currentWeapon.ammo'), 12);
    assert.throws(() => run('loadout.take(old)'), /another session/);
});

test('personal pyro fuel survives secondary, fuel pickup and aura without stale copies', () => {
    const { run } = boot();
    run(`selectedCharacter='pyro';startGame(1);walls=[];weaponPickups=[];
        loadout.personal.weapon.ammo=20;equipWeapon('rifle');
        flameFuelPickups=[{x:player.x+20,y:player.y,radius:18,amount:30}];pickupWeapon();
        useAbility();for(let i=0;i<61;i++)update();switchToPistol();`);
    assert.equal(run('currentWeapon.ammo'), 60);
    assert.ok(run('currentWeapon === loadout.personal.weapon && flameFuelPickups.length === 0'));
    run('restartLevel()');
    assert.equal(run('currentWeapon.ammo'), 100);
    assert.equal(run('pyroAura.active'), false);
});

test('rapid fire and rage are temporary effects, not mutations carried into ground items', () => {
    const { run } = boot();
    run(`startGame(1);walls=[];weaponPickups=[];equipWeapon('rifle');useAbility();
        canShoot=true;shoot();globalThis.boostedCooldown=shootCooldown;
        switchToPistol();equipWeapon('shotgun');abilityTimer=1;updateAbility();canShoot=true;shoot();`);
    assert.ok(run('boostedCooldown < Math.ceil(weapons.rifle.fireRate*60/1000)'));
    assert.ok(run('weaponPickups[0].weapon.fireRate === weapons.rifle.fireRate'));
    assert.equal(run('shootCooldown'), run('Math.ceil(weapons.shotgun.fireRate*60/1000)'));
    run(`selectedCharacter='machete_char';startGame(1);walls=[];weaponPickups=[];useAbility();
        equipWeapon('rifle');switchToPistol();canShoot=true;shoot();`);
    assert.equal(run('macheteSlash.radius'), 165);
    run('abilityTimer=1;updateAbility();canShoot=true;shoot()');
    assert.equal(run('macheteSlash.radius'), run('15+weapons.machete.range'));
});

test('warehouse deploys all four shared AI roles, other campaign floors retain their enemies',()=>{
    const {run}=boot();run('startGame(1)');
    assert.equal(run('enemies.length'),10);
    assert.ok(run("enemies.every(e=>e.ai && e.profile===ShooterAI.profiles[e.type])"));
    assert.equal(run("JSON.stringify(enemies.reduce((a,e)=>(a[e.type]=(a[e.type]||0)+1,a),{}))").includes('heavy'),true);
    run('for(let i=0;i<120;i++)update();draw()');
    assert.ok(run('enemies.every(e=>!checkWallCollision(e.x,e.y,e.radius))'));
    const before=run('JSON.stringify(enemies.map(e=>[e.x,e.y,e.state,e.memory,e.timer]))');
    run('pauseGame();for(let i=0;i<60;i++)update()');
    assert.equal(run('JSON.stringify(enemies.map(e=>[e.x,e.y,e.state,e.memory,e.timer]))'),before);
    run('restartLevel()');assert.ok(run("enemies.every(e=>e.state==='idle' && e.lastSeen===null)"));
    const initial=run('JSON.stringify(enemies.map(e=>[e.id,e.x,e.y,e.preferred,e.side]))');
    run('restartLevel()');assert.equal(run('JSON.stringify(enemies.map(e=>[e.id,e.x,e.y,e.preferred,e.side]))'),initial);
    for(const level of [0,2,3,4,5]){run(`startGame(${level})`);assert.ok(run('enemies.every(e=>!e.ai)'));}
});

test('warehouse AI warns then fires through campaign pipeline; shield blocks both bullet and lunge',()=>{
    const {run}=boot();
    run(`selectedCharacter='tank';startGame(1);walls=[];obstacles=[];
        enemies=[createEnemy(500,150,'shooter',1)];player.hp=200;
        useAbility();for(let i=0;i<160;i++)update();draw();`);
    assert.equal(run('player.hp'),200);
    assert.ok(run("enemies[0].history.includes('burst')"));
    run(`abilityActive=false;enemyBullets=[{ai:true,ownerId:999,x:player.x+50,y:player.y,
        speedX:-80,speedY:0,radius:4,damage:8,color:'#fff'}]; update();`);
    assert.equal(run('player.hp'),192);
    run(`enemies=[createEnemy(player.x+60,player.y,'rusher',1)];
        enemies[0].state='lunge';enemies[0].timer=0.24;enemies[0].aim=Math.PI;
        enemies[0].lastSeen={x:player.x,y:player.y};enemies[0].memory=16;
        abilityActive=true;for(let i=0;i<20;i++)update();`);
    assert.equal(run('player.hp'),192);
    assert.ok(run('enemies[0].hitSwing'));
});

test('new warehouse bodies support ballistic kills, melee, flame and aura with normal completion',()=>{
    const {run}=boot();
    run(`startGame(1);walls=[];obstacles=[];enemies=[createEnemy(200,150,'shooter',1)];
        bullets=[{x:100,y:150,speedX:200,speedY:0,radius:5,damage:75,color:'#fff'}];updatePlayerProjectiles();update();`);
    assert.equal(run('kills'),1);assert.equal(run('gameState'),'complete');
    run(`selectedCharacter='machete_char';startGame(1);walls=[];obstacles=[];
        enemies=[createEnemy(player.x+40,player.y,'rusher',1)];mouse.worldX=player.x+100;mouse.worldY=player.y;
        canShoot=true;shoot();canShoot=true;shoot();update();`);
    assert.equal(run('kills'),1);assert.equal(run('enemies.length'),0);
    run(`selectedCharacter='pyro';startGame(1);walls=[];obstacles=[];
        enemies=[createEnemy(player.x+70,player.y,'shooter',1)];enemies[0].hp=1;
        mouse.worldX=player.x+100;mouse.worldY=player.y;canShoot=true;shoot();for(let i=0;i<20;i++)update();`);
    assert.equal(run('enemies.length'),0);
    run(`startGame(1);walls=[];obstacles=[];enemies=[createEnemy(player.x+60,player.y,'heavy',1)];
        enemies[0].hp=1;useAbility();for(let i=0;i<10;i++)update();`);
    assert.equal(run('enemies.length'),0);assert.equal(run('kills'),1);
});
