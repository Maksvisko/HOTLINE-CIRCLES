/* Physical weapon instances: a permanent personal weapon and one replaceable slot.
   A transfer moves the same object; it never recreates ammo from a template. */
(function (root) {
    'use strict';
    function create(templates, personalType, ammoMultiplier = 1) {
        let nextId = 1;
        const instances = new Set();
        function make(type) {
            if (!Object.hasOwn(templates, type)) throw new RangeError('Unknown weapon: ' + type);
            const weapon = { ...templates[type] };
            if (Number.isFinite(weapon.ammo)) weapon.ammo *= ammoMultiplier;
            weapon.ammoCapacity = weapon.ammo;
            const item = { id: nextId++, weaponType: type, weapon, location: 'ground', radius: 20 };
            instances.add(item);
            return item;
        }
        const personal = make(personalType);
        personal.location = 'held';
        let current = personal;
        function take(item) {
            if (!instances.has(item)) throw new Error('Weapon belongs to another session');
            if (item === current) return null;
            if (item !== personal && item.location !== 'ground') throw new Error('Weapon is not on the ground');
            const dropped = current === personal ? null : current;
            current.location = current === personal ? 'reserved' : 'ground';
            current = item;
            current.location = 'held';
            return dropped;
        }
        function drop() { return take(personal); }
        return { make, take, drop, personal, get current() { return current; } };
    }
    const api = { create };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GameInventory = api;
})(globalThis);
