import test from 'node:test';
import assert from 'node:assert/strict';
import { makeClaude, makeHub } from './fake-claude.mjs';
import { demands, listen, until, wait } from './links.mjs';
import { openLobby, openPresence } from '../js/net/presence.js';
import { writeHost, writeMe } from '../js/net/protocol.js';

demands('claude', async () => {
  const hub = makeHub();
  return { open: () => openPresence('kmpqr', { use: makeClaude(hub).use }), end: async () => {} };
});

test('claude: a break in the connection throws nobody out', { timeout: 30000 }, async () => {
  const hub = makeHub();
  const claudes = [makeClaude(hub), makeClaude(hub), makeClaude(hub)];
  const [a, b, c] = await Promise.all(claudes.map((k) => openPresence('x', { use: k.use })));
  a.set('me', 1);
  b.set('me', 2);
  assert.ok(await until(() => a.peers.size === 2 && b.peers.size === 2));
  await wait(3100);
  const logs = [listen(a), listen(b)];
  claudes[1].offline(800);
  await wait(2500);
  assert.deepEqual(logs, [[], []], 'a short one goes unnoticed');

  claudes[1].offline(4500);
  assert.ok(b.deaf);
  assert.ok(await until(() => b.state === 'lost' && !a.peers.has(b.id)));
  c.close();
  b.set('me', 3);
  assert.ok(await until(() => b.state === 'open' && !b.deaf, 6000));
  assert.ok(await until(() => a.peers.get(b.id)?.fields.me === 3), 'the others take it back in');
  assert.ok(await until(() => !b.peers.has(c.id)), 'who left meanwhile is gone');
  assert.deepEqual(logs[1], ['lost', 'open', `leave ${c.id}`], 'and nobody else ever was');

  claudes[1].end('revoked');
  assert.ok(await until(() => b.state === 'lost' && !a.peers.size), 'until Claude ends it');
  assert.ok(b.deaf);
  a.close();
  b.close();
});

test('claude: whoever tries again before the first try is through is not lost to the others', { timeout: 20000 }, async () => {
  const hub = makeHub();
  const friend = await openPresence('kmpqr', { use: makeClaude(hub).use });
  const { use } = makeClaude(hub);
  const first = openPresence('kmpqr', { use });
  await wait(30);
  const second = openPresence('kmpqr', { use });
  await first.then((link) => link.close(), () => {});
  const link = await second;
  link.set('me', 'here');
  await wait(3500);
  assert.equal(friend.peers.get(link.id)?.fields.me, 'here');
  friend.close();
  link.close();
});

test('claude: only people count, and only fields that are fields', { timeout: 20000 }, async () => {
  const hub = makeHub();
  const a = await openPresence('x', { use: makeClaude(hub).use });
  const log = listen(a);
  (await makeClaude(hub, { kind: 'agent' }).use('room')).presence({ at: 'x', me: [1, 'a program'] });
  (await makeClaude(hub).use('room')).presence({ at: ['x'], me: [1, 'nowhere'] });
  const odd = await makeClaude(hub).use('room');
  odd.presence({ at: 'x', me: 5, host: [1.5, 1], snap: [], BIG: [1, 1], follow: { of: 'x' }, in: [1, 'fine'] });
  await until(() => log.length === 2);
  await wait(1200);
  const [id] = a.peers.keys();
  assert.deepEqual(log, [`join ${id}`, 'in "fine"']);
  odd.presence({ in: null, me: [2, { name: 'x' }] });
  assert.ok(await until(() => log.length === 4));
  assert.deepEqual(log.slice(2), ['me {"name":"x"}', 'in null']);
  assert.deepEqual(a.peers.get(id).fields, { me: { name: 'x' } });
  a.close();
});

test('claude: people in other rooms are not here, and one can move from room to room', { timeout: 20000 }, async () => {
  const hub = makeHub();
  const [x, y, z] = [makeClaude(hub), makeClaude(hub), makeClaude(hub)];
  const a = await openPresence('one', { use: x.use });
  const b = await openPresence('one', { use: y.use });
  const c = await openPresence('two', { use: z.use });
  for (const l of [a, b, c]) l.set('me', l.id);
  assert.ok(await until(() => a.peers.get(b.id)?.fields.me === b.id));
  await wait(3100);
  assert.deepEqual([a.peers.size, b.peers.size, c.peers.size], [1, 1, 0]);

  const { id } = b;
  b.close();
  const moved = await openPresence('two', { use: y.use });
  assert.equal(moved.id, id);
  assert.ok(await until(() => !a.peers.size && c.peers.has(id)));
  assert.deepEqual(c.peers.get(id).fields, {}, 'what was said in the other room stays there');
  moved.set('me', 'back');
  assert.ok(await until(() => c.peers.get(id).fields.me === 'back'));
  for (const l of [a, c, moved]) l.close();
});

test('claude: open rooms can be seen, and only what makes sense is shown', { timeout: 20000 }, async () => {
  const hub = makeHub();
  const [x, y, z, me] = [makeClaude(hub), makeClaude(hub), makeClaude(hub), makeClaude(hub)];
  const lobby = await openLobby({ use: me.use });
  const a = await openPresence('kmpqr', { use: x.use });
  const b = await openPresence('kmpqr', { use: y.use });
  const rules = { arena: 'shuffle', lives: 3, cars: 6, level: 'normal' };
  const state = (phase) => writeHost({ root: 1, term: 1, rules, next: 'rink', phase, startsIn: null, roll: [], desc: null });
  a.set('me', writeMe({ name: 'Ann', buddy: 1 }));
  b.set('me', writeMe({ name: 'Ben', buddy: 2 }));
  a.set('host', state('lobby'));
  (await z.use('room')).presence({ at: '<b>', me: 7, host: [1, state('lobby')] });
  assert.ok(await until(() => lobby.rooms[0]?.count === 2));
  assert.deepEqual(lobby.rooms, [{ code: 'kmpqr', name: 'Ann', count: 2, playing: false }]);
  a.set('host', state('round'));
  assert.ok(await until(() => lobby.rooms[0].playing));
  (await z.use('room')).presence({ at: 'other', me: 'x', host: 'y' });
  await wait(300);
  assert.equal(lobby.rooms.length, 1, 'a room that nobody runs is not one');

  const own = await openPresence('kmpqr', { use: me.use });
  own.set('me', writeMe({ name: 'Cat', buddy: 3 }));
  await wait(300);
  assert.equal(lobby.rooms[0].count, 2, 'only the others are counted');
  for (const l of [b, own]) l.close();
  assert.ok(await until(() => lobby.rooms[0]?.count === 1));
  me.end('revoked');
  assert.deepEqual(lobby.rooms, [], 'nothing is nearby once Claude lets us go');
  a.close();
  lobby.close();
});

test('claude: no room feature means unavailable', async () => {
  const claude = makeClaude(makeHub(), { can: false });
  await assert.rejects(openPresence('x', { use: claude.use }), { code: 'unavailable' });
  await assert.rejects(openPresence('x', { use: () => new Promise(() => {}), patience: 50 }), { code: 'unavailable' });
  const broken = () => {
    throw new Error('no');
  };
  await assert.rejects(openPresence('x', { use: broken }), { code: 'unavailable' });
  assert.equal(await openLobby({ use: claude.use }), null);
});

test('claude: who is not let in hears so at once, and who is never connected waits no longer than they said', async () => {
  const claude = makeClaude(makeHub());
  claude.end('not_granted');
  await assert.rejects(openPresence('x', { use: claude.use }), { code: 'unavailable' });

  const slow = async () => {
    await wait(200);
    return { ...(await makeClaude(makeHub()).use('room')), connected: () => false, onConnection: () => () => {} };
  };
  const t = performance.now();
  await assert.rejects(openPresence('x', { use: slow, patience: 600 }), { code: 'blocked' });
  assert.ok(performance.now() - t < 800);
});
