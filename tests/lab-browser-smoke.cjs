/* Optional real browser check; same environment as browser-smoke.cjs. */
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,
        args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{
        const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(process.env.GAME_URL||'http://127.0.0.1:8000/');
        await page.locator('#devRoomLink').click();
        assert.ok(page.url().endsWith('/dev-room.html'));
        await page.clock.install();
        await page.locator('#reset').click();
        console.log('Lab opened');
        assert.equal(await page.evaluate(()=>typeof startGame),'undefined');
        await page.clock.runFor(7000);
        console.log('Cycle:',await page.locator('#status').textContent(),errors);
        assert.match(await page.locator('#history').textContent(),/Стреляет|Пауза|Меняет позицию/);
        assert.match(await page.locator('#status').textContent(),/HP 100\/100/);
        console.log('AI cycle observed');
        await page.locator('#pause').click();
        const frozen=await page.locator('#status').textContent();
        await page.clock.runFor(2000);assert.equal(await page.locator('#status').textContent(),frozen);
        await page.locator('#pause').click();
        await page.locator('#reset').click();await page.clock.runFor(100);
        assert.match(await page.locator('#status').textContent(),/0\.1 с/);
        await page.locator('#nextSeed').click();assert.equal(await page.locator('#seed').textContent(),'2');
        await page.locator('#scenario').selectOption('open');
        await page.clock.runFor(4000);
        await page.keyboard.down('a');await page.clock.runFor(300);await page.keyboard.up('a');
        await page.keyboard.press('r');await page.clock.runFor(100);
        assert.equal(await page.locator('#seed').textContent(),'2');
        await page.locator('#god').uncheck();
        await page.locator('#labCanvas').focus();
        await page.clock.runFor(5000);
        assert.doesNotMatch(await page.locator('#status').textContent(),/HP 100\/100/);
        await page.keyboard.press('r');await page.clock.runFor(100);
        const bounds=await page.locator('#labCanvas').boundingBox();
        // Observe the real brain through a test-only wrapper; aim using actual pointer input.
        await page.evaluate(()=>{
            const update=ShooterAI.update;
            ShooterAI.update=(e,...args)=>{update(e,...args);window.testEnemy={x:e.x,y:e.y,hp:e.hp};};
        });
        await page.clock.runFor(50);
        await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
        await page.mouse.down();
        for(let i=0;i<40;i++){
            const e=await page.evaluate(()=>window.testEnemy);
            if(e.hp<=0)break;
            await page.mouse.move(bounds.x+e.x/1600*bounds.width,bounds.y+e.y/1000*bounds.height);
            await page.clock.runFor(100);
        }
        await page.mouse.up();
        assert.match(await page.locator('#status').textContent(),/Стрелок 0\/75/);
        console.log('Combat checked');
        await page.locator('#god').check();await page.locator('#reset').click();
        await page.clock.runFor(1600);
        if(process.env.SCREENSHOT_PATH)await page.screenshot({path:process.env.SCREENSHOT_PATH});
        await page.keyboard.press('Escape');await page.clock.runFor(50);
        assert.equal(await page.locator('#pause').textContent(),'Продолжить');
        await page.setViewportSize({width:700,height:900});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.deepEqual(errors,[]);
        console.log('PASS: isolated lab entry, AI cycle, pause/reset/seed/scenes, damage/god mode, shooting/death, responsive layout, no page errors');
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
