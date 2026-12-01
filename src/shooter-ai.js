/* Experimental arcade shooter brain. No DOM, no campaign dependencies.
   Perception is the only place allowed to read the live target position. */
(function (root) {
    'use strict';
    const labels = {
        idle: 'Ожидает', react: 'Заметил игрока', approach: 'Выбирает дистанцию',
        aim: 'Готовит очередь', burst: 'Стреляет', recover: 'Пауза после очереди',
        relocate: 'Меняет позицию', search: 'Проверяет последнее место'
    };
    function create(x, y, random) {
        return { x, y, radius: 20, hp: 75, maxHP: 75, previousHP: 75,
            state: 'idle', timer: 0, visible: false, lastSeen: null, memory: 0,
            angle: Math.PI, aim: Math.PI, goal: null, shots: 0, hurtCooldown: 0,
            preferred: 330 + random() * 100, side: random() < 0.5 ? -1 : 1,
            random, reason: 'Нет видимой цели', history: ['idle'], stalled: 0 };
    }
    function enter(e, state, duration, reason) {
        e.state = state; e.timer = duration; e.reason = reason; e.stalled = 0;
        e.history.push(state); if (e.history.length > 12) e.history.shift();
    }
    function relocate(e, env, reason) {
        const focus = e.lastSeen;
        if (!focus) { enter(e, 'idle', 0, 'Цель забыта'); return; }
        const base = Math.atan2(e.y - focus.y, e.x - focus.x);
        // Randomness chooses valid lateral firing positions, never arbitrary map corners.
        for (const side of [e.side, -e.side]) {
            for (const offset of [0.65, 1.05, 0.35]) {
                const a = base + side * offset;
                const p = { x: focus.x + Math.cos(a) * e.preferred, y: focus.y + Math.sin(a) * e.preferred };
                if (env.blocked(p.x, p.y, e.radius + 6) || !env.clear(p.x, p.y, focus.x, focus.y)) continue;
                if (Math.hypot(p.x - e.x, p.y - e.y) < 60) continue;
                e.goal = p; e.side = -side;
                enter(e, 'relocate', 1.4 + e.random() * 0.5, reason); return;
            }
        }
        e.goal = null;
        enter(e, 'recover', 0.6, 'Нет безопасной боковой позиции');
    }
    function move(e, target, env, dt) {
        const next = env.waypoint(e.x, e.y, target.x, target.y);
        const dx = next.x - e.x, dy = next.y - e.y, d = Math.hypot(dx, dy);
        const oldX = e.x, oldY = e.y;
        if (d > 1) env.move(e, dx / d * Math.min(d, 155 * dt), dy / d * Math.min(d, 155 * dt));
        if (Math.hypot(e.x - oldX, e.y - oldY) < dt * 10) e.stalled += dt;
        else e.stalled = 0;
    }
    function update(e, target, env, dt) {
        if (e.hp <= 0) return;
        const visible = target.hp > 0 && Math.hypot(target.x - e.x, target.y - e.y) < 760 &&
            env.clear(e.x, e.y, target.x, target.y);
        e.visible = visible;
        if (visible) { e.lastSeen = { x: target.x, y: target.y }; e.memory = 4; }
        else e.memory = Math.max(0, e.memory - dt);
        const hurt = e.hp < e.previousHP;
        e.previousHP = e.hp;
        e.hurtCooldown = Math.max(0, e.hurtCooldown - dt);
        e.timer -= dt;
        if (e.state === 'idle') {
            if (visible) enter(e, 'react', 0.28 + e.random() * 0.18, 'Новая цель: задержка реакции');
            return;
        }
        if (!e.memory) {
            e.lastSeen = null; e.goal = null;
            enter(e, 'idle', 0, 'Потерял след: не знает, где игрок'); return;
        }
        const focus = e.lastSeen;
        e.angle = Math.atan2(focus.y - e.y, focus.x - e.x);
        if (!visible && !['search', 'relocate', 'react'].includes(e.state)) {
            enter(e, 'search', 4, 'Пропала видимость: идёт к последней замеченной точке');
        }
        if (hurt && visible && e.hurtCooldown === 0 && !['react', 'aim', 'burst'].includes(e.state)) {
            e.hurtCooldown = 2;
            relocate(e, env, 'Получил урон: пробует другой угол');
        }
        const distance = Math.hypot(focus.x - e.x, focus.y - e.y);
        switch (e.state) {
            case 'react':
                if (e.timer <= 0) enter(e, visible ? 'approach' : 'search', 1.5, 'Реакция завершена');
                break;
            case 'approach':
                if (distance < 220) { relocate(e, env, 'Игрок слишком близко'); break; }
                if (visible && distance < e.preferred + 110) {
                    e.aim = e.angle;
                    enter(e, 'aim', 0.42 + e.random() * 0.18, 'Встал: предупреждает перед очередью');
                } else {
                    move(e, focus, env, dt);
                    if (e.stalled > 0.6 || e.timer <= 0) relocate(e, env, 'Нужен другой подход');
                }
                break;
            case 'aim':
                // Lock direction before firing: strafing can evade the whole burst.
                if (e.timer > 0.18) e.aim = e.angle;
                if (e.timer <= 0) {
                    e.shots = 3 + (e.random() < 0.35 ? 1 : 0);
                    enter(e, 'burst', 0, 'Короткая очередь по зафиксированному направлению');
                }
                break;
            case 'burst':
                if (e.timer <= 0) {
                    const angle = e.aim + (e.random() - 0.5) * 0.12;
                    env.fire(e, angle); e.shots--; e.timer = 0.16;
                    if (!e.shots) enter(e, 'recover', 0.75 + e.random() * 0.4, 'Окно для ответной атаки');
                }
                break;
            case 'recover':
                if (e.timer <= 0) {
                    if (e.random() < 0.8) relocate(e, env, 'После очереди меняет угол');
                    else enter(e, 'approach', 1.2, 'Иногда удерживает удобную позицию');
                }
                break;
            case 'relocate':
                move(e, e.goal, env, dt);
                if (Math.hypot(e.x - e.goal.x, e.y - e.goal.y) < 18 || e.timer <= 0 || e.stalled > 0.6) {
                    e.goal = null;
                    enter(e, visible ? 'approach' : 'search', 1.5, 'Смещение завершено');
                }
                break;
            case 'search':
                if (visible) enter(e, 'react', 0.24, 'Снова заметил: не стреляет мгновенно');
                else if (distance > 25) move(e, focus, env, dt);
                break;
        }
    }
    const api = { create, update, labels };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.ShooterAI = api;
})(globalThis);
