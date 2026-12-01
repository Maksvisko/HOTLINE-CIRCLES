/* Optional Chromium check for the new identity and first campaign AI deployment. */
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const errors=[],bad=[],remote=[];
  const base=process.env.GAME_URL||'http://127.0.0.1:8000/';
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!r.url().includes('/audio/'))bad.push(r.url());});
  page.on('request',r=>{if(new URL(r.url()).origin!==new URL(base).origin)remote.push(r.url());});
  await page.goto(base);await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.fonts.check('20px "Hotline Cut"')));
  for(const [width,height] of [[1440,900],[1280,720],[800,600],[390,844],[320,568]]){
   await page.setViewportSize({width,height});
   assert.ok(await page.evaluate(()=>{
    const title=document.getElementById('titleText').getBoundingClientRect();
    return title.left<innerWidth*.15 && title.top<innerHeight*.3 && document.documentElement.scrollWidth<=innerWidth;
   }));
   for(const id of ['startButton','hardModeButton','devRoomLink','settingsButton']){
    await page.locator('#'+id).scrollIntoViewIfNeeded();
    const r=await page.locator('#'+id).boundingBox();
    assert.ok(r.x>=0&&r.x+r.width<=width+1&&r.y>=0&&r.y+r.height<=height+1,`${id} @ ${width}`);
   }
  }
  await page.setViewportSize({width:1440,height:900});
  await page.locator('#mainMenu').evaluate(e=>{e.scrollTop=0;});
  if(process.env.SCREENSHOT_PATH)await page.screenshot({path:process.env.SCREENSHOT_PATH});
  await page.locator('#settingsButton').click();await page.locator('#langEnBtn').click();await page.locator('#settingsBackButton').click();
  assert.equal(await page.locator('#startButton').textContent(),'Start Game');
  assert.equal(await page.locator('#titleText > span').count(),2);
  await page.locator('#settingsButton').click();await page.locator('#langRuBtn').click();await page.locator('#settingsBackButton').click();
  // Hidden secret entry retains a keyboard accessible target and working prompt.
  await page.locator('#secretButton').focus();await page.keyboard.press('Enter');
  await page.locator('#gameDialogInput').fill('8267');await page.locator('#gameDialogOk').click();
  await page.waitForFunction(()=>document.getElementById('charPyroCard').style.display==='block');
  await page.locator('#gameDialogOk').click();
  await page.locator('#startButton').click();await page.locator('#levelGrid .level-button').nth(1).click();
  await page.locator('#characterSelect .character-card').first().click();
  await page.waitForFunction(()=>gameState==='playing');
  assert.ok(await page.evaluate(()=>currentLevel===1&&enemies.length===10&&enemies.every(e=>e.ai)));
  // Controlled skirmish in the real warehouse, with actual campaign actors/projectiles.
  assert.ok(await page.evaluate(()=>{
    player.hp=10000;
    const e=enemies.find(e=>e.type==='shooter');
    e.x=500;e.y=150;e.home={x:e.x,y:e.y};
    for(let i=0;i<130;i++)update();draw();
    return e.history.includes('burst')&&player.hp<10000;
  }));
  await page.keyboard.press('Escape');
  const frozen=await page.evaluate(()=>JSON.stringify(enemies.map(e=>[e.x,e.y,e.state,e.timer])));
  await page.evaluate(()=>{for(let i=0;i<60;i++)update();});
  assert.equal(await page.evaluate(()=>JSON.stringify(enemies.map(e=>[e.x,e.y,e.state,e.timer]))),frozen);
  await page.locator('#pauseResumeBtn').click();
  // Exercise the real player-projectile kill / level-complete pipeline for all new bodies.
  assert.ok(await page.evaluate(()=>{
    for(const e of [...enemies]){
      bullets.push({x:e.x,y:e.y,speedX:0,speedY:0,radius:5,damage:1000,color:'#fff'});
    }
    updatePlayerProjectiles();update();
    return kills===10 && enemies.length===0 && gameState==='complete';
  }));
  await page.evaluate(()=>{startGame(2);});assert.ok(await page.evaluate(()=>enemies.every(e=>!e.ai)));
  await page.evaluate(()=>backToMainMenuFromGame());
  await page.locator('#devRoomLink').click();await page.waitForSelector('#labCanvas');
  assert.equal(await page.locator('#enemyType option').count(),4);
  assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);assert.deepEqual(remote,[]);
  console.log('PASS: custom font, responsive left menu, RU/EN, secret, warehouse AI fight/pause/kill/completion, old floors, AI LAB link');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
