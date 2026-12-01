/* Experimental arcade brains. Live target coordinates are read only by perception.
   Search, patrol and flanking use observations and locally chosen goals, never hidden targets. */
(function (root) {
    'use strict';
    const labels = {
        idle: 'Ожидает', patrol: 'Патрулирует', react: 'Заметил игрока', approach: 'Выбирает дистанцию',
        aim: 'Готовит атаку', burst: 'Стреляет', recover: 'Пауза после атаки',
        relocate: 'Меняет позицию', search: 'Идёт к последнему месту',
        inspect: 'Осматривается', sweep: 'Проверяет соседнюю точку',
        support: 'Пропускает атаку союзника', lunge: 'Рывок'
    };
    const profiles = {
        shooter: { name: 'Стрелок', shape: 'triangle', color: '#37b9e7', hp: 75, radius: 20,
            speed: 155, preferred: 330, variance: 100, minRange: 220, reaction: 0.28,
            windup: 0.42, burst: 3, extraShot: 0.35, interval: 0.16, recovery: 0.75,
            relocateChance: 0.8, damage: 8, bulletSpeed: 480, spread: 0.12, checks: 3 },
        flanker: { name: 'Обходчик', shape: 'triangle', color: '#c396ff', hp: 60, radius: 18,
            speed: 195, preferred: 270, variance: 80, minRange: 170, reaction: 0.32,
            windup: 0.38, burst: 2, extraShot: 0, interval: 0.18, recovery: 0.7,
            relocateChance: 1, damage: 7, bulletSpeed: 470, spread: 0.14, checks: 4 },
        heavy: { name: 'Тяжёлый', shape: 'square', color: '#ff9b59', hp: 150, radius: 26,
            speed: 100, preferred: 420, variance: 60, minRange: 230, reaction: 0.4,
            windup: 0.9, burst: 1, extraShot: 0, interval: 0.2, recovery: 1.4,
            relocateChance: 0.35, damage: 18, bulletSpeed: 380, spread: 0.04, checks: 2 },
        rusher: { name: 'Налётчик', shape: 'circle', color: '#a8e878', hp: 50, radius: 18,
            speed: 205, preferred: 90, variance: 20, minRange: 0, reaction: 0.3,
            windup: 0.48, recovery: 1.0, damage: 14, checks: 3 }
    };
    function create(x, y, random, type = 'shooter') {
        if (!Object.hasOwn(profiles, type)) throw new RangeError('Unknown lab enemy: ' + type);
        const p = profiles[type];
        return { x, y, radius: p.radius, hp: p.hp, maxHP: p.hp, previousHP: p.hp, type, profile: p,
            home: { x, y }, state: 'idle', timer: 0, visible: false, lastSeen: null, memory: 0,
            angle: Math.PI, aim: Math.PI, goal: null, shots: 0, hurtCooldown: 0,
            preferred: p.preferred + random() * p.variance, side: random() < 0.5 ? -1 : 1,
            random, reason: 'Нет видимой цели', history: ['idle'], stalled: 0,
            checked: 0, searchAnchor: null, searchAngle: 0, flanked: false, hitSwing: false, relocateFailed: false };
    }
    function enter(e, state, duration, reason) {
        e.state = state; e.timer = duration; e.reason = reason; e.stalled = 0;
        e.history.push(state); if (e.history.length > 16) e.history.shift();
    }
    function localPoint(e, env, anchor, distance, startAngle) {
        for (let i = 0; i < 8; i++) {
            const a = startAngle + i * e.side * Math.PI / 4;
            const p = { x: anchor.x + Math.cos(a) * distance, y: anchor.y + Math.sin(a) * distance };
            if (env.blocked(p.x, p.y, e.radius + 6) || Math.hypot(p.x - e.x, p.y - e.y) < 45) continue;
            if (env.reachable && !env.reachable(e.x, e.y, p.x, p.y)) continue;
            return p;
        }
        return null;
    }
    function patrol(e, env) {
        e.lastSeen = null; e.searchAnchor = null; e.memory = 0;
        e.goal = localPoint(e, env, e.home, 140 + e.random() * 180, e.random() * Math.PI * 2);
        enter(e, 'patrol', 3, e.goal ? 'След остыл: возвращается к обходу своей зоны' : 'Осматривает зону: свободного пути пока нет');
    }
    function startSearch(e) {
        e.searchAnchor = { ...e.lastSeen }; e.checked = 0; e.goal = { ...e.lastSeen };
        e.searchAngle = e.angle + e.side * Math.PI / 2;
        enter(e, 'search', 6, 'Потерял видимость: сначала проверит последнее место');
    }
    function nextCheck(e, env) {
        if (e.checked >= e.profile.checks || e.memory <= 0) { patrol(e, env); return; }
        e.checked++;
        // Expand around the frozen observation, not the player's new position.
        e.goal = localPoint(e, env, e.searchAnchor, 120 + e.checked * 50,
            e.searchAngle + e.checked * e.side * 1.7);
        if (!e.goal) { enter(e, 'inspect', 0.5, 'Проход закрыт: осматривается и пробует другую сторону'); return; }
        enter(e, 'sweep', 3, `Пусто: проверяет соседний проход ${e.checked}/${e.profile.checks}`);
    }
    function relocate(e, env, reason) {
        const focus = e.lastSeen;
        if (!focus) { patrol(e, env); return; }
        const base = Math.atan2(e.y - focus.y, e.x - focus.x);
        for (const side of [e.side, -e.side]) {
            for (const offset of [0.65, 1.05, 0.35]) {
                const a = base + side * offset;
                const p = { x: focus.x + Math.cos(a) * e.preferred, y: focus.y + Math.sin(a) * e.preferred };
                if (env.blocked(p.x, p.y, e.radius + 6) || !env.clear(p.x, p.y, focus.x, focus.y)) continue;
                if (env.reachable && !env.reachable(e.x, e.y, p.x, p.y)) continue;
                if (Math.hypot(p.x - e.x, p.y - e.y) < 60) continue;
                e.goal = p; e.side = -side; e.relocateFailed = false;
                enter(e, 'relocate', 1.4 + e.random() * 0.5, reason); return;
            }
        }
        e.goal = null; e.relocateFailed = true;
        enter(e, 'recover', 0.6, 'Нет безопасной боковой позиции');
    }
    function move(e, target, env, dt) {
        if (!target) return;
        const next = env.waypoint(e.x, e.y, target.x, target.y);
        const dx = next.x - e.x, dy = next.y - e.y, d = Math.hypot(dx, dy);
        const oldX = e.x, oldY = e.y;
        if (d > 1) {
            if (!e.visible) e.angle = Math.atan2(dy, dx);
            env.move(e, dx / d * Math.min(d, e.profile.speed * dt), dy / d * Math.min(d, e.profile.speed * dt));
        }
        if (Math.hypot(e.x - oldX, e.y - oldY) < dt * 10) e.stalled += dt;
        else e.stalled = 0;
    }
    const searching = ['search', 'inspect', 'sweep'];
    function update(e, target, env, dt) {
        if (e.hp <= 0) return;
        const p = e.profile;
        // Only perception accesses live target coordinates. No shared telepathic memory.
        const visible = target.hp > 0 && Math.hypot(target.x - e.x, target.y - e.y) < 760 &&
            env.clear(e.x, e.y, target.x, target.y);
        e.visible = visible;
        if (visible) { e.lastSeen = { x: target.x, y: target.y }; e.memory = 16; }
        else e.memory = Math.max(0, e.memory - dt);
        const hurt = e.hp < e.previousHP;
        e.previousHP = e.hp;
        e.hurtCooldown = Math.max(0, e.hurtCooldown - dt);
        e.timer -= dt;
        if (['idle', 'patrol', ...searching].includes(e.state) && visible) {
            e.goal = null; e.searchAnchor = null; e.checked = 0; e.flanked = false;
            enter(e, 'react', p.reaction + e.random() * 0.18, 'Обнаружил игрока: сначала реакция, затем атака');
            return;
        }
        if (e.state === 'idle') { patrol(e, env); return; }
        if (e.state === 'patrol') {
            move(e, e.goal, env, dt);
            if (!e.goal || Math.hypot(e.x-e.goal.x, e.y-e.goal.y)<20 || e.timer<=0 || e.stalled>0.6) patrol(e, env);
            return;
        }
        if (!visible && e.lastSeen && !searching.includes(e.state)) startSearch(e);
        if (searching.includes(e.state)) {
            if (e.memory <= 0) { patrol(e, env); return; }
            if (e.state === 'inspect') {
                e.angle += dt * 2.5;
                if (e.timer<=0) nextCheck(e, env);
            } else {
                move(e, e.goal, env, dt);
                if (Math.hypot(e.x-e.goal.x,e.y-e.goal.y)<25 || e.timer<=0 || e.stalled>0.7) {
                    e.goal = null;
                    enter(e, 'inspect', 0.55 + e.random()*0.25, 'Точка пуста: осматривает соседние направления');
                }
            }
            return;
        }
        if (!e.lastSeen) { patrol(e, env); return; }
        const focus = e.lastSeen;
        e.angle = Math.atan2(focus.y - e.y, focus.x - e.x);
        if (hurt && visible && e.hurtCooldown === 0 && p.minRange > 0 && !['react', 'aim', 'burst'].includes(e.state)) {
            e.hurtCooldown = 2;
            relocate(e, env, 'Получил урон: пробует другой угол');
        }
        const distance = Math.hypot(focus.x - e.x, focus.y - e.y);
        switch (e.state) {
            case 'react':
                if (e.timer <= 0) {
                    if (e.type === 'flanker' && !e.flanked) {
                        e.flanked = true; relocate(e, env, 'Обходчик: сначала боковой угол, потом атака');
                    } else enter(e, 'approach', 2, 'Реакция завершена');
                }
                break;
            case 'approach':
                if (distance < p.minRange) { relocate(e, env, 'Игрок слишком близко'); break; }
                if (distance < e.preferred + (e.type === 'rusher' ? 0 : 110)) {
                    if (env.canAttack && !env.canAttack(e)) {
                        enter(e, 'support', 0.35, 'Союзник атакует или закрывает линию: не стреляет сквозь него'); break;
                    }
                    e.aim = e.angle;
                    enter(e, 'aim', p.windup + e.random() * 0.18,
                        e.type === 'rusher' ? 'Присел перед рывком: направление скоро зафиксируется' : 'Остановился: предупреждает перед выстрелом');
                } else {
                    move(e, focus, env, dt);
                    if (e.stalled > 0.6 || e.timer <= 0) {
                        if (e.type === 'rusher') enter(e, 'approach', 2, 'Продолжает сближение по проходу');
                        else relocate(e, env, 'Нужен другой подход');
                    }
                }
                break;
            case 'support':
                if (e.timer<=0) {
                    if (env.canAttack && !env.canAttack(e)) relocate(e, env, 'Линия занята: ищет другой угол, а не стоит в очереди');
                    else enter(e, 'approach', 1.5, 'Проверяет окно для своей атаки');
                }
                break;
            case 'aim':
                if (e.timer > 0.18) e.aim = e.angle;
                if (e.timer <= 0) {
                    if (e.type === 'rusher') {
                        e.hitSwing = false;
                        enter(e, 'lunge', 0.24, 'Короткий рывок по фиксированному направлению');
                    } else {
                        e.shots = p.burst + (e.random() < p.extraShot ? 1 : 0);
                        enter(e, 'burst', 0, e.type === 'heavy' ? 'Один медленный тяжёлый снаряд' : 'Короткая очередь по зафиксированному направлению');
                    }
                }
                break;
            case 'burst':
                if (e.timer <= 0) {
                    env.fire(e, e.aim + (e.random() - 0.5) * p.spread);
                    e.shots--; e.timer = p.interval;
                    if (!e.shots) enter(e, 'recover', p.recovery + e.random() * 0.4, 'Окно для ответной атаки');
                }
                break;
            case 'lunge':
                env.move(e, Math.cos(e.aim)*390*dt, Math.sin(e.aim)*390*dt);
                if (!e.hitSwing && env.strike && env.strike(e)) e.hitSwing = true;
                if (e.timer<=0) {
                    const retreat = { x: focus.x-Math.cos(e.aim)*100, y: focus.y-Math.sin(e.aim)*100 };
                    e.goal = env.blocked(retreat.x,retreat.y,e.radius+6) ? null : retreat;
                    enter(e, 'recover', p.recovery, 'Удар завершён: отходит и даёт окно для ответа');
                }
                break;
            case 'recover':
                if (e.type === 'rusher' && e.goal) move(e, e.goal, env, dt);
                if (e.timer <= 0) {
                    e.goal = null;
                    if (e.type !== 'rusher' && !e.relocateFailed && e.random() < p.relocateChance) relocate(e, env, 'После атаки меняет угол');
                    else { e.relocateFailed = false; enter(e, 'approach', 2, 'Продолжает давление на своей дистанции'); }
                }
                break;
            case 'relocate':
                move(e, e.goal, env, dt);
                if (Math.hypot(e.x - e.goal.x, e.y - e.goal.y) < 18 || e.timer <= 0 || e.stalled > 0.6) {
                    e.goal = null;
                    enter(e, 'approach', 2, 'Смещение завершено');
                }
                break;
        }
    }
    const api = { create, update, labels, profiles };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.ShooterAI = api;
})(globalThis);
