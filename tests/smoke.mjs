// Dependency-free smoke test: runs the game's simulation modules in Node with
// minimal stubs, so level geometry and core mechanics are verified without a browser.
import { Level } from '../src/game/Level.js';
import { Physics } from '../src/game/Physics.js';
import { Player } from '../src/game/Player.js';
import { Crawlid, Vengefly, FalseKnight } from '../src/game/Enemies.js';
import { ParticleSystem } from '../src/game/Particles.js';
import { Camera } from '../src/game/Camera.js';
import { SaveData } from '../src/game/Save.js';

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

let passed = 0;
const failures = [];

function check(cond, label) {
  if (cond) {
    passed++;
  } else {
    failures.push(label);
    console.error('  FAIL  ' + label);
  }
}

function section(name) {
  console.log('\n' + name);
}

const DT = 1 / 60;

function makeInput(down = [], pressed = [], released = []) {
  const downSet = new Set(down);
  const pressedSet = new Set(pressed);
  const releasedSet = new Set(released);
  return {
    godMode: false,
    isDown: (a) => downSet.has(a),
    wasPressed: (a) => pressedSet.has(a),
    wasReleased: (a) => releasedSet.has(a)
  };
}

const IDLE = makeInput();

function makeSound() {
  const calls = [];
  const record = (name) => (...args) => { calls.push(name + (args.length ? ':' + args.join(',') : '')); };
  return {
    calls,
    playJump: record('jump'),
    playDash: record('dash'),
    playSlash: record('slash'),
    playHit: record('hit'),
    playHurt: record('hurt'),
    playHeal: record('heal'),
    playGeo: record('geo'),
    playDoor: record('door'),
    playRoar: record('roar'),
    playBenchSit: record('bench'),
    playSoulCollection: record('soul'),
    playSpell: record('spell'),
    playFocusCharge: () => ({ osc: { stop() {} } })
  };
}

// clip = true ignores parts of the rect that hang outside the map (gates may)
function rectOverlapsSolid(level, rect, clip = false) {
  const ts = level.tileSize;
  const c0 = Math.floor(rect.x / ts);
  const c1 = Math.floor((rect.x + rect.width - 0.001) / ts);
  const r0 = Math.floor(rect.y / ts);
  const r1 = Math.floor((rect.y + rect.height - 0.001) / ts);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (clip && (r < 0 || r >= level.rows || c < 0 || c >= level.cols)) continue;
      if (level.getTile(r, c) === 1) return true;
    }
  }
  return false;
}

function rectInsideMap(level, rect) {
  const ts = level.tileSize;
  return rect.x >= 0 && rect.y >= 0 &&
         rect.x + rect.width <= level.cols * ts &&
         rect.y + rect.height <= level.rows * ts;
}

function rectOverlapsSpikes(level, rect) {
  const ts = level.tileSize;
  const c0 = Math.floor(rect.x / ts);
  const c1 = Math.floor((rect.x + rect.width - 0.001) / ts);
  const r0 = Math.floor(rect.y / ts);
  const r1 = Math.floor((rect.y + rect.height - 0.001) / ts);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (level.getTile(r, c) === 2) return true;
    }
  }
  return false;
}

// Drops a probe straight down and returns how far it fell before hitting ground
function groundBelow(level, x, y) {
  const ts = level.tileSize;
  for (let dy = 0; dy < level.rows * ts; dy += 4) {
    if (level.isPositionSolid(x, y + dy)) return dy;
  }
  return Infinity;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/* ------------------------------------------------------------------ */
section('Level geometry');

const level = new Level();
check(level.rooms.length === 3, 'three rooms exist');

for (let i = 0; i < level.rooms.length; i++) {
  const room = level.rooms[i];
  level.loadRoom(i);

  check(!!room.name && !!room.subtitle, `room ${i} has a name and subtitle`);
  check(!!room.ambient, `room ${i} defines ambient lighting`);
  check(Array.isArray(room.gates) && room.gates.length > 0, `room ${i} has at least one gate`);

  // Interactables must sit in open space above ground
  room.benches.forEach((b, n) => {
    check(!rectOverlapsSolid(level, b), `room ${i} bench ${n} is not inside rock`);
    check(groundBelow(level, b.x + b.width / 2, b.y + b.height) < 60, `room ${i} bench ${n} stands on ground`);
  });

  room.tablets.forEach((t, n) => {
    const rect = { x: t.x, y: t.y, width: 30, height: 45 };
    check(!rectOverlapsSolid(level, rect), `room ${i} tablet ${n} is not inside rock`);
    check(groundBelow(level, t.x + 15, t.y + 45) < 60, `room ${i} tablet ${n} stands on ground`);
  });

  room.geoRocks.forEach((r, n) => {
    const rect = { x: r.x, y: r.y, width: 40, height: 40 };
    check(!rectOverlapsSolid(level, rect), `room ${i} geo rock ${n} is not inside rock`);
  });

  room.enemies.forEach((e, n) => {
    const size = e.type === 'boss' ? { width: 90, height: 110 } : e.type === 'crawlid' ? { width: 32, height: 24 } : { width: 28, height: 28 };
    const rect = { x: e.x, y: e.y, width: size.width, height: size.height };
    check(!rectOverlapsSolid(level, rect), `room ${i} enemy ${n} spawns in open space`);
  });

  // Every gate must drop the knight somewhere sane in the target room
  room.gates.forEach((gate, n) => {
    level.loadRoom(gate.targetRoom);
    const target = level.currentRoom;
    const spawn = { x: gate.spawnX, y: gate.spawnY, width: 24, height: 42 };

    check(rectInsideMap(level, spawn), `room ${i} gate ${n} spawn is inside the map`);
    check(!rectOverlapsSolid(level, spawn), `room ${i} gate ${n} spawn is not inside rock`);
    check(!rectOverlapsSpikes(level, spawn), `room ${i} gate ${n} spawn is not on spikes`);
    check(groundBelow(level, gate.spawnX + 12, gate.spawnY + 42) < 400, `room ${i} gate ${n} spawn has ground below`);

    // Arriving must not immediately trigger another gate (no ping-pong)
    const reentry = target.gates.some(g => overlaps(spawn, g));
    check(!reentry, `room ${i} gate ${n} spawn does not re-trigger a gate`);

    // The gate itself must be reachable: not buried in rock
    level.loadRoom(i);
    const gateRect = { x: gate.x, y: gate.y, width: gate.width, height: gate.height };
    check(!rectOverlapsSolid(level, gateRect, true), `room ${i} gate ${n} is in open space`);
  });
}

level.loadRoom(0);

/* ------------------------------------------------------------------ */
section('Physics');

{
  // Fast bodies must not tunnel through 40px tiles
  const body = { x: 500, y: 100, width: 24, height: 42, vx: 0, vy: 3000 };
  for (let i = 0; i < 40; i++) {
    body.vy = 3000;
    Physics.checkCollisions(body, level, 1 / 30);
  }
  check(body.y === 680 - 42, `fast body lands on the floor (y=${body.y})`);
  check(body.onGround === true, 'fast body reports onGround');
}

{
  // Walking into a wall stops at the wall face and flags the contact
  const body = { x: 300, y: 300, width: 24, height: 42, vx: -400, vy: 0 };
  for (let i = 0; i < 60; i++) Physics.checkCollisions(body, level, DT);
  check(body.x === 40, `body stops at the left wall (x=${body.x})`);
  check(body.onWallLeft === true, 'body reports onWallLeft');
}

{
  // Spike hitbox is inset, so brushing the corner of a spike tile is survivable
  const spike = { x: 800, y: 960, width: 24, height: 42, vx: 0, vy: 0 };
  level.loadRoom(1);
  Physics.checkCollisions(spike, level, DT);
  check(spike.touchingSpikes === true, 'standing in the spike field registers a hazard');
  level.loadRoom(0);
}

/* ------------------------------------------------------------------ */
section('Player movement');

function makePlayer(x, y) {
  const p = new Player(x, y);
  p.onRest = () => { p.rested = true; };
  return p;
}

{
  // Settle on the floor, then measure a full jump
  const p = makePlayer(500, 638);
  const particles = new ParticleSystem();
  const sound = makeSound();
  const camera = new Camera(960, 540);
  for (let i = 0; i < 10; i++) p.update(DT, IDLE, level, particles, sound, camera);
  check(p.onGround, 'player settles on the floor');

  let apex = p.y;
  const jumpInput = makeInput(['jump'], ['jump']);
  p.update(DT, jumpInput, level, particles, sound, camera);
  for (let i = 0; i < 90; i++) {
    p.update(DT, makeInput(['jump']), level, particles, sound, camera);
    apex = Math.min(apex, p.y);
  }
  const height = 638 - apex;
  check(height > 140 && height < 200, `jump height is sane (${height.toFixed(1)}px)`);
}

{
  // Wall cling engages on contact without pressing into the wall
  const p = makePlayer(40, 300);
  const particles = new ParticleSystem();
  const sound = makeSound();
  const camera = new Camera(960, 540);
  for (let i = 0; i < 20; i++) p.update(DT, IDLE, level, particles, sound, camera);
  check(p.isWallClinging, 'player clings to a wall on contact');
  check(p.vy <= p.wallSlideSpeed + 0.001, `wall slide caps fall speed (vy=${p.vy.toFixed(1)})`);
}

{
  // Spikes hurt and return the knight to the last safe footing
  level.loadRoom(1);
  const p = makePlayer(700, 958);
  const particles = new ParticleSystem();
  const sound = makeSound();
  const camera = new Camera(960, 540);
  for (let i = 0; i < 10; i++) p.update(DT, IDLE, level, particles, sound, camera);
  const safeX = p.lastSafeX;
  const safeY = p.lastSafeY;
  check(p.onGround && !p.touchingSpikes, 'player stands safely before the spikes');

  p.x = 900;
  p.y = 940;
  for (let i = 0; i < 30; i++) p.update(DT, IDLE, level, particles, sound, camera);
  check(p.health === 4, `spikes cost one mask (health=${p.health})`);
  check(p.x === safeX && p.y === safeY, 'player is returned to the last safe footing');
  check(p.invincibilityTimer > 0, 'spike recovery grants brief invulnerability');
  level.loadRoom(0);
}

{
  // Resting at a bench heals, refills soul and moves the checkpoint
  const p = makePlayer(180, 638);
  const particles = new ParticleSystem();
  const sound = makeSound();
  const camera = new Camera(960, 540);
  p.health = 2;
  for (let i = 0; i < 10; i++) p.update(DT, IDLE, level, particles, sound, camera);
  p.update(DT, makeInput(['down']), level, particles, sound, camera);
  check(p.isSitting, 'holding down on a bench sits the knight');
  check(p.health === p.maxHealth && p.soul === p.maxSoul, 'resting restores health and soul');
  check(p.respawnRoom === 0 && p.rested === true, 'resting updates the checkpoint and saves');
}

{
  // Death and full respawn
  const p = makePlayer(180, 638);
  const particles = new ParticleSystem();
  const sound = makeSound();
  const camera = new Camera(960, 540);
  p.health = 1;
  p.takeDamage(1, sound, particles, camera, 400);
  check(p.isDead, 'losing the last mask kills the knight');
  p.respawnFull();
  check(!p.isDead && p.health === p.maxHealth && p.isSitting, 'respawnFull wakes the knight at the bench');
}

/* ------------------------------------------------------------------ */
section('Enemies');

{
  level.loadRoom(2);
  const particles = new ParticleSystem();
  const sound = makeSound();
  const camera = new Camera(960, 540);
  const farPlayer = makePlayer(250, 638);

  const boss = new FalseKnight(600, 570);
  boss.beginIntro();
  check(boss.state === 'dormant', 'boss starts dormant');
  check(boss.isHarmless(), 'dormant boss does not hurt the player');

  for (let i = 0; i < 60; i++) boss.update(DT, farPlayer, level, particles, sound, camera);
  check(boss.state === 'intro', 'boss wakes when the knight enters the hall');

  for (let i = 0; i < 90; i++) boss.update(DT, farPlayer, level, particles, sound, camera);
  check(boss.state !== 'intro' && boss.state !== 'dormant', 'boss finishes its intro');
  check(!boss.isHarmless(), 'awake boss is dangerous');

  // Enrage at half health
  boss.hp = Math.floor(boss.maxHp / 2);
  boss.update(DT, farPlayer, level, particles, sound, camera);
  check(boss.enraged === true && boss.state === 'roar', 'boss enrages at half health');

  for (let i = 0; i < 80; i++) boss.update(DT, farPlayer, level, particles, sound, camera);

  // Enraged slam sends shockwaves both ways
  boss.state = 'attacking';
  boss.maceState = 'slamming';
  boss.stateTimer = 0;
  for (let i = 0; i < 40; i++) boss.update(DT, farPlayer, level, particles, sound, camera);
  check(Array.isArray(boss.spawnShockwave) && boss.spawnShockwave.length === 2, 'enraged slam sends two shockwaves');

  // Death
  boss.takeDamage(999, 0, particles, sound, camera);
  check(boss.isDead && boss.deathTimer > 0, 'boss dies with a death animation');
  for (let i = 0; i < 200; i++) boss.update(DT, farPlayer, level, particles, sound, camera);
  check(boss.deathTimer <= 0, 'boss death animation finishes');

  // Crawlid turns around at ledges
  const crawlid = new Crawlid(500, 696);
  for (let i = 0; i < 240; i++) crawlid.update(DT, farPlayer, level, particles, sound, camera);
  check(!crawlid.isDead && Math.abs(crawlid.vx) > 0, 'crawlid keeps patrolling');

  // Vengefly chases without dividing by zero
  const fly = new Vengefly(950, 520);
  const near = makePlayer(950, 520);
  for (let i = 0; i < 30; i++) fly.update(DT, near, level, particles, sound, camera);
  check(Number.isFinite(fly.vx) && Number.isFinite(fly.vy), 'vengefly velocity stays finite');
  level.loadRoom(0);
}

/* ------------------------------------------------------------------ */
section('Particles and save data');

{
  const particles = new ParticleSystem();
  const sound = makeSound();
  const p = makePlayer(500, 638);

  particles.spawnGeo(520, 640, 3, 3);
  check(particles.geos.length === 3, 'geo spawns as individual coins');

  for (let i = 0; i < 120; i++) particles.update(DT, p, level, sound);
  check(p.geo > 0, `geo is vacuumed up (geo=${p.geo})`);
  check(sound.calls.includes('geo'), 'collecting geo plays a sound');

  particles.spawnSoulAbsorb(600, 500, p);
  particles.clearTransient();
  check(particles.particles.every(part => part.type === 'spore'), 'clearTransient keeps only spores');
  particles.clear();
  check(particles.particles.length === 0 && particles.geos.length === 0, 'clear empties the system');
}

{
  check(SaveData.exists() === false, 'no save exists initially');
  SaveData.store({ respawnRoom: 1, respawnX: 720, respawnY: 958, geo: 12, doubleJumpUnlocked: true, bossDefeated: true });
  const loaded = SaveData.load();
  check(loaded && loaded.respawnRoom === 1 && loaded.bossDefeated === true, 'save round-trips');
  check(SaveData.exists() === true, 'save is detected');
  SaveData.clear();
  check(SaveData.exists() === false, 'save can be cleared');
}

/* ------------------------------------------------------------------ */
console.log('\n' + passed + ' checks passed, ' + failures.length + ' failed');
if (failures.length) {
  console.error('\nFailures:');
  failures.forEach(f => console.error(' - ' + f));
  process.exit(1);
}
console.log('Smoke test OK');
