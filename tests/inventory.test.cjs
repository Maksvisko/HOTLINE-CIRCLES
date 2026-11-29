const { test } = require('node:test');
const assert = require('node:assert/strict');
const Inventory = require('../src/inventory.js');
const templates = { pistol: { ammo: Infinity }, rifle: { ammo: 45 }, shotgun: { ammo: 12 } };

test('physical transfers conserve identities, ammo, capacities and reserved personal item', () => {
    const inv = Inventory.create(templates, 'pistol', 2);
    const a = inv.make('rifle'), b = inv.make('rifle');
    assert.equal(a.weapon.ammo, 90);
    assert.equal(a.weapon.ammoCapacity, 90);
    assert.equal(inv.take(a), null);
    assert.equal(inv.personal.location, 'reserved');
    a.weapon.ammo = 11;
    assert.equal(inv.take(b), a);
    b.weapon.ammo = 0;
    assert.equal(inv.take(a), b);
    assert.equal(inv.current.weapon.ammo, 11);
    assert.equal(inv.drop(), a);
    assert.equal(inv.current, inv.personal);
    assert.equal(inv.drop(), null);
    assert.equal(inv.personal.weapon.ammo, Infinity);
    assert.equal(templates.rifle.ammo, 45);
    assert.throws(() => inv.take(Inventory.create(templates, 'pistol').make('rifle')), /another session/);
    assert.throws(() => inv.make('missing'), RangeError);
});
