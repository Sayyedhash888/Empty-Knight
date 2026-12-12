const TS = 40;

function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGrid(rows, cols) {
  const grid = [];
  for (let r = 0; r < rows; r++) grid.push(new Array(cols).fill(0));
  for (let c = 0; c < cols; c++) {
    grid[0][c] = 1;
    grid[rows - 1][c] = 1;
  }
  for (let r = 0; r < rows; r++) {
    grid[r][0] = 1;
    grid[r][cols - 1] = 1;
  }
  return grid;
}

function fill(grid, r0, c0, r1, c1, value = 1) {
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) grid[r][c] = value;
  }
}

export class Level {
  constructor() {
    this.tileSize = TS;
    this.currentRoomIndex = 0;

    this.rooms = [
      this.createDirtmouthRoom(),
      this.createCrossroadsRoom(),
      this.createBossArenaRoom()
    ];

    // Pulsing timer for bioluminescent elements
    this.pulseTime = 0;

    // Static tile layers, painted once per room
    this.layers = [];
  }

  get currentRoom() {
    return this.rooms[this.currentRoomIndex];
  }

  get cols() {
    return this.currentRoom.grid[0].length;
  }

  get rows() {
    return this.currentRoom.grid.length;
  }

  getTile(row, col) {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return 1; // Out of bounds is solid
    }
    return this.currentRoom.grid[row][col];
  }

  isSolid(row, col) {
    return this.getTile(row, col) === 1;
  }

  isPositionSolid(x, y) {
    const col = Math.floor(x / this.tileSize);
    const row = Math.floor(y / this.tileSize);
    return this.isSolid(row, col);
  }

  loadRoom(index) {
    if (index < 0 || index >= this.rooms.length) return null;

    this.currentRoomIndex = index;

    // Reset destructible rock healths
    this.rooms[index].geoRocks.forEach(rock => {
      rock.hp = rock.maxHp;
      rock.isBroken = false;
    });

    return this.currentRoom;
  }

  update(deltaTime) {
    this.pulseTime += deltaTime;
  }

  /* --- Static layer painting --- */

  getRoomLayer(index) {
    if (this.layers[index]) return this.layers[index];

    const room = this.rooms[index];
    const canvas = document.createElement('canvas');
    canvas.width = room.grid[0].length * TS;
    canvas.height = room.grid.length * TS;
    const ctx = canvas.getContext('2d');

    const solid = (r, c) => {
      if (r < 0 || r >= room.grid.length || c < 0 || c >= room.grid[0].length) return true;
      return room.grid[r][c] === 1;
    };

    for (let r = 0; r < room.grid.length; r++) {
      for (let c = 0; c < room.grid[0].length; c++) {
        const tile = room.grid[r][c];
        if (tile === 1) this.paintRock(ctx, room, r, c, solid);
        else if (tile === 2) this.paintSpikes(ctx, r, c);
      }
    }

    this.layers[index] = canvas;
    return canvas;
  }

  paintRock(ctx, room, r, c, solid) {
    const x = c * TS;
    const y = r * TS;
    const up = solid(r - 1, c);
    const down = solid(r + 1, c);
    const left = solid(r, c - 1);
    const right = solid(r, c + 1);
    const enclosed = up && down && left && right;
    const rnd = mulberry32(r * 7919 + c * 104729 + room.seed);

    // Base mass
    const base = ctx.createLinearGradient(0, y, 0, y + TS);
    base.addColorStop(0, enclosed ? '#10161f' : '#182130');
    base.addColorStop(1, enclosed ? '#0a0e15' : '#0c1119');
    ctx.fillStyle = base;
    ctx.fillRect(x, y, TS, TS);

    // Mineral speckle
    for (let i = 0; i < 7; i++) {
      const light = rnd() > 0.5;
      ctx.fillStyle = light ? 'rgba(120, 150, 190, 0.05)' : 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(x + rnd() * TS, y + rnd() * TS, 2 + rnd() * 6, 1 + rnd() * 3);
    }

    if (enclosed) return;

    // Soft inner shadow so exposed faces read as raised
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    if (up) ctx.fillRect(x, y, TS, 6);
    if (left) ctx.fillRect(x, y, 5, TS);
    if (right) ctx.fillRect(x + TS - 5, y, 5, TS);

    // Top face: wavy cap, rim light and moss
    if (!up) {
      ctx.beginPath();
      ctx.moveTo(x, y + 3);
      ctx.bezierCurveTo(x + TS * 0.25, y - 2, x + TS * 0.5, y + 5, x + TS * 0.75, y + 1);
      ctx.lineTo(x + TS, y + 3);
      ctx.lineTo(x + TS, y + 10);
      ctx.lineTo(x, y + 10);
      ctx.closePath();
      ctx.fillStyle = '#253247';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x, y + 3);
      ctx.bezierCurveTo(x + TS * 0.25, y - 2, x + TS * 0.5, y + 5, x + TS * 0.75, y + 1);
      ctx.lineTo(x + TS, y + 3);
      ctx.strokeStyle = room.accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Moss tufts
      ctx.strokeStyle = room.accent;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      const tufts = 2 + Math.floor(rnd() * 2);
      for (let i = 0; i < tufts; i++) {
        const tx = x + 5 + rnd() * (TS - 10);
        const lean = rnd() * 5 - 2.5;
        const h = 3 + rnd() * 5;
        ctx.moveTo(tx, y + 2);
        ctx.lineTo(tx + lean, y - h);
        ctx.moveTo(tx + 2, y + 2);
        ctx.lineTo(tx + 2 + lean * 0.6, y - h * 0.7);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Bottom face: jagged overhang
    if (!down) {
      ctx.beginPath();
      ctx.moveTo(x, y + TS - 1);
      ctx.lineTo(x + TS * 0.2, y + TS + 3);
      ctx.lineTo(x + TS * 0.45, y + TS - 2);
      ctx.lineTo(x + TS * 0.7, y + TS + 4);
      ctx.lineTo(x + TS, y + TS - 1);
      ctx.lineTo(x + TS, y + TS - 7);
      ctx.lineTo(x, y + TS - 7);
      ctx.closePath();
      ctx.fillStyle = '#080b11';
      ctx.fill();

      ctx.strokeStyle = 'rgba(110, 140, 180, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y + TS - 1);
      ctx.lineTo(x + TS * 0.2, y + TS + 3);
      ctx.lineTo(x + TS * 0.45, y + TS - 2);
      ctx.lineTo(x + TS * 0.7, y + TS + 4);
      ctx.lineTo(x + TS, y + TS - 1);
      ctx.stroke();

      // Hanging root
      if ((r + c) % 3 === 0) {
        ctx.strokeStyle = '#1b2631';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + TS * 0.4, y + TS);
        ctx.bezierCurveTo(x + TS * 0.3, y + TS + 14, x + TS * 0.6, y + TS + 18, x + TS * 0.45, y + TS + 30);
        ctx.stroke();

        ctx.fillStyle = room.accent;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(x + TS * 0.45, y + TS + 30, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Side faces
    if (!left) {
      ctx.strokeStyle = 'rgba(120, 155, 200, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 1.5, y + (up ? 0 : 4));
      ctx.lineTo(x + 1.5, y + TS - (down ? 0 : 4));
      ctx.stroke();
    }
    if (!right) {
      ctx.strokeStyle = 'rgba(120, 155, 200, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + TS - 1.5, y + (up ? 0 : 4));
      ctx.lineTo(x + TS - 1.5, y + TS - (down ? 0 : 4));
      ctx.stroke();
    }

    // Round off convex corners so the silhouette is not a perfect grid
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    const radius = 7;
    if (!up && !left) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, radius, 0, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    }
    if (!up && !right) {
      ctx.beginPath();
      ctx.moveTo(x + TS, y);
      ctx.arc(x + TS, y, radius, Math.PI / 2, Math.PI);
      ctx.closePath();
      ctx.fill();
    }
    if (!down && !left) {
      ctx.beginPath();
      ctx.moveTo(x, y + TS);
      ctx.arc(x, y + TS, radius, -Math.PI / 2, 0);
      ctx.closePath();
      ctx.fill();
    }
    if (!down && !right) {
      ctx.beginPath();
      ctx.moveTo(x + TS, y + TS);
      ctx.arc(x + TS, y + TS, radius, Math.PI, Math.PI * 1.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Hairline cracks
    if (rnd() > 0.72) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const sx = x + 8 + rnd() * (TS - 16);
      const sy = y + 8 + rnd() * (TS - 16);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 8, sy + 10);
      ctx.lineTo(sx + 4, sy + 16);
      ctx.stroke();
    }
  }

  paintSpikes(ctx, r, c) {
    const x = c * TS;
    const y = r * TS;
    const spikeCount = 3;
    const w = TS / spikeCount;

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < spikeCount; i++) {
      const sx = x + i * w;
      ctx.moveTo(sx, y + TS);
      ctx.quadraticCurveTo(sx + w * 0.2, y + TS * 0.4, sx + w * 0.5, y + 3);
      ctx.quadraticCurveTo(sx + w * 0.8, y + TS * 0.4, sx + w, y + TS);
    }
    ctx.closePath();

    const grad = ctx.createLinearGradient(x, y, x, y + TS);
    grad.addColorStop(0, '#7f8fa0');
    grad.addColorStop(0.45, '#3a4c60');
    grad.addColorStop(1, '#141c26');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#b9c6d4';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Edge glints
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let i = 0; i < spikeCount; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * w + w * 0.5, y + 4);
      ctx.lineTo(x + i * w + w * 0.62, y + TS * 0.55);
      ctx.lineTo(x + i * w + w * 0.5, y + TS * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /* --- Rendering --- */

  draw(ctx, camera, game) {
    const cam = camera.getPos();

    this.drawParallaxBackground(ctx, camera, game);
    this.drawInteractables(ctx, cam);
    ctx.drawImage(this.getRoomLayer(this.currentRoomIndex), -cam.x, -cam.y);
    this.drawForegroundOverlay(ctx, camera);
  }

  drawParallaxBackground(ctx, camera, game) {
    const cam = camera.getPos();
    const w = camera.viewportWidth;
    const h = camera.viewportHeight;

    ctx.fillStyle = this.currentRoom.bgGradient;
    ctx.fillRect(0, 0, w, h);

    const bg = game && game.backgrounds ? game.backgrounds[this.currentRoom.bgKey] : null;
    if (bg) {
      const dh = h * 1.12;
      const dw = (bg.width / bg.height) * dh;
      const parallax = cam.x * 0.16;
      const vertical = Math.max(-(dh - h), Math.min(0, -(cam.y - camera.minY) * 0.1));
      const first = Math.floor(parallax / dw) - 1;
      const last = first + Math.ceil(w / dw) + 2;

      ctx.save();
      ctx.globalAlpha = 0.92;
      for (let i = first; i <= last; i++) {
        const sx = i * dw - parallax;
        if (sx > w || sx + dw < 0) continue;
        if ((i & 1) !== 0) {
          ctx.save();
          ctx.translate(sx + dw, vertical);
          ctx.scale(-1, 1);
          ctx.drawImage(bg, 0, 0, dw, dh);
          ctx.restore();
        } else {
          ctx.drawImage(bg, sx, vertical, dw, dh);
        }
      }
      ctx.restore();
    }

    // Depth haze: pushes the painting back behind the playable tiles
    const haze = ctx.createLinearGradient(0, 0, 0, h);
    haze.addColorStop(0, 'rgba(3, 5, 10, 0.62)');
    haze.addColorStop(0.55, 'rgba(3, 5, 10, 0.28)');
    haze.addColorStop(1, 'rgba(3, 5, 10, 0.72)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, h);
  }

  drawForegroundOverlay(ctx, camera) {
    const cam = camera.getPos();
    const w = camera.viewportWidth;
    const h = camera.viewportHeight;

    // Thin out-of-focus vines at the screen edge; kept sparse so they never hide the action
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#04060a';
    const fgX = -(cam.x * 1.25) % 1400;

    for (let x = fgX - 1400; x < w + 1400; x += 1400) {
      ctx.beginPath();
      ctx.moveTo(x + 350, -10);
      ctx.bezierCurveTo(x + 340, 60, x + 372, 100, x + 358, 170);
      ctx.lineTo(x + 374, 170);
      ctx.bezierCurveTo(x + 386, 100, x + 356, 60, x + 366, -10);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x + 366, 170, 9, 0, Math.PI * 2);
      ctx.arc(x + 372, 130, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawInteractables(ctx, cam) {
    const room = this.currentRoom;

    // 1. Bench
    room.benches.forEach(bench => {
      const bx = bench.x - cam.x;
      const by = bench.y - cam.y;

      ctx.save();
      ctx.fillStyle = '#222f3e';
      ctx.strokeStyle = '#cfd8dc';
      ctx.lineWidth = 2;
      ctx.shadowBlur = 10;
      ctx.shadowColor = '#000';

      ctx.fillRect(bx, by + 12, bench.width, 10);
      ctx.strokeRect(bx, by + 12, bench.width, 10);

      ctx.fillRect(bx + 10, by + 22, 6, 8);
      ctx.fillRect(bx + bench.width - 16, by + 22, 6, 8);

      ctx.beginPath();
      ctx.arc(bx + 20, by + 12, 10, Math.PI, 0);
      ctx.arc(bx + bench.width - 20, by + 12, 10, Math.PI, 0);
      ctx.fillStyle = '#10171e';
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    });

    // 2. Lore Tablets
    room.tablets.forEach(tab => {
      const tx = tab.x - cam.x;
      const ty = tab.y - cam.y;

      ctx.save();
      ctx.fillStyle = '#1c2833';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.shadowBlur = 12;
      ctx.shadowColor = 'rgba(255, 255, 255, 0.2)';

      ctx.beginPath();
      ctx.roundRect(tx, ty, 30, 45, 4);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#90a4ae';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx + 8, ty + 12);
      ctx.lineTo(tx + 22, ty + 12);
      ctx.moveTo(tx + 6, ty + 20);
      ctx.lineTo(tx + 24, ty + 20);
      ctx.moveTo(tx + 10, ty + 28);
      ctx.lineTo(tx + 20, ty + 28);
      ctx.stroke();

      ctx.restore();
    });

    // 3. Geo Rocks
    room.geoRocks.forEach(rock => {
      if (rock.isBroken) return;
      const rx = rock.x - cam.x;
      const ry = rock.y - cam.y;

      ctx.save();
      ctx.fillStyle = '#22313f';
      ctx.strokeStyle = '#0d131a';
      ctx.lineWidth = 2.5;

      ctx.beginPath();
      ctx.moveTo(rx + 15, ry);
      ctx.lineTo(rx + 35, ry + 8);
      ctx.lineTo(rx + 40, ry + 32);
      ctx.lineTo(rx + 25, ry + 40);
      ctx.lineTo(rx, ry + 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const crystalPulse = 8 + Math.sin(this.pulseTime * 4) * 4;
      ctx.fillStyle = '#f1c40f';
      ctx.shadowBlur = crystalPulse;
      ctx.shadowColor = '#f39c12';

      ctx.beginPath();
      ctx.moveTo(rx + 12, ry + 15);
      ctx.lineTo(rx + 17, ry + 10);
      ctx.lineTo(rx + 22, ry + 17);
      ctx.lineTo(rx + 15, ry + 22);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(rx + 22, ry + 28);
      ctx.lineTo(rx + 28, ry + 22);
      ctx.lineTo(rx + 34, ry + 30);
      ctx.lineTo(rx + 26, ry + 34);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    });

    // 4. The well in Dirtmouth
    if (room.well) {
      const wx = room.well.x - cam.x;
      const wy = room.well.y - cam.y;

      ctx.save();
      const shaft = ctx.createLinearGradient(0, wy, 0, wy + 40);
      shaft.addColorStop(0, 'rgba(2, 4, 8, 0.9)');
      shaft.addColorStop(1, 'rgba(2, 4, 8, 1)');
      ctx.fillStyle = shaft;
      ctx.fillRect(wx, wy, room.well.width, 40);

      const glow = ctx.createLinearGradient(0, wy - 70, 0, wy);
      glow.addColorStop(0, 'rgba(93, 173, 226, 0)');
      glow.addColorStop(1, 'rgba(93, 173, 226, 0.22)');
      ctx.fillStyle = glow;
      ctx.fillRect(wx, wy - 70, room.well.width, 70);
      ctx.restore();
    }

    // 5. Bioluminescent plants
    if (room.plants && room.plants.length) {
      this.drawBioluminescentPlants(ctx, cam, room.plants);
    }
  }

  drawBioluminescentPlants(ctx, cam, plants) {
    const pulse = 0.5 + Math.sin(this.pulseTime * 2) * 0.35;

    plants.forEach(p => {
      const px = p.x - cam.x;
      const py = p.y - cam.y;

      ctx.save();

      ctx.fillStyle = 'rgba(52, 152, 219, ' + (pulse * 0.15) + ')';
      ctx.beginPath();
      ctx.arc(px, py, 35, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3498db';
      ctx.strokeStyle = '#2980b9';
      ctx.lineWidth = 1;
      ctx.shadowBlur = 12 * pulse;
      ctx.shadowColor = '#5dade2';

      ctx.beginPath();
      ctx.moveTo(px, py + 8);
      ctx.bezierCurveTo(px - 15, py - 10, px - 5, py - 25, px, py - 20);
      ctx.bezierCurveTo(px + 5, py - 25, px + 15, py - 10, px, py + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py - 10, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    });
  }

  /* --- Room Creators --- */

  createDirtmouthRoom() {
    const rows = 18;
    const cols = 30;
    const grid = makeGrid(rows, cols);
    const floorTop = (rows - 1) * TS;

    // Parkour platforms
    fill(grid, 13, 6, 13, 9);
    fill(grid, 11, 14, 11, 17);
    fill(grid, 14, 21, 14, 24);

    // Well: opening in the floor framed by two rim stones
    grid[rows - 1][20] = 0;
    grid[rows - 1][21] = 0;
    grid[rows - 2][19] = 1;
    grid[rows - 2][22] = 1;

    return {
      name: 'DIRTMOUTH',
      subtitle: 'The Fading Town',
      seed: 11,
      bgKey: 'dirtmouth',
      bgGradient: '#070a14',
      accent: '#58b4e6',
      ambient: 'rgba(8, 12, 26, 0.40)',
      grid: grid,
      well: { x: 20 * TS, y: floorTop, width: 2 * TS },
      benches: [
        { x: 160, y: floorTop - 30, width: 70, height: 22 }
      ],
      tablets: [
        {
          x: 450,
          y: floorTop - 45,
          text: 'Welcome to Dirtmouth. Hold S on the bench to rest, heal and set your checkpoint. The well ahead leads down into the Forgotten Crossroads. MOVE [A/D], JUMP [Space], ATTACK [Z or Left Click], DASH [Shift or Right Click], SPELL [Q], FOCUS HEAL [hold F].'
        }
      ],
      geoRocks: [
        { x: 980, y: floorTop - 40, hp: 3, maxHp: 3, isBroken: false, value: 6 }
      ],
      gates: [
        { x: 20 * TS, y: floorTop - 20, width: 2 * TS, height: 40, targetRoom: 1, spawnX: 250, spawnY: 60 }
      ],
      enemies: []
    };
  }

  createCrossroadsRoom() {
    const rows = 26;
    const cols = 50;
    const grid = makeGrid(rows, cols);
    const floorTop = (rows - 1) * TS;

    // Left shaft up to Dirtmouth
    fill(grid, 0, 6, 0, 9, 0);
    fill(grid, 1, 5, 4, 5);
    fill(grid, 1, 10, 4, 10);
    fill(grid, 5, 7, 5, 9);
    fill(grid, 8, 6, 8, 8);
    fill(grid, 11, 7, 11, 9);
    fill(grid, 14, 6, 14, 8);

    // Main mid-room platform with a gap
    fill(grid, 18, 0, 18, 21);
    fill(grid, 18, 10, 18, 11, 0);

    // Stepping stones
    fill(grid, 21, 12, 21, 13);
    fill(grid, 19, 16, 19, 18);

    // Spike field along the floor
    fill(grid, rows - 2, 20, rows - 2, 30, 2);

    // Floating platforms over the spikes
    fill(grid, 18, 22, 18, 23);
    fill(grid, 18, 27, 18, 28);

    // Climb to the upper galleries
    fill(grid, 15, 24, 15, 26);
    fill(grid, 12, 28, 12, 30);
    fill(grid, 9, 32, 9, 34);

    // Wall divider with a doorway that reaches the floor
    fill(grid, 10, 36, rows - 1, 36);
    fill(grid, 19, 36, rows - 2, 36, 0);

    // Upper gallery on the far side
    fill(grid, 14, 37, 14, cols - 1);

    // Doorway to the arena, cut through the right wall
    fill(grid, 22, cols - 1, rows - 2, cols - 1, 0);

    return {
      name: 'FORGOTTEN CROSSROADS',
      subtitle: 'Where the old kingdom sleeps',
      seed: 23,
      bgKey: 'cavern',
      bgGradient: '#04070f',
      accent: '#1abc9c',
      ambient: 'rgba(4, 8, 18, 0.60)',
      grid: grid,
      plants: [
        { x: 380, y: 18 * TS - 2 },
        { x: 700, y: floorTop - 2 },
        { x: 1320, y: floorTop - 2 },
        { x: 1720, y: 14 * TS - 2 }
      ],
      benches: [
        { x: 720, y: floorTop - 30, width: 70, height: 22 }
      ],
      tablets: [
        {
          x: 280,
          y: 18 * TS - 45,
          text: 'Mind the spikes below. Slash DOWN in mid-air to pogo off enemies and spikes. VENGEFUL SPIRIT [Q] fires a piercing spirit, HOWLING WRAITHS [Q while holding W] screams upward, and DESOLATE DIVE [Q while holding S in the air] slams down hard.'
        },
        {
          x: 1260,
          y: floorTop - 45,
          text: 'Beyond this door waits the False Knight. The arena seals itself once the fight begins, so rest at the bench before you enter.'
        }
      ],
      geoRocks: [
        { x: 200, y: 18 * TS - 40, hp: 3, maxHp: 3, isBroken: false, value: 8 },
        { x: 620, y: floorTop - 40, hp: 3, maxHp: 3, isBroken: false, value: 12 },
        { x: 1800, y: 14 * TS - 40, hp: 3, maxHp: 3, isBroken: false, value: 15 }
      ],
      gates: [
        { x: 6 * TS, y: -40, width: 4 * TS, height: 80, targetRoom: 0, spawnX: 700, spawnY: 638 },
        { x: (cols - 1) * TS, y: 22 * TS, width: TS, height: 3 * TS, targetRoom: 2, spawnX: 70, spawnY: 638, lockable: true }
      ],
      enemies: [
        { type: 'crawlid', x: 500, y: 18 * TS - 24 },
        { type: 'crawlid', x: 1380, y: floorTop - 24 },
        { type: 'vengefly', x: 950, y: 520 },
        { type: 'vengefly', x: 1380, y: 560 }
      ]
    };
  }

  createBossArenaRoom() {
    const rows = 18;
    const cols = 30;
    const grid = makeGrid(rows, cols);
    const floorTop = (rows - 1) * TS;

    // Raised platforms for the boss fight
    fill(grid, 13, 5, 13, 9);
    fill(grid, 13, 20, 13, 24);
    fill(grid, 10, 12, 10, 17);

    // Doorway back to the Crossroads, cut through the left wall
    fill(grid, 14, 0, rows - 2, 0, 0);

    return {
      name: 'ARENA OF THE FALSE KNIGHT',
      subtitle: 'Warden of the ruined hall',
      seed: 37,
      bgKey: 'cavern',
      bgGradient: '#020408',
      accent: '#e67e22',
      ambient: 'rgba(12, 6, 4, 0.52)',
      grid: grid,
      benches: [],
      tablets: [],
      geoRocks: [],
      gates: [
        { x: 0, y: 14 * TS, width: TS, height: 3 * TS, targetRoom: 1, spawnX: 1900, spawnY: 958, lockable: true }
      ],
      enemies: [
        { type: 'boss', x: 600, y: floorTop - 110 }
      ]
    };
  }
}
export default Level;
