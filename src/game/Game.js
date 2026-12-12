import { Input } from './Input.js';
import { SoundManager } from './Sound.js';
import { Camera } from './Camera.js';
import { Level } from './Level.js';
import { Player } from './Player.js';
import { ParticleSystem } from './Particles.js';
import { UI } from './UI.js';
import { Crawlid, Vengefly, FalseKnight } from './Enemies.js';
import { SaveData } from './Save.js';

const VIEW_W = 960;
const VIEW_H = 540;
const MAX_FRAME_TIME = 1 / 30;
const TRANSITION_TIME = 0.28;

export class Game {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.ctx = this.canvas.getContext('2d');

    // Core engine subsystems
    this.input = new Input();
    this.sound = new SoundManager();
    this.camera = new Camera(VIEW_W, VIEW_H);
    this.level = new Level();
    this.particles = new ParticleSystem();
    this.ui = new UI(this);

    // Gameplay states
    this.state = 'MENU'; // 'MENU', 'PLAYING', 'PAUSED', 'DIALOGUE', 'TRANSITION', 'GAMEOVER'

    // Seated figure used as the menu backdrop
    const bench = this.level.rooms[0].benches[0];
    this.player = new Player(bench.x + bench.width / 2 - 12, bench.y + 12 - 42);
    this.player.isSitting = true;

    // Entities
    this.enemies = [];
    this.shockwaves = [];
    this.spells = [];
    this.activeBoss = null;

    // Progression
    this.bossDefeated = false;
    this.monarchWingsPickup = null;

    // Presentation state
    this.transition = null;
    this.areaTitle = null;
    this.prompt = null;
    this.closeDialogueCooldown = 0;
    this.dialogueOpenCooldown = 0;

    // Timers
    this.lastTime = 0;
    this.gameOverDelay = 0;
    this.hitFreezeTimer = 0;
    this.loopStarted = false;

    // Image assets
    this.assets = {
      knight: new Image(),
      dirtmouthBg: new Image(),
      cavernBg: new Image(),
      falseKnight: new Image(),
      falseKnightLeap: new Image(),
      falseKnightAttack: new Image()
    };
    this.processedAssets = {};
    this.backgrounds = {};

    this.assets.knight.src = '/assets/knight.png';
    this.assets.falseKnight.src = '/assets/false_knight.png';
    this.assets.falseKnightLeap.src = '/assets/false_knight_leap.png';
    this.assets.falseKnightAttack.src = '/assets/false_knight_attack.png';
    this.assets.dirtmouthBg.src = '/assets/dirtmouth_bg.png';
    this.assets.cavernBg.src = '/assets/cavern_bg.png';

    this.preprocessSprite('knight', this.assets.knight);
    this.preprocessSprite('falseKnight', this.assets.falseKnight);
    this.preprocessSprite('falseKnightLeap', this.assets.falseKnightLeap);
    this.preprocessSprite('falseKnightAttack', this.assets.falseKnightAttack);
    this.preprocessBackground('dirtmouth', this.assets.dirtmouthBg);
    this.preprocessBackground('cavern', this.assets.cavernBg);

    // Setup viewport
    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'PLAYING') this.pauseGame();
    });

    // Offscreen lighting mask canvas
    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = VIEW_W;
    this.lightCanvas.height = VIEW_H;
    this.lightCtx = this.lightCanvas.getContext('2d');

    this.ui.refreshMenu();
    this.startLoop();
  }

  /* --- Assets --- */

  // Sprites ship on a solid black plate; only the region connected to the border is keyed out
  // so the inked outlines inside the artwork survive.
  preprocessSprite(key, img) {
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = image.data;
        const w = canvas.width;
        const h = canvas.height;
        const isPlate = (i) => data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40;

        const visited = new Uint8Array(w * h);
        const stack = [];
        const push = (x, y) => {
          if (x < 0 || y < 0 || x >= w || y >= h) return;
          const idx = y * w + x;
          if (!visited[idx]) stack.push(idx);
        };

        for (let x = 0; x < w; x++) {
          push(x, 0);
          push(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          push(0, y);
          push(w - 1, y);
        }

        while (stack.length) {
          const idx = stack.pop();
          if (visited[idx]) continue;
          visited[idx] = 1;
          const i = idx * 4;
          if (!isPlate(i)) continue;
          data[i + 3] = 0;
          const x = idx % w;
          const y = (idx - x) / w;
          push(x + 1, y);
          push(x - 1, y);
          push(x, y + 1);
          push(x, y - 1);
        }

        ctx.putImageData(image, 0, 0);
        this.processedAssets[key] = canvas;
      } catch (e) {
        console.warn('Sprite preprocessing failed for ' + key + ':', e);
        this.processedAssets[key] = img;
      }
    };
  }

  // Backgrounds are framed paintings; crop the black border so they can tile without seams.
  preprocessBackground(key, img) {
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = image.data;
        const w = canvas.width;
        const h = canvas.height;
        const colHits = new Uint32Array(w);
        const rowHits = new Uint32Array(h);

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            if (Math.max(data[i], data[i + 1], data[i + 2]) > 26) {
              colHits[x]++;
              rowHits[y]++;
            }
          }
        }

        const firstIndex = (hits, limit) => {
          for (let i = 0; i < hits.length; i++) if (hits[i] > limit) return i;
          return 0;
        };
        const lastIndex = (hits, limit) => {
          for (let i = hits.length - 1; i >= 0; i--) if (hits[i] > limit) return i;
          return hits.length - 1;
        };

        const x0 = firstIndex(colHits, h * 0.03);
        const x1 = lastIndex(colHits, h * 0.03);
        const y0 = firstIndex(rowHits, w * 0.03);
        const y1 = lastIndex(rowHits, w * 0.03);

        if (x1 - x0 < w * 0.4 || y1 - y0 < h * 0.4) {
          this.backgrounds[key] = img;
          return;
        }

        const cropped = document.createElement('canvas');
        cropped.width = x1 - x0 + 1;
        cropped.height = y1 - y0 + 1;
        cropped.getContext('2d').drawImage(canvas, -x0, -y0);
        this.backgrounds[key] = cropped;
      } catch (e) {
        console.warn('Background preprocessing failed for ' + key + ':', e);
        this.backgrounds[key] = img;
      }
    };
  }

  /* --- Viewport --- */

  resizeCanvas() {
    const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
    this.canvas.width = Math.max(1, Math.round(VIEW_W * scale));
    this.canvas.height = Math.max(1, Math.round(VIEW_H * scale));

    // Keep the 16:9 frame centred instead of stretching it to the window
    this.canvas.style.width = this.canvas.width + 'px';
    this.canvas.style.height = this.canvas.height + 'px';

    this.ctx.imageSmoothingEnabled = false;
    this.camera.resize(VIEW_W, VIEW_H);
    this.updateCameraBounds();
  }

  updateCameraBounds() {
    if (!this.level) return;
    const room = this.level.currentRoom;
    const w = room.grid[0].length * this.level.tileSize;
    const h = room.grid.length * this.level.tileSize;
    this.camera.setBounds(0, 0, w, h);
  }

  /* --- Lifecycle --- */

  startLoop() {
    if (this.loopStarted) return;
    this.loopStarted = true;
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.gameLoop(t));
  }

  startNewGame() {
    SaveData.clear();
    this.bossDefeated = false;

    this.player = new Player(200, 600);
    this.state = 'PLAYING';
    this.ui.showScreen('playing');
    this.loadRoom(0, 200, 600);
    this.save();
  }

  continueGame() {
    const save = SaveData.load();
    if (!save) {
      this.startNewGame();
      return;
    }

    this.bossDefeated = !!save.bossDefeated;
    this.player = new Player(save.respawnX, save.respawnY);
    this.player.respawnRoom = save.respawnRoom;
    this.player.respawnX = save.respawnX;
    this.player.respawnY = save.respawnY;
    this.player.doubleJumpUnlocked = !!save.doubleJumpUnlocked;
    this.player.geo = save.geo || 0;
    this.player.isSitting = true;

    this.state = 'PLAYING';
    this.ui.showScreen('playing');
    this.loadRoom(save.respawnRoom, save.respawnX, save.respawnY);
    this.player.isSitting = true;
  }

  save() {
    if (!this.player) return;
    SaveData.store({
      respawnRoom: this.player.respawnRoom,
      respawnX: this.player.respawnX,
      respawnY: this.player.respawnY,
      geo: this.player.geo,
      doubleJumpUnlocked: this.player.doubleJumpUnlocked,
      bossDefeated: this.bossDefeated
    });
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.ui.showScreen('playing');
  }

  pauseGame() {
    if (this.state !== 'PLAYING' && this.state !== 'DIALOGUE') return;
    this.state = 'PAUSED';
    this.ui.showScreen('pauseMenu');
  }

  quitToMenu() {
    this.state = 'MENU';
    this.transition = null;
    this.areaTitle = null;
    this.prompt = null;
    this.enemies = [];
    this.shockwaves = [];
    this.spells = [];
    this.activeBoss = null;
    this.monarchWingsPickup = null;
    this.particles.clear();
    this.ui.hideDialogue();
    this.ui.refreshMenu();
    this.ui.showScreen('mainMenu');

    const bench = this.level.rooms[0].benches[0];
    this.level.loadRoom(0);
    this.updateCameraBounds();
    this.player = new Player(bench.x + bench.width / 2 - 12, bench.y + 12 - 42);
    this.player.isSitting = true;
    this.camera.follow(this.player.x + this.player.width / 2, this.player.y + this.player.height / 2, true);
  }

  respawnPlayer() {
    this.player.respawnFull();
    this.loadRoom(this.player.respawnRoom, this.player.respawnX, this.player.respawnY);
    this.state = 'PLAYING';
    this.ui.showScreen('playing');
  }

  /* --- Room handling --- */

  loadRoom(roomIndex, playerSpawnX, playerSpawnY) {
    this.level.loadRoom(roomIndex);
    this.updateCameraBounds();

    this.player.x = playerSpawnX;
    this.player.y = playerSpawnY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.lastSafeX = playerSpawnX;
    this.player.lastSafeY = playerSpawnY;
    this.player.onRest = () => this.save();
    this.camera.follow(this.player.x + this.player.width / 2, this.player.y + this.player.height / 2, true);

    // Reset entities
    this.enemies = [];
    this.shockwaves = [];
    this.spells = [];
    this.activeBoss = null;
    this.prompt = null;

    const room = this.level.currentRoom;
    room.enemies.forEach(eConfig => {
      let e = null;
      if (eConfig.type === 'crawlid') {
        e = new Crawlid(eConfig.x, eConfig.y);
      } else if (eConfig.type === 'vengefly') {
        e = new Vengefly(eConfig.x, eConfig.y);
      } else if (eConfig.type === 'boss' && !this.bossDefeated) {
        e = new FalseKnight(eConfig.x, eConfig.y);
        e.beginIntro();
        this.activeBoss = e;
      }
      if (e) this.enemies.push(e);
    });

    // The wings stay in the arena until they are claimed
    this.monarchWingsPickup = roomIndex === 2 && this.bossDefeated && !this.player.doubleJumpUnlocked
      ? this.createWingsPickup()
      : null;

    this.particles.clearTransient();
    this.showAreaTitle(room.name, room.subtitle);
  }

  createWingsPickup() {
    // Rests above the arena's central platform, so the climb is part of the reward
    return { x: 584, y: 330, width: 32, height: 32 };
  }

  showAreaTitle(title, subtitle) {
    this.areaTitle = { title, subtitle, t: 0, duration: 3.4 };
  }

  requestRoomChange(gate) {
    if (this.transition) return;
    this.transition = {
      t: 0,
      swapped: false,
      action: () => this.loadRoom(gate.targetRoom, gate.spawnX, gate.spawnY)
    };
    this.state = 'TRANSITION';
    this.sound.playDoor();
  }

  /* --- Main loop --- */

  gameLoop(time) {
    let deltaTime = (time - this.lastTime) / 1000;
    this.lastTime = time;
    if (!(deltaTime > 0)) deltaTime = 0;
    if (deltaTime > MAX_FRAME_TIME) deltaTime = MAX_FRAME_TIME;

    this.update(deltaTime);
    this.draw();

    requestAnimationFrame((t) => this.gameLoop(t));
  }

  update(deltaTime) {
    if (this.input.wasPressed('pause')) {
      if (this.state === 'PLAYING' || this.state === 'DIALOGUE') {
        this.pauseGame();
      } else if (this.state === 'PAUSED') {
        this.resumeGame();
      }
    }

    if (this.areaTitle) {
      this.areaTitle.t += deltaTime;
      if (this.areaTitle.t >= this.areaTitle.duration) this.areaTitle = null;
    }

    if (this.state === 'MENU') {
      this.player.animTime += deltaTime;
      this.level.update(deltaTime);
      this.camera.update(deltaTime);
      this.particles.updateAmbientSpores(deltaTime, this.camera, this.level.currentRoomIndex);
      this.particles.update(deltaTime, this.player, this.level);
      this.input.update();
      return;
    }

    if (this.state === 'TRANSITION') {
      const tr = this.transition;
      tr.t += deltaTime;
      if (!tr.swapped && tr.t >= TRANSITION_TIME) {
        tr.swapped = true;
        tr.action();
      }
      if (tr.t >= TRANSITION_TIME * 2) {
        this.transition = null;
        this.state = 'PLAYING';
      }
      this.input.update();
      return;
    }

    // Hit freeze: a few frames of impact pause
    if (this.hitFreezeTimer > 0) {
      this.hitFreezeTimer -= deltaTime;
      this.input.update();
      return;
    }

    if (this.player && this.player.wantsHitFreeze) {
      this.hitFreezeTimer = this.player.wantsHitFreeze;
      this.player.wantsHitFreeze = 0;
      this.input.update();
      return;
    }

    if (this.state === 'PLAYING') {
      this.updatePlaying(deltaTime);
    } else if (this.state === 'DIALOGUE') {
      this.updateDialogue(deltaTime);
    } else if (this.state === 'GAMEOVER') {
      this.gameOverDelay += deltaTime;
    }

    this.input.update();
  }

  updatePlaying(deltaTime) {
    const player = this.player;

    // 1. Player
    player.update(deltaTime, this.input, this.level, this.particles, this.sound, this.camera);

    // 2. Camera
    this.camera.follow(player.x + player.width / 2, player.y + player.height / 2, false, player.facing);
    this.camera.update(deltaTime);

    this.level.update(deltaTime);

    // 3. Particles
    this.particles.update(deltaTime, player, this.level, this.sound);
    this.particles.updateAmbientSpores(deltaTime, this.camera, this.level.currentRoomIndex);

    // 4. Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      enemy.update(deltaTime, player, this.level, this.particles, this.sound, this.camera);

      if (enemy.spawnShockwave) {
        const waves = Array.isArray(enemy.spawnShockwave) ? enemy.spawnShockwave : [enemy.spawnShockwave];
        waves.forEach(w => this.shockwaves.push(w));
        enemy.spawnShockwave = null;
      }

      if (enemy.isDead && enemy.hp <= 0 && !enemy.deathHandled) {
        enemy.deathHandled = true;
        if (enemy.type === 'boss') this.handleBossDefeat(enemy);
      }

      if (enemy.isDead && enemy.deathTimer <= 0) {
        this.enemies.splice(i, 1);
      }
    }

    // 5. Player spell projectiles
    if (player.wantsCastSpell) {
      this.spells.push(this.createSpell(player.wantsCastSpell));
      player.wantsCastSpell = null;
    }

    for (let i = this.spells.length - 1; i >= 0; i--) {
      const sp = this.spells[i];
      sp.life -= deltaTime;
      sp.x += sp.vx * deltaTime;
      sp.y += sp.vy * deltaTime;

      if (this.level.isPositionSolid(sp.x + sp.width / 2, sp.y + sp.height / 2)) {
        this.particles.spawnHitSparks(sp.x + sp.width / 2, sp.y + sp.height / 2, 0, 8);
        this.spells.splice(i, 1);
        continue;
      }

      let hitEnemy = false;
      for (const enemy of this.enemies) {
        if (enemy.isDead || !this.isRectOverlapping(sp, enemy)) continue;
        enemy.takeDamage(sp.damage, sp.vx > 0 ? 0 : Math.PI, this.particles, this.sound, this.camera);
        this.hitFreezeTimer = 0.06;
        hitEnemy = true;
        break;
      }

      if (hitEnemy || sp.life <= 0) {
        this.spells.splice(i, 1);
      }
    }

    // 6. Boss shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= deltaTime;

      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }

      sw.x += sw.vx * deltaTime;

      if (Math.random() < 0.25) {
        this.particles.spawnDust(sw.x + sw.width / 2, sw.y + sw.height, 5, 10, 1);
      }

      if (player.invincibilityTimer <= 0 && this.isRectOverlapping(player, sw)) {
        player.takeDamage(1, this.sound, this.particles, this.camera, sw.x + sw.width / 2);
      }
    }

    // 7. Nail hits
    if (player.wantsAttackCollide) {
      const attack = player.wantsAttackCollide;
      let hitRegistered = false;

      for (const enemy of this.enemies) {
        if (enemy.isDead || !this.isRectOverlapping(attack.area, enemy)) continue;

        let angle = player.facing === 'left' ? Math.PI : 0;
        if (attack.dir === 'up') angle = -Math.PI / 2;
        else if (attack.dir === 'down') angle = Math.PI / 2;

        enemy.takeDamage(attack.damage, angle, this.particles, this.sound, this.camera);
        hitRegistered = true;

        this.hitFreezeTimer = enemy.type === 'boss' ? 0.08 : 0.06;
        player.addSoul(11);
        this.particles.spawnSoulAbsorb(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, player);
      }

      if (hitRegistered) {
        if (attack.dir === 'down') {
          // Pogo: bounce, and refund air mobility
          player.vy = player.recoilSpeedY;
          player.canDoubleJump = true;
          player.hasDash = true;
          player.recoilTimer = 0;
        } else {
          player.recoilTimer = player.recoilTime;
        }
      }
      player.wantsAttackCollide = null;
    }

    // 8. Contact damage
    if (player.invincibilityTimer <= 0 && !player.isDead) {
      for (const enemy of this.enemies) {
        if (enemy.isDead || enemy.isHarmless()) continue;
        if (this.isRectOverlapping(player, enemy)) {
          player.takeDamage(enemy.damage, this.sound, this.particles, this.camera, enemy.x + enemy.width / 2);
          break;
        }
      }
    }

    // 9. Gates
    const room = this.level.currentRoom;
    const arenaLocked = !!this.activeBoss && !this.activeBoss.isDead;

    for (const gate of room.gates) {
      if (gate.lockable && arenaLocked) continue;
      if (this.isRectOverlapping(player, gate)) {
        this.requestRoomChange(gate);
        return;
      }
    }

    // 10. Lore tablets
    this.prompt = null;
    if (this.dialogueOpenCooldown > 0) this.dialogueOpenCooldown -= deltaTime;

    for (const tab of room.tablets) {
      if (!this.isRectOverlapping(player, { x: tab.x, y: tab.y, width: 30, height: 45 })) continue;
      this.prompt = { text: 'E  READ', x: tab.x + 15, y: tab.y - 16 };
      if (this.input.wasPressed('interact') && this.dialogueOpenCooldown <= 0) {
        this.triggerDialogue(tab.text);
        return;
      }
    }

    if (!this.prompt && player.onGround && Math.abs(player.vx) < 10) {
      for (const bench of room.benches) {
        if (!this.isRectOverlapping(player, { x: bench.x - 10, y: bench.y - 20, width: bench.width + 20, height: 50 })) continue;
        this.prompt = { text: 'S  REST', x: bench.x + bench.width / 2, y: bench.y - 26 };
      }
    }

    // 11. Monarch Wings pickup
    if (this.monarchWingsPickup && this.isRectOverlapping(player, this.monarchWingsPickup)) {
      player.doubleJumpUnlocked = true;
      this.monarchWingsPickup = null;
      this.sound.playHeal();
      this.save();
      this.triggerDialogue('MONARCH WINGS CLAIMED. Press JUMP in mid-air to double jump.');
      return;
    }

    // 12. Death
    if (player.isDead) {
      this.gameOverDelay += deltaTime;
      if (this.gameOverDelay >= 1.5) {
        this.gameOverDelay = 0;
        this.state = 'GAMEOVER';
        this.ui.showScreen('gameOverScreen');
      }
    }
  }

  createSpell(cast) {
    if (cast.type === 'desolateDive') {
      return {
        type: 'desolateDive',
        x: cast.x - 60, y: cast.y - 10, width: 120, height: 30,
        vx: 0, vy: 320,
        life: 0.7, damage: cast.damage
      };
    }
    if (cast.type === 'howlingWraiths') {
      return {
        type: 'howlingWraiths',
        x: cast.x - 40, y: cast.y - 80, width: 80, height: 80,
        vx: 0, vy: -200,
        life: 0.6, damage: cast.damage
      };
    }
    const speed = 550;
    return {
      type: 'vengefulSpirit',
      x: cast.x - 10, y: cast.y - 10, width: 20, height: 20,
      vx: cast.facing === 'right' ? speed : -speed, vy: 0,
      life: 2.2, damage: cast.damage
    };
  }

  updateDialogue(deltaTime) {
    if (this.closeDialogueCooldown > 0) {
      this.closeDialogueCooldown -= deltaTime;
      return;
    }
    if (this.input.wasPressed('interact') || this.input.wasPressed('jump')) {
      this.state = 'PLAYING';
      this.dialogueOpenCooldown = 0.25;
      this.ui.hideDialogue();
    }
  }

  triggerDialogue(text) {
    this.state = 'DIALOGUE';
    this.closeDialogueCooldown = 0.35;
    this.ui.showDialogue(text);
  }

  handleBossDefeat(boss) {
    this.activeBoss = null;
    this.bossDefeated = true;
    this.sound.playHeal();

    if (!this.player.doubleJumpUnlocked) {
      this.monarchWingsPickup = this.createWingsPickup();
    }

    this.camera.shake(20, 800);
    this.showAreaTitle('FALSE KNIGHT VANQUISHED', 'The way back is open');
    this.save();
  }

  isRectOverlapping(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width &&
           rect1.x + rect1.width > rect2.x &&
           rect1.y < rect2.y + rect2.height &&
           rect1.y + rect1.height > rect2.y;
  }

  /* --- Rendering --- */

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const scale = this.canvas.width / VIEW_W;
    ctx.save();
    ctx.scale(scale, scale);

    const cam = this.camera.getPos();

    // 1. Level
    this.level.draw(ctx, this.camera, this);
    this.drawGateBarriers(ctx, cam);

    // 2. Monarch Wings pickup
    if (this.monarchWingsPickup) {
      this.drawMonarchWingsItem(ctx, cam);
    }

    // 3. Shockwaves
    ctx.save();
    this.shockwaves.forEach(sw => {
      const sx = sw.x - cam.x;
      const sy = sw.y - cam.y;

      ctx.fillStyle = 'rgba(243, 156, 18, 0.6)';
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#e67e22';

      ctx.beginPath();
      ctx.ellipse(sx + sw.width / 2, sy + sw.height / 2, sw.width / 2, sw.height / 2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(sx + sw.width / 2, sy + sw.height / 2 + 2, sw.width / 3, sw.height / 4, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // 4. Enemies
    this.enemies.forEach(e => e.draw(ctx, this.camera, this));

    // 5. Spells
    this.drawSpells(ctx, cam);

    // 6. Player
    if (this.player) {
      this.player.draw(ctx, this.camera, this);
    }

    // 7. Particles
    this.particles.draw(ctx, this.camera);

    // 8. Lighting
    this.drawLightingMask(ctx, cam);

    // 9. HUD
    if (this.state !== 'MENU') {
      this.ui.drawHUD(ctx, this);
    }

    // 10. Room transition fade
    if (this.transition) {
      const t = this.transition.t;
      const alpha = t < TRANSITION_TIME ? t / TRANSITION_TIME : 1 - (t - TRANSITION_TIME) / TRANSITION_TIME;
      ctx.fillStyle = 'rgba(0, 0, 0, ' + Math.max(0, Math.min(1, alpha)) + ')';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    ctx.restore();
  }

  drawSpells(ctx, cam) {
    ctx.save();
    this.spells.forEach(sp => {
      const sx = sp.x - cam.x;
      const sy = sp.y - cam.y;
      const lifeRatio = Math.min(1, sp.life / 0.5);

      if (sp.type === 'vengefulSpirit') {
        ctx.shadowBlur = 24;
        ctx.shadowColor = '#5dade2';
        const grad = ctx.createRadialGradient(sx + 10, sy + 10, 2, sx + 10, sy + 10, 14);
        grad.addColorStop(0, 'rgba(255, 255, 255, ' + lifeRatio + ')');
        grad.addColorStop(0.5, 'rgba(93, 173, 226, ' + (lifeRatio * 0.9) + ')');
        grad.addColorStop(1, 'rgba(52, 152, 219, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx + 10, sy + 10, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255,255,255,' + lifeRatio + ')';
        ctx.beginPath();
        ctx.arc(sx + 10, sy + 10, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (sp.type === 'desolateDive') {
        const alpha = Math.min(1, sp.life * 2.5);
        ctx.shadowBlur = 30;
        ctx.shadowColor = '#1abc9c';
        ctx.strokeStyle = 'rgba(26, 188, 156, ' + alpha + ')';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(sx + sp.width / 2, sy + sp.height / 2, sp.width / 2, sp.height / 3, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (alpha * 0.3) + ')';
        ctx.fill();
      } else if (sp.type === 'howlingWraiths') {
        const alpha = Math.min(1, sp.life * 3.0);
        ctx.shadowBlur = 40;
        ctx.shadowColor = '#9b59b6';
        const grad = ctx.createRadialGradient(sx + sp.width / 2, sy + sp.height, 5, sx + sp.width / 2, sy, sp.height);
        grad.addColorStop(0, 'rgba(255, 255, 255, ' + alpha + ')');
        grad.addColorStop(0.4, 'rgba(155, 89, 182, ' + (alpha * 0.7) + ')');
        grad.addColorStop(1, 'rgba(155, 89, 182, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(sx + sp.width / 2, sy + sp.height / 2, sp.width / 2, sp.height / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
  }

  // Sealed arena doors get a visible ward so the lock does not feel like a bug
  drawGateBarriers(ctx, cam) {
    if (!this.activeBoss || this.activeBoss.isDead) return;

    this.level.currentRoom.gates.forEach(gate => {
      if (!gate.lockable) return;
      const gx = gate.x - cam.x;
      const gy = gate.y - cam.y;
      const pulse = 0.55 + Math.sin(this.level.pulseTime * 5) * 0.2;

      ctx.save();
      const grad = ctx.createLinearGradient(gx, 0, gx + gate.width, 0);
      grad.addColorStop(0, 'rgba(231, 76, 60, ' + (0.55 * pulse) + ')');
      grad.addColorStop(0.5, 'rgba(255, 220, 180, ' + (0.35 * pulse) + ')');
      grad.addColorStop(1, 'rgba(231, 76, 60, ' + (0.55 * pulse) + ')');
      ctx.fillStyle = grad;
      ctx.shadowBlur = 18;
      ctx.shadowColor = '#e74c3c';
      ctx.fillRect(gx, gy, gate.width, gate.height);
      ctx.restore();
    });
  }

  drawLightingMask(ctx, cam) {
    const lCtx = this.lightCtx;
    const room = this.level.currentRoom;

    lCtx.clearRect(0, 0, VIEW_W, VIEW_H);

    lCtx.fillStyle = room.ambient || 'rgba(6, 8, 18, 0.55)';
    lCtx.fillRect(0, 0, VIEW_W, VIEW_H);

    lCtx.globalCompositeOperation = 'destination-out';

    const carve = (x, y, radius, inner = 0.1) => {
      const grad = lCtx.createRadialGradient(x, y, radius * inner, x, y, radius);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.8)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lCtx.fillStyle = grad;
      lCtx.beginPath();
      lCtx.arc(x, y, radius, 0, Math.PI * 2);
      lCtx.fill();
    };

    if (this.player) {
      const px = this.player.x + this.player.width / 2 - cam.x;
      const py = this.player.y + this.player.height / 2 - cam.y;
      let radius = 190;
      if (this.player.isFocusing) radius = 270 + Math.random() * 15;
      else if (this.player.isDashing) radius = 230;
      carve(px, py, radius, 0.08);
    }

    room.benches.forEach(bench => carve(bench.x + bench.width / 2 - cam.x, bench.y + 10 - cam.y, 160));
    room.tablets.forEach(tab => carve(tab.x + 15 - cam.x, tab.y + 22 - cam.y, 80, 0.06));
    room.geoRocks.forEach(rock => {
      if (!rock.isBroken) carve(rock.x + 20 - cam.x, rock.y + 20 - cam.y, 60, 0.08);
    });

    if (room.plants) {
      const pulse = 0.85 + Math.sin(this.level.pulseTime * 2) * 0.15;
      room.plants.forEach(p => carve(p.x - cam.x, p.y - 10 - cam.y, 75 * pulse, 0.07));
    }

    if (room.well) {
      carve(room.well.x + room.well.width / 2 - cam.x, room.well.y - cam.y, 110, 0.08);
    }

    if (this.monarchWingsPickup) {
      carve(this.monarchWingsPickup.x + 16 - cam.x, this.monarchWingsPickup.y + 16 - cam.y, 90, 0.06);
    }

    this.spells.forEach(sp => {
      carve(sp.x + sp.width / 2 - cam.x, sp.y + sp.height / 2 - cam.y, 110, 0.05);
    });

    this.shockwaves.forEach(sw => {
      carve(sw.x + sw.width / 2 - cam.x, sw.y + sw.height / 2 - cam.y, 70, 0.05);
    });

    lCtx.globalCompositeOperation = 'source-over';

    // Soft vignette
    const vigGrad = lCtx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 320, VIEW_W / 2, VIEW_H / 2, 580);
    vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vigGrad.addColorStop(1, 'rgba(3, 5, 10, 0.35)');
    lCtx.fillStyle = vigGrad;
    lCtx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.drawImage(this.lightCanvas, 0, 0);
  }

  drawMonarchWingsItem(ctx, cam) {
    const mx = this.monarchWingsPickup.x - cam.x;
    const my = this.monarchWingsPickup.y - cam.y;
    const t = Date.now() * 0.003;

    ctx.save();
    ctx.translate(mx + 16, my + 16 + Math.sin(t * 2) * 5);

    ctx.strokeStyle = '#5dedf8';
    ctx.fillStyle = 'rgba(93, 237, 248, 0.3)';
    ctx.lineWidth = 2;
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#5dedf8';

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-15, -15, -18, -4);
    ctx.quadraticCurveTo(-10, 5, 0, 0);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(15, -15, 18, -4);
    ctx.quadraticCurveTo(10, 5, 0, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -2, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
export default Game;
