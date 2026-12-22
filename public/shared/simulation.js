(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants.js'));
  } else {
    root.SkyfireSimulation = factory(root.SkyfireConstants);
  }
})(typeof self !== 'undefined' ? self : this, function (Constants) {
  const { PHYSICS, WEAPONS, PLAYER_COLORS, BOT_NAMES, MAPS } = Constants;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function lineIntersectsRect(x1, y1, x2, y2, r) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - r.x],
      [dx, r.x + r.w - x1],
      [-dy, y1 - r.y],
      [dy, r.y + r.h - y1],
    ];
    for (let i = 0; i < 4; i++) {
      const p = checks[i][0];
      const q = checks[i][1];
      if (Math.abs(p) < 1e-8) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return t0 <= t1;
  }

  function lineIntersectsCircle(x1, y1, x2, y2, cx, cy, cr) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-8) {
      t = clamp(((cx - x1) * dx + (cy - y1) * dy) / lenSq, 0, 1);
    }
    const px = x1 + t * dx;
    const py = y1 + t * dy;
    const ddx = px - cx;
    const ddy = py - cy;
    return ddx * ddx + ddy * ddy <= cr * cr;
  }

  function pointInRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  function createWeaponSlot(weaponId) {
    const w = WEAPONS[weaponId] || WEAPONS.rifle;
    return {
      id: w.id,
      ammo: w.magSize,
      reloading: false,
      reloadTimer: 0,
    };
  }

  class GameSimulation {
    constructor(options = {}) {
      this.mapId = MAPS[options.mapId] ? options.mapId : 'outpost';
      this.map = MAPS[this.mapId];
      this.mode = options.mode === 'tdm' ? 'tdm' : 'ffa'; // 'ffa' or 'tdm'
      this.durationSec = Number(options.durationSec) || 180;
      this.targetKills = Number(options.targetKills) || (this.mode === 'tdm' ? 25 : 15);
      this.botCount = Math.max(0, Math.min(7, Number(options.botCount) || 0));
      this.phase = 'lobby'; // 'lobby' | 'playing' | 'ended'
      this.timeLeft = this.durationSec;
      this.tickCount = 0;
      this.nextEntityId = 1;
      this.players = new Map();
      this.bullets = [];
      this.grenades = [];
      this.pickups = [];
      this.killFeed = [];
      this.events = [];
      this.teamScores = [0, 0];
      this.winner = null;

      this._initPickups();
    }

    configure(options = {}) {
      if (options.mapId && MAPS[options.mapId]) {
        this.mapId = options.mapId;
        this.map = MAPS[this.mapId];
      }
      if (options.mode === 'tdm' || options.mode === 'ffa') {
        this.mode = options.mode;
      }
      if (options.durationSec) {
        this.durationSec = clamp(Number(options.durationSec), 60, 600);
      }
      if (options.targetKills) {
        this.targetKills = clamp(Number(options.targetKills), 5, 50);
      }
      if (options.botCount !== undefined) {
        this.botCount = clamp(Number(options.botCount), 0, 7);
      }
    }

    _initPickups() {
      this.pickups = this.map.pickups.map((p, idx) => ({
        id: idx + 1,
        x: p.x,
        y: p.y,
        type: p.type,
        active: true,
        respawnTimer: 0,
      }));
    }

    _pickTeam() {
      if (this.mode !== 'tdm') return 0;
      let t0 = 0;
      let t1 = 0;
      for (const p of this.players.values()) {
        if (p.team === 0) t0++;
        else t1++;
      }
      return t0 <= t1 ? 0 : 1;
    }

    _pickSpawn(player) {
      const spawns = this.map.spawns;
      let candidates = spawns;
      if (this.mode === 'tdm') {
        const teamSpawns = spawns.filter((s) => s.team === player.team);
        if (teamSpawns.length > 0) candidates = teamSpawns;
      }
      let best = candidates[Math.floor(Math.random() * candidates.length)];
      let bestScore = -Infinity;
      for (const s of candidates) {
        let minEnemyDist = 9999;
        for (const other of this.players.values()) {
          if (other.id === player.id || !other.alive) continue;
          if (this.mode === 'tdm' && other.team === player.team) continue;
          const d = dist(s.x, s.y, other.x, other.y);
          if (d < minEnemyDist) minEnemyDist = d;
        }
        const score = minEnemyDist + Math.random() * 140;
        if (score > bestScore) {
          bestScore = score;
          best = s;
        }
      }
      return { x: best.x, y: best.y };
    }

    addPlayer({ id, name, colorIndex, isBot = false, team }) {
      if (this.players.has(id)) return this.players.get(id);
      const assignedTeam = team !== undefined ? team : this._pickTeam();
      const idx =
        colorIndex !== undefined
          ? Math.abs(colorIndex) % PLAYER_COLORS.length
          : this.players.size % PLAYER_COLORS.length;
      const p = {
        id,
        name: String(name || 'Soldier').trim().slice(0, 14) || 'Soldier',
        colorIndex: idx,
        team: assignedTeam,
        isBot,
        x: 200,
        y: 200,
        vx: 0,
        vy: 0,
        aimAngle: assignedTeam === 1 ? Math.PI : 0,
        facing: assignedTeam === 1 ? -1 : 1,
        hp: PHYSICS.PLAYER_MAX_HP,
        fuel: PHYSICS.JETPACK_MAX,
        alive: true,
        grounded: false,
        jetpacking: false,
        respawnTimer: 0,
        spawnProtect: PHYSICS.SPAWN_PROTECT_TIME,
        lastDamageTime: -10,
        fireCooldown: 0,
        meleeCooldown: 0,
        meleeAnim: 0,
        grenadeCooldown: 0,
        grenades: PHYSICS.START_GRENADES,
        slots: [createWeaponSlot('rifle'), createWeaponSlot('pistol')],
        activeSlot: 0,
        kills: 0,
        deaths: 0,
        assists: 0,
        score: 0,
        walkCycle: 0,
        recoilKick: 0,
        damageFlash: 0,
        input: {
          moveX: 0,
          moveY: 0,
          jump: false,
          aimAngle: 0,
          shoot: false,
          grenade: false,
          melee: false,
          reload: false,
          switchWeapon: false,
          selectSlot: -1,
        },
        ai: isBot
          ? {
              thinkTimer: 0,
              moveDir: Math.random() < 0.5 ? -1 : 1,
              jetTimer: 0,
              targetId: null,
              strafeTimer: 0,
            }
          : null,
      };
      const sp = this._pickSpawn(p);
      p.x = sp.x;
      p.y = sp.y;
      this.players.set(id, p);
      return p;
    }

    removePlayer(id) {
      this.players.delete(id);
    }

    syncBots() {
      const existingBots = [];
      for (const p of this.players.values()) {
        if (p.isBot) existingBots.push(p);
      }
      if (existingBots.length > this.botCount) {
        for (let i = existingBots.length - 1; i >= this.botCount; i--) {
          this.players.delete(existingBots[i].id);
        }
      } else if (existingBots.length < this.botCount) {
        const needed = this.botCount - existingBots.length;
        for (let i = 0; i < needed; i++) {
          const id = `bot_${this.nextEntityId++}`;
          const name = BOT_NAMES[(existingBots.length + i) % BOT_NAMES.length];
          this.addPlayer({
            id,
            name: `${name} [AI]`,
            colorIndex: (existingBots.length + i + 1) % PLAYER_COLORS.length,
            isBot: true,
          });
        }
      }
    }

    startMatch() {
      this.phase = 'playing';
      this.timeLeft = this.durationSec;
      this.bullets = [];
      this.grenades = [];
      this.killFeed = [];
      this.events = [];
      this.teamScores = [0, 0];
      this.winner = null;
      this._initPickups();
      this.syncBots();

      // Balance teams if TDM
      let tIdx = 0;
      for (const p of this.players.values()) {
        if (this.mode === 'tdm') {
          p.team = tIdx % 2;
          tIdx++;
        } else {
          p.team = 0;
        }
        p.kills = 0;
        p.deaths = 0;
        p.score = 0;
        this._respawnPlayer(p, true);
      }
      this.events.push({ type: 'match_start', mapId: this.mapId, mode: this.mode });
    }

    _respawnPlayer(p, initial = false) {
      const sp = this._pickSpawn(p);
      p.x = sp.x;
      p.y = sp.y;
      p.vx = 0;
      p.vy = 0;
      p.hp = PHYSICS.PLAYER_MAX_HP;
      p.fuel = PHYSICS.JETPACK_MAX;
      p.alive = true;
      p.grounded = false;
      p.jetpacking = false;
      p.respawnTimer = 0;
      p.spawnProtect = PHYSICS.SPAWN_PROTECT_TIME;
      p.lastDamageTime = -10;
      p.fireCooldown = 0;
      p.meleeCooldown = 0;
      p.meleeAnim = 0;
      p.grenadeCooldown = 0;
      p.grenades = PHYSICS.START_GRENADES;
      p.damageFlash = 0;
      p.recoilKick = 0;
      if (initial) {
        p.slots = [createWeaponSlot('rifle'), createWeaponSlot('pistol')];
        p.activeSlot = 0;
      } else {
        for (const s of p.slots) {
          s.ammo = WEAPONS[s.id].magSize;
          s.reloading = false;
          s.reloadTimer = 0;
        }
      }
    }

    setInput(playerId, input) {
      const p = this.players.get(playerId);
      if (!p || p.isBot || !input) return;
      p.input.moveX = clamp(Number(input.moveX) || 0, -1, 1);
      p.input.moveY = clamp(Number(input.moveY) || 0, -1, 1);
      p.input.jump = Boolean(input.jump);
      if (Number.isFinite(input.aimAngle)) p.input.aimAngle = Number(input.aimAngle);
      p.input.shoot = Boolean(input.shoot);
      if (input.grenade) p.input.grenade = true;
      if (input.melee) p.input.melee = true;
      if (input.reload) p.input.reload = true;
      if (input.switchWeapon) p.input.switchWeapon = true;
      if (input.selectSlot === 0 || input.selectSlot === 1) {
        p.input.selectSlot = input.selectSlot;
      }
    }

    step(dt) {
      if (this.phase !== 'playing') return;
      this.tickCount++;
      const simTime = this.tickCount * dt;

      // Update match timer
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this._endMatch();
        return;
      }

      // Update pickups
      for (const pk of this.pickups) {
        if (!pk.active) {
          pk.respawnTimer -= dt;
          if (pk.respawnTimer <= 0) {
            pk.active = true;
          }
        }
      }

      // Update players
      for (const p of this.players.values()) {
        if (!p.alive) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            this._respawnPlayer(p);
          }
          continue;
        }
        if (p.isBot) {
          this._updateBotAI(p, dt, simTime);
        }
        this._updatePlayer(p, dt, simTime);
      }

      // Update bullets
      this._updateBullets(dt, simTime);

      // Update grenades
      this._updateGrenades(dt, simTime);

      // Prune kill feed
      if (this.killFeed.length > 5) {
        this.killFeed.splice(0, this.killFeed.length - 5);
      }
      for (let i = this.killFeed.length - 1; i >= 0; i--) {
        this.killFeed[i].timer -= dt;
        if (this.killFeed[i].timer <= 0) {
          this.killFeed.splice(i, 1);
        }
      }
    }

    _hasLineOfSight(x1, y1, x2, y2) {
      for (const plat of this.map.platforms) {
        if (lineIntersectsRect(x1, y1, x2, y2, plat)) return false;
      }
      return true;
    }

    _updateBotAI(bot, dt) {
      const ai = bot.ai;
      ai.thinkTimer -= dt;
      ai.strafeTimer -= dt;
      ai.jetTimer = Math.max(0, ai.jetTimer - dt);

      // Find nearest visible enemy
      let nearestEnemy = null;
      let nearestDist = Infinity;
      let hasLos = false;
      for (const other of this.players.values()) {
        if (other.id === bot.id || !other.alive) continue;
        if (this.mode === 'tdm' && other.team === bot.team) continue;
        const d = dist(bot.x, bot.y, other.x, other.y);
        if (d < nearestDist) {
          const los = this._hasLineOfSight(bot.x, bot.y - 6, other.x, other.y - 6);
          if (los || !nearestEnemy || !hasLos) {
            nearestDist = d;
            nearestEnemy = other;
            hasLos = los;
          }
        }
      }

      bot.input.shoot = false;
      bot.input.grenade = false;
      bot.input.melee = false;
      bot.input.reload = false;
      bot.input.switchWeapon = false;

      if (nearestEnemy) {
        const dx = nearestEnemy.x - bot.x;
        const dy = nearestEnemy.y - bot.y;
        // Aim with mild jitter
        const jitter = hasLos ? Math.sin(this.tickCount * 0.17 + bot.x * 0.01) * 0.09 : 0;
        bot.input.aimAngle = Math.atan2(dy, dx) + jitter;

        if (hasLos && nearestDist < 850) {
          bot.input.shoot = true;
          if (nearestDist < 62 && bot.meleeCooldown <= 0) {
            bot.input.melee = true;
          }
          if (
            nearestDist > 210 &&
            nearestDist < 540 &&
            bot.grenades > 0 &&
            bot.grenadeCooldown <= 0 &&
            Math.random() < 0.008
          ) {
            bot.input.grenade = true;
          }
        }

        // Strafe / chase
        if (ai.strafeTimer <= 0) {
          ai.strafeTimer = randRange(0.7, 1.8);
          if (nearestDist > 340) {
            ai.moveDir = dx >= 0 ? 1 : -1;
          } else if (nearestDist < 150) {
            ai.moveDir = dx >= 0 ? -1 : 1;
          } else {
            ai.moveDir = Math.random() < 0.5 ? -1 : 1;
          }
        }

        // Jetpack to reach higher enemies or clear obstacles
        if (dy < -80 && bot.fuel > 25) {
          ai.jetTimer = randRange(0.35, 0.75);
        } else if (!hasLos && bot.fuel > 35 && Math.random() < 0.03) {
          ai.jetTimer = randRange(0.45, 0.9);
        } else if (bot.y > this.map.height - 260 && bot.fuel > 30 && Math.random() < 0.025) {
          ai.jetTimer = randRange(0.4, 0.8);
        }
      } else {
        if (ai.thinkTimer <= 0) {
          ai.thinkTimer = randRange(1.2, 2.5);
          ai.moveDir = Math.random() < 0.5 ? -1 : 1;
        }
        bot.input.aimAngle = ai.moveDir >= 0 ? 0 : Math.PI;
      }

      // Avoid map edges
      if (bot.x < 180) ai.moveDir = 1;
      if (bot.x > this.map.width - 180) ai.moveDir = -1;

      bot.input.moveX = ai.moveDir;
      bot.input.jump = ai.jetTimer > 0 && bot.fuel > 10;

      // Auto switch back to primary if out of ammo on pistol
      const activeSlot = bot.slots[bot.activeSlot];
      if (activeSlot.ammo === 0 && !activeSlot.reloading) {
        bot.input.reload = true;
      }
      if (bot.hp < 50 && !hasLos && Math.random() < 0.01) {
        ai.jetTimer = 0.4;
      }
    }

    _updatePlayer(p, dt, simTime) {
      const inp = p.input;
      p.spawnProtect = Math.max(0, p.spawnProtect - dt);
      p.fireCooldown = Math.max(0, p.fireCooldown - dt);
      p.meleeCooldown = Math.max(0, p.meleeCooldown - dt);
      p.meleeAnim = Math.max(0, p.meleeAnim - dt);
      p.grenadeCooldown = Math.max(0, p.grenadeCooldown - dt);
      p.damageFlash = Math.max(0, p.damageFlash - dt * 4.5);
      p.recoilKick = Math.max(0, p.recoilKick - dt * 28);

      // HP Regeneration
      if (
        p.hp < PHYSICS.PLAYER_MAX_HP &&
        simTime - p.lastDamageTime >= PHYSICS.HP_REGEN_DELAY
      ) {
        p.hp = Math.min(PHYSICS.PLAYER_MAX_HP, p.hp + PHYSICS.HP_REGEN_RATE * dt);
      }

      // Aim angle
      if (Number.isFinite(inp.aimAngle)) {
        p.aimAngle = inp.aimAngle;
        p.facing = Math.cos(p.aimAngle) >= 0 ? 1 : -1;
      }

      // Horizontal movement
      const accel = p.grounded ? PHYSICS.MOVE_ACCEL : PHYSICS.AIR_ACCEL;
      if (Math.abs(inp.moveX) > 0.05) {
        p.vx += inp.moveX * accel * dt;
        p.walkCycle += dt * Math.abs(inp.moveX) * (p.grounded ? 11 : 4);
      } else {
        p.vx *= p.grounded ? PHYSICS.GROUND_FRICTION : PHYSICS.AIR_DRAG;
      }
      p.vx = clamp(p.vx, -PHYSICS.MAX_RUN_SPEED * 1.4, PHYSICS.MAX_RUN_SPEED * 1.4);
      if (Math.abs(inp.moveX) > 0.05 && Math.abs(p.vx) > PHYSICS.MAX_RUN_SPEED && Math.sign(p.vx) === Math.sign(inp.moveX)) {
        p.vx += (inp.moveX * PHYSICS.MAX_RUN_SPEED - p.vx) * Math.min(1, dt * 8);
      }

      // Jetpack / Jump
      const wantsJet = inp.jump || inp.moveY < -0.42;
      if (wantsJet && p.fuel > 1.5) {
        p.jetpacking = true;
        p.vy -= PHYSICS.JETPACK_THRUST * dt;
        if (p.vy < -PHYSICS.MAX_JETPACK_RISE) p.vy = -PHYSICS.MAX_JETPACK_RISE;
        p.fuel = Math.max(0, p.fuel - PHYSICS.JETPACK_DRAIN_PER_SEC * dt);
        p.grounded = false;
      } else {
        p.jetpacking = false;
        const recharge = p.grounded
          ? PHYSICS.JETPACK_RECHARGE_GROUND
          : PHYSICS.JETPACK_RECHARGE_AIR;
        p.fuel = Math.min(PHYSICS.JETPACK_MAX, p.fuel + recharge * dt);
      }

      // Gravity
      p.vy += PHYSICS.GRAVITY * dt;
      if (p.vy > PHYSICS.MAX_FALL_SPEED) p.vy = PHYSICS.MAX_FALL_SPEED;

      // Move X & resolve collisions
      p.x += p.vx * dt;
      const hw = PHYSICS.PLAYER_HALF_W;
      const hh = PHYSICS.PLAYER_HALF_H;
      for (const plat of this.map.platforms) {
        if (
          p.x + hw > plat.x &&
          p.x - hw < plat.x + plat.w &&
          p.y + hh > plat.y &&
          p.y - hh < plat.y + plat.h
        ) {
          if (p.vx > 0) {
            p.x = plat.x - hw;
            p.vx = 0;
          } else if (p.vx < 0) {
            p.x = plat.x + plat.w + hw;
            p.vx = 0;
          }
        }
      }

      // Move Y & resolve collisions
      p.grounded = false;
      p.y += p.vy * dt;
      for (const plat of this.map.platforms) {
        if (
          p.x + hw > plat.x &&
          p.x - hw < plat.x + plat.w &&
          p.y + hh > plat.y &&
          p.y - hh < plat.y + plat.h
        ) {
          if (p.vy > 0) {
            p.y = plat.y - hh;
            p.vy = 0;
            p.grounded = true;
          } else if (p.vy < 0) {
            p.y = plat.y + plat.h + hh;
            p.vy = 0;
          }
        }
      }

      // Clamp to world safely
      p.x = clamp(p.x, hw + 4, this.map.width - hw - 4);
      p.y = clamp(p.y, hh + 4, this.map.height - hh - 4);

      // Weapon switch
      if (inp.switchWeapon) {
        p.activeSlot = p.activeSlot === 0 ? 1 : 0;
        inp.switchWeapon = false;
      } else if (inp.selectSlot === 0 || inp.selectSlot === 1) {
        p.activeSlot = inp.selectSlot;
        inp.selectSlot = -1;
      }

      // Active weapon reload timer
      const slot = p.slots[p.activeSlot];
      const weapon = WEAPONS[slot.id] || WEAPONS.rifle;
      if (slot.reloading) {
        slot.reloadTimer -= dt;
        if (slot.reloadTimer <= 0) {
          slot.ammo = weapon.magSize;
          slot.reloading = false;
          slot.reloadTimer = 0;
          this.events.push({ type: 'reload_done', playerId: p.id, weapon: weapon.id });
        }
      }

      if (inp.reload) {
        inp.reload = false;
        if (!slot.reloading && slot.ammo < weapon.magSize) {
          slot.reloading = true;
          slot.reloadTimer = weapon.reloadTime;
          this.events.push({ type: 'reload', playerId: p.id, weapon: weapon.id });
        }
      }

      // Melee
      if (inp.melee) {
        inp.melee = false;
        if (p.meleeCooldown <= 0) {
          this._performMelee(p, simTime);
        }
      }

      // Grenade
      if (inp.grenade) {
        inp.grenade = false;
        if (p.grenades > 0 && p.grenadeCooldown <= 0) {
          this._throwGrenade(p);
        }
      }

      // Shoot
      if (inp.shoot && !slot.reloading && p.fireCooldown <= 0) {
        if (slot.ammo > 0) {
          this._fireWeapon(p, slot, weapon);
        } else {
          slot.reloading = true;
          slot.reloadTimer = weapon.reloadTime;
          this.events.push({ type: 'reload', playerId: p.id, weapon: weapon.id });
        }
      }

      // Pickups
      for (const pk of this.pickups) {
        if (!pk.active) continue;
        if (dist(p.x, p.y, pk.x, pk.y) < 38) {
          let picked = false;
          if (pk.type === 'medkit') {
            if (p.hp < PHYSICS.PLAYER_MAX_HP) {
              p.hp = Math.min(PHYSICS.PLAYER_MAX_HP, p.hp + 50);
              picked = true;
            }
          } else if (pk.type === 'grenades') {
            if (p.grenades < PHYSICS.MAX_GRENADES) {
              p.grenades = Math.min(PHYSICS.MAX_GRENADES, p.grenades + 2);
              picked = true;
            }
          } else if (WEAPONS[pk.type]) {
            const targetSlot = p.slots.find((s) => s.id === pk.type);
            if (targetSlot) {
              if (targetSlot.ammo < WEAPONS[pk.type].magSize) {
                targetSlot.ammo = WEAPONS[pk.type].magSize;
                targetSlot.reloading = false;
                picked = true;
              }
            } else {
              p.slots[p.activeSlot] = createWeaponSlot(pk.type);
              picked = true;
            }
          }
          if (picked) {
            pk.active = false;
            pk.respawnTimer = pk.type === 'medkit' ? 14 : pk.type === 'rpg' || pk.type === 'sniper' ? 18 : 11;
            this.events.push({ type: 'pickup', playerId: p.id, x: pk.x, y: pk.y, item: pk.type });
          }
        }
      }
    }

    _fireWeapon(p, slot, weapon) {
      slot.ammo--;
      p.fireCooldown = weapon.fireRate;
      p.recoilKick = weapon.recoil;

      const muzzleX = p.x + Math.cos(p.aimAngle) * weapon.barrelLen;
      const muzzleY = p.y - 6 + Math.sin(p.aimAngle) * weapon.barrelLen;

      // Slight recoil kickback to shooter
      p.vx -= Math.cos(p.aimAngle) * weapon.recoil * 9;
      p.vy -= Math.sin(p.aimAngle) * weapon.recoil * 5;

      for (let i = 0; i < weapon.pellets; i++) {
        const angle = p.aimAngle + randRange(-weapon.spread, weapon.spread);
        this.bullets.push({
          id: this.nextEntityId++,
          ownerId: p.id,
          team: p.team,
          weaponId: weapon.id,
          x: muzzleX,
          y: muzzleY,
          prevX: muzzleX,
          prevY: muzzleY,
          vx: Math.cos(angle) * weapon.bulletSpeed,
          vy: Math.sin(angle) * weapon.bulletSpeed,
          damage: weapon.damage,
          distLeft: weapon.range,
          color: weapon.color,
          tracerWidth: weapon.tracerWidth,
          explosive: weapon.explosive,
          blastRadius: weapon.blastRadius || 0,
        });
      }

      this.events.push({
        type: 'shoot',
        playerId: p.id,
        weapon: weapon.id,
        x: muzzleX,
        y: muzzleY,
        angle: p.aimAngle,
      });

      if (slot.ammo === 0) {
        slot.reloading = true;
        slot.reloadTimer = weapon.reloadTime;
      }
    }

    _performMelee(p, simTime) {
      p.meleeCooldown = PHYSICS.MELEE_COOLDOWN;
      p.meleeAnim = 0.22;
      const hitX = p.x + Math.cos(p.aimAngle) * 32;
      const hitY = p.y - 4 + Math.sin(p.aimAngle) * 32;

      this.events.push({
        type: 'melee',
        playerId: p.id,
        x: hitX,
        y: hitY,
        angle: p.aimAngle,
      });

      for (const other of this.players.values()) {
        if (other.id === p.id || !other.alive) continue;
        if (this.mode === 'tdm' && other.team === p.team) continue;
        const d = dist(hitX, hitY, other.x, other.y);
        if (d <= PHYSICS.MELEE_RANGE) {
          const ang = Math.atan2(other.y - p.y, other.x - p.x);
          other.vx += Math.cos(ang) * PHYSICS.MELEE_KNOCKBACK;
          other.vy += Math.sin(ang) * PHYSICS.MELEE_KNOCKBACK - 140;
          this._applyDamage(other, PHYSICS.MELEE_DAMAGE, p, 'MELEE', simTime);
        }
      }
    }

    _throwGrenade(p) {
      p.grenades--;
      p.grenadeCooldown = PHYSICS.GRENADE_COOLDOWN;
      const startX = p.x + Math.cos(p.aimAngle) * 20;
      const startY = p.y - 10 + Math.sin(p.aimAngle) * 20;
      this.grenades.push({
        id: this.nextEntityId++,
        ownerId: p.id,
        team: p.team,
        x: startX,
        y: startY,
        vx: Math.cos(p.aimAngle) * PHYSICS.GRENADE_SPEED + p.vx * 0.35,
        vy: Math.sin(p.aimAngle) * PHYSICS.GRENADE_SPEED - 110 + p.vy * 0.25,
        fuse: PHYSICS.GRENADE_FUSE,
        rotation: 0,
      });
      this.events.push({ type: 'grenade_throw', playerId: p.id, x: startX, y: startY });
    }

    _updateBullets(dt, simTime) {
      for (let i = this.bullets.length - 1; i >= 0; i--) {
        const b = this.bullets[i];
        b.prevX = b.x;
        b.prevY = b.y;
        const stepX = b.vx * dt;
        const stepY = b.vy * dt;
        b.x += stepX;
        b.y += stepY;
        b.distLeft -= Math.hypot(stepX, stepY);

        let remove = b.distLeft <= 0;
        let hitWall = false;

        // Wall collision
        if (!remove) {
          for (const plat of this.map.platforms) {
            if (pointInRect(b.x, b.y, plat) || lineIntersectsRect(b.prevX, b.prevY, b.x, b.y, plat)) {
              remove = true;
              hitWall = true;
              break;
            }
          }
        }

        // Player collision
        if (!remove) {
          for (const target of this.players.values()) {
            if (target.id === b.ownerId || !target.alive) continue;
            if (this.mode === 'tdm' && target.team === b.team) continue;
            if (lineIntersectsCircle(b.prevX, b.prevY, b.x, b.y, target.x, target.y - 3, 24)) {
              const attacker = this.players.get(b.ownerId) || null;
              if (b.explosive) {
                this._explode(b.x, b.y, b.blastRadius, b.damage, attacker, 'RPG', simTime);
              } else {
                const wName = (WEAPONS[b.weaponId] && WEAPONS[b.weaponId].shortName) || 'GUN';
                this._applyDamage(target, b.damage, attacker, wName, simTime);
                this.events.push({ type: 'hit_spark', x: b.x, y: b.y, flesh: true });
              }
              remove = true;
              break;
            }
          }
        }

        if (hitWall) {
          if (b.explosive) {
            const attacker = this.players.get(b.ownerId) || null;
            this._explode(b.x, b.y, b.blastRadius, b.damage, attacker, 'RPG', simTime);
          } else {
            this.events.push({ type: 'hit_spark', x: b.x, y: b.y, flesh: false });
          }
        }

        if (remove) {
          this.bullets.splice(i, 1);
        }
      }
    }

    _updateGrenades(dt, simTime) {
      const r = 7;
      for (let i = this.grenades.length - 1; i >= 0; i--) {
        const g = this.grenades[i];
        g.fuse -= dt;
        g.vy += PHYSICS.GRAVITY * 0.85 * dt;
        g.rotation += g.vx * dt * 0.04;

        g.x += g.vx * dt;
        for (const plat of this.map.platforms) {
          if (
            g.x + r > plat.x &&
            g.x - r < plat.x + plat.w &&
            g.y + r > plat.y &&
            g.y - r < plat.y + plat.h
          ) {
            if (g.vx > 0) g.x = plat.x - r;
            else g.x = plat.x + plat.w + r;
            g.vx = -g.vx * 0.52;
          }
        }

        g.y += g.vy * dt;
        for (const plat of this.map.platforms) {
          if (
            g.x + r > plat.x &&
            g.x - r < plat.x + plat.w &&
            g.y + r > plat.y &&
            g.y - r < plat.y + plat.h
          ) {
            if (g.vy > 0) g.y = plat.y - r;
            else g.y = plat.y + plat.h + r;
            g.vy = -g.vy * 0.45;
            g.vx *= 0.82;
          }
        }

        if (g.fuse <= 0) {
          const owner = this.players.get(g.ownerId) || null;
          this._explode(
            g.x,
            g.y,
            PHYSICS.GRENADE_RADIUS,
            PHYSICS.GRENADE_MAX_DAMAGE,
            owner,
            'GRENADE',
            simTime
          );
          this.grenades.splice(i, 1);
        }
      }
    }

    _explode(x, y, radius, maxDamage, attacker, cause, simTime) {
      this.events.push({ type: 'explosion', x, y, radius });
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        if (this.mode === 'tdm' && attacker && p.id !== attacker.id && p.team === attacker.team) {
          continue;
        }
        const d = dist(x, y, p.x, p.y);
        if (d <= radius) {
          const falloff = 1 - d / radius;
          let dmg = maxDamage * (0.28 + 0.72 * falloff);
          if (attacker && p.id === attacker.id) dmg *= 0.55;
          const ang = Math.atan2(p.y - y, p.x - x);
          const kb = 520 * falloff;
          p.vx += Math.cos(ang) * kb;
          p.vy += Math.sin(ang) * kb - 160 * falloff;
          this._applyDamage(p, Math.round(dmg), attacker, cause, simTime);
        }
      }
    }

    _applyDamage(target, amount, attacker, cause, simTime) {
      if (!target.alive || target.spawnProtect > 0) return;
      target.hp -= amount;
      target.lastDamageTime = simTime;
      target.damageFlash = 1.0;

      this.events.push({
        type: 'damage',
        targetId: target.id,
        attackerId: attacker ? attacker.id : null,
        amount: Math.round(amount),
        x: target.x,
        y: target.y - 26,
      });

      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        target.respawnTimer = PHYSICS.RESPAWN_TIME;
        target.deaths++;

        let killerName = 'World';
        if (attacker && attacker.id !== target.id) {
          attacker.kills++;
          attacker.score += 100;
          killerName = attacker.name;
          if (this.mode === 'tdm') {
            this.teamScores[attacker.team] = (this.teamScores[attacker.team] || 0) + 1;
          }
        }

        this.killFeed.push({
          killer: killerName,
          victim: target.name,
          cause,
          killerTeam: attacker ? attacker.team : -1,
          victimTeam: target.team,
          timer: 5.5,
        });

        this.events.push({
          type: 'kill',
          killerId: attacker ? attacker.id : null,
          victimId: target.id,
          x: target.x,
          y: target.y,
          cause,
        });

        // Check target kills win condition
        if (this.mode === 'tdm') {
          if (this.teamScores[0] >= this.targetKills || this.teamScores[1] >= this.targetKills) {
            this._endMatch();
          }
        } else if (attacker && attacker.kills >= this.targetKills) {
          this._endMatch();
        }
      }
    }

    _endMatch() {
      this.phase = 'ended';
      if (this.mode === 'tdm') {
        this.winner =
          this.teamScores[0] > this.teamScores[1]
            ? 'COBALT TEAM'
            : this.teamScores[1] > this.teamScores[0]
            ? 'CRIMSON TEAM'
            : 'DRAW';
      } else {
        const sorted = Array.from(this.players.values()).sort(
          (a, b) => b.kills - a.kills || a.deaths - b.deaths
        );
        this.winner = sorted[0] ? sorted[0].name : 'DRAW';
      }
      this.events.push({ type: 'match_end', winner: this.winner });
    }

    drainEvents() {
      const ev = this.events;
      this.events = [];
      return ev;
    }

    getSnapshot(includeEvents = true) {
      const players = [];
      for (const p of this.players.values()) {
        const slot = p.slots[p.activeSlot];
        players.push({
          id: p.id,
          name: p.name,
          c: p.colorIndex,
          t: p.team,
          b: p.isBot ? 1 : 0,
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10,
          vx: Math.round(p.vx),
          vy: Math.round(p.vy),
          a: Math.round(p.aimAngle * 100) / 100,
          hp: Math.round(p.hp),
          f: Math.round(p.fuel),
          al: p.alive ? 1 : 0,
          gr: p.grounded ? 1 : 0,
          jp: p.jetpacking ? 1 : 0,
          sp: Math.round(p.spawnProtect * 10) / 10,
          rt: Math.round(p.respawnTimer * 10) / 10,
          ma: Math.round(p.meleeAnim * 100) / 100,
          gn: p.grenades,
          w: slot.id,
          am: slot.ammo,
          rl: slot.reloading ? 1 : 0,
          sl: p.activeSlot,
          sw: [p.slots[0].id, p.slots[1].id],
          k: p.kills,
          d: p.deaths,
          wc: Math.round(p.walkCycle * 10) / 10,
          rk: Math.round(p.recoilKick * 10) / 10,
          df: Math.round(p.damageFlash * 10) / 10,
        });
      }

      const bullets = this.bullets.map((b) => ({
        id: b.id,
        x: Math.round(b.x),
        y: Math.round(b.y),
        px: Math.round(b.prevX),
        py: Math.round(b.prevY),
        c: b.color,
        w: b.tracerWidth,
        ex: b.explosive ? 1 : 0,
      }));

      const grenades = this.grenades.map((g) => ({
        id: g.id,
        x: Math.round(g.x),
        y: Math.round(g.y),
        r: Math.round(g.rotation * 100) / 100,
        f: Math.round(g.fuse * 10) / 10,
      }));

      const pickups = this.pickups.map((pk) => ({
        id: pk.id,
        x: pk.x,
        y: pk.y,
        t: pk.type,
        a: pk.active ? 1 : 0,
      }));

      return {
        mapId: this.mapId,
        mode: this.mode,
        phase: this.phase,
        timeLeft: Math.ceil(this.timeLeft),
        targetKills: this.targetKills,
        botCount: this.botCount,
        teamScores: this.teamScores,
        winner: this.winner,
        players,
        bullets,
        grenades,
        pickups,
        killFeed: this.killFeed,
        events: includeEvents ? this.drainEvents() : [],
      };
    }
  }

  return { GameSimulation, PHYSICS, WEAPONS };
});
