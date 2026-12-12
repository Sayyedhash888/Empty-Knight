const MAX_STEP = 8;      // px per sub-step, keeps fast bodies from tunnelling through 40px tiles
const MAX_SUBSTEPS = 8;
const SPIKE_INSET_X = 7;
const SPIKE_INSET_TOP = 12;

export class Physics {
  static checkCollisions(entity, level, deltaTime) {
    entity.onGround = false;
    entity.onWallLeft = false;
    entity.onWallRight = false;
    entity.touchingSpikes = false;

    const travel = Math.max(Math.abs(entity.vx), Math.abs(entity.vy)) * deltaTime;
    const steps = Math.max(1, Math.min(MAX_SUBSTEPS, Math.ceil(travel / MAX_STEP)));
    const stepDt = deltaTime / steps;

    for (let i = 0; i < steps; i++) {
      this.moveX(entity, level, stepDt);
      this.moveY(entity, level, stepDt);
    }

    this.probeSurfaces(entity, level);
    this.checkHazards(entity, level);
    this.clampToMap(entity, level);
  }

  static moveX(entity, level, dt) {
    const dx = entity.vx * dt;
    if (dx === 0) return;

    entity.x += dx;
    const ts = level.tileSize;

    // The leading edge is tested exactly; the trailing edge keeps a small buffer so a
    // body flush against the floor or ceiling never snags on it.
    const minCol = Math.max(0, Math.floor((entity.x + (dx > 0 ? 0.5 : 0)) / ts));
    const maxCol = Math.min(level.cols - 1, Math.floor((entity.x + entity.width - (dx > 0 ? 0 : 0.5)) / ts));
    const minRow = Math.max(0, Math.floor((entity.y + 0.5) / ts));
    const maxRow = Math.min(level.rows - 1, Math.floor((entity.y + entity.height - 0.5) / ts));

    let blocked = false;

    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (level.getTile(r, c) !== 1) continue;
        if (dx > 0) {
          entity.x = Math.min(entity.x, c * ts - entity.width);
          entity.onWallRight = true;
        } else {
          entity.x = Math.max(entity.x, (c + 1) * ts);
          entity.onWallLeft = true;
        }
        blocked = true;
      }
    }

    if (blocked) entity.vx = 0;
  }

  static moveY(entity, level, dt) {
    const dy = entity.vy * dt;
    if (dy === 0) return;

    entity.y += dy;
    const ts = level.tileSize;

    const minRow = Math.max(0, Math.floor((entity.y + (dy > 0 ? 0.5 : 0)) / ts));
    const maxRow = Math.min(level.rows - 1, Math.floor((entity.y + entity.height - (dy > 0 ? 0 : 0.5)) / ts));
    const minCol = Math.max(0, Math.floor((entity.x + 0.5) / ts));
    const maxCol = Math.min(level.cols - 1, Math.floor((entity.x + entity.width - 0.5) / ts));

    let blocked = false;

    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (level.getTile(r, c) !== 1) continue;
        if (dy > 0) {
          entity.y = Math.min(entity.y, r * ts - entity.height);
          entity.onGround = true;
        } else {
          entity.y = Math.max(entity.y, (r + 1) * ts);
        }
        blocked = true;
      }
    }

    if (blocked) entity.vy = 0;
  }

  // Contact probes so wall cling and ground state do not depend on this frame's velocity
  static probeSurfaces(entity, level) {
    const ts = level.tileSize;
    const left = entity.x + 0.5;
    const right = entity.x + entity.width - 0.5;
    const mid = (left + right) / 2;

    if (entity.vy >= 0) {
      const groundRow = Math.floor((entity.y + entity.height + 1) / ts);
      if (this.solidAt(level, groundRow, left) || this.solidAt(level, groundRow, right) || this.solidAt(level, groundRow, mid)) {
        entity.onGround = true;
      }
    }

    const upperRow = Math.floor((entity.y + entity.height * 0.25) / ts);
    const lowerRow = Math.floor((entity.y + entity.height * 0.75) / ts);

    if (this.solidAt(level, upperRow, entity.x - 1) || this.solidAt(level, lowerRow, entity.x - 1)) {
      entity.onWallLeft = true;
    }
    if (this.solidAt(level, upperRow, entity.x + entity.width + 1) || this.solidAt(level, lowerRow, entity.x + entity.width + 1)) {
      entity.onWallRight = true;
    }
  }

  static checkHazards(entity, level) {
    const ts = level.tileSize;
    const bounds = this.getEntityTileBounds(entity, level);

    for (let r = bounds.minRow; r <= bounds.maxRow; r++) {
      for (let c = bounds.minCol; c <= bounds.maxCol; c++) {
        if (level.getTile(r, c) !== 2) continue;
        if (this.isOverlapping(entity, c * ts + SPIKE_INSET_X, r * ts + SPIKE_INSET_TOP, ts - SPIKE_INSET_X * 2, ts - SPIKE_INSET_TOP)) {
          entity.touchingSpikes = true;
        }
      }
    }
  }

  static clampToMap(entity, level) {
    const ts = level.tileSize;
    const mapWidth = level.cols * ts;
    const mapHeight = level.rows * ts;

    if (entity.x < 0) {
      entity.x = 0;
      entity.vx = 0;
      entity.onWallLeft = true;
    } else if (entity.x + entity.width > mapWidth) {
      entity.x = mapWidth - entity.width;
      entity.vx = 0;
      entity.onWallRight = true;
    }

    if (entity.y + entity.height > mapHeight) {
      entity.y = mapHeight - entity.height;
      entity.vy = 0;
      entity.onGround = true;
      entity.touchingSpikes = true;
    }
  }

  static solidAt(level, row, x) {
    return level.getTile(row, Math.floor(x / level.tileSize)) === 1;
  }

  // Get tile coordinate range covered by entity
  static getEntityTileBounds(entity, level) {
    const tileSize = level.tileSize;
    const buffer = 0.5; // Avoid floating point rounding issues

    const minCol = Math.max(0, Math.floor((entity.x + buffer) / tileSize));
    const maxCol = Math.min(level.cols - 1, Math.floor((entity.x + entity.width - buffer) / tileSize));

    const minRow = Math.max(0, Math.floor((entity.y + buffer) / tileSize));
    const maxRow = Math.min(level.rows - 1, Math.floor((entity.y + entity.height - buffer) / tileSize));

    return { minCol, maxCol, minRow, maxRow };
  }

  static isOverlapping(rect1, x2, y2, w2, h2) {
    return rect1.x < x2 + w2 &&
           rect1.x + rect1.width > x2 &&
           rect1.y < y2 + h2 &&
           rect1.y + rect1.height > y2;
  }
}
export default Physics;
