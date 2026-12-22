(function () {
  const { MAPS, PLAYER_COLORS, WEAPONS } = window.SkyfireConstants;

  class GameRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.camX = 1200;
      this.camY = 600;
      this.zoom = 1.0;
      this.shakeMag = 0;
      this.damageVignette = 0;
      this.particles = [];
      this.casings = [];
      this.scorchMarks = [];
      this.floatingTexts = [];
      this.hitMarkerTimer = 0;
      this.clouds = [];
      this.ambientMotes = [];
      for (let i = 0; i < 14; i++) {
        this.clouds.push({
          x: Math.random() * 2600,
          y: 60 + Math.random() * 260,
          s: 0.65 + Math.random() * 1.25,
          speed: 7 + Math.random() * 14,
        });
      }
      for (let i = 0; i < 42; i++) {
        this.ambientMotes.push({
          x: Math.random() * 2400,
          y: Math.random() * 1180,
          vx: (Math.random() - 0.5) * 28,
          vy: -12 - Math.random() * 22,
          size: 1.5 + Math.random() * 3.0,
          phase: Math.random() * Math.PI * 2,
        });
      }
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.viewW = w;
      this.viewH = h;
    }

    addShake(amount) {
      this.shakeMag = Math.min(20, Math.max(this.shakeMag, amount));
    }

    triggerDamageVignette(amount = 0.75) {
      this.damageVignette = Math.min(1, Math.max(this.damageVignette, amount));
    }

    triggerHitMarker() {
      this.hitMarkerTimer = 0.17;
    }

    spawnParticles(x, y, count, color, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax, gravity = 320) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: sizeMin + Math.random() * (sizeMax - sizeMin),
          color,
          life: lifeMin + Math.random() * (lifeMax - lifeMin),
          maxLife: lifeMax,
          gravity,
          kind: 'dot',
        });
      }
      if (this.particles.length > 360) {
        this.particles.splice(0, this.particles.length - 360);
      }
    }

    spawnExplosion(x, y, radius) {
      // Persistent fading scorch mark
      this.scorchMarks.push({
        x,
        y,
        r: radius * 0.48,
        life: 8.5,
        maxLife: 8.5,
      });
      if (this.scorchMarks.length > 16) this.scorchMarks.shift();

      // Shockwave rings (outer + crisp inner)
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 16,
        maxSize: radius * 1.25,
        color: '#fef08a',
        life: 0.36,
        maxLife: 0.36,
        gravity: 0,
        kind: 'ring',
      });
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 10,
        maxSize: radius * 0.72,
        color: '#f97316',
        life: 0.24,
        maxLife: 0.24,
        gravity: 0,
        kind: 'ring',
      });
      // Fire core & dark smoke plume
      this.spawnParticles(x, y, 24, '#f97316', 70, 340, 8, 22, 0.25, 0.58, -140);
      this.spawnParticles(x, y, 16, '#fde047', 45, 250, 6, 15, 0.16, 0.36, -90);
      this.spawnParticles(x, y, 20, '#1e293b', 20, 180, 12, 30, 0.5, 1.05, -100);
      this.spawnParticles(x, y, 16, '#ffffff', 180, 520, 2, 4.5, 0.22, 0.48, 460);
    }

    spawnMuzzleFlash(x, y, angle, weaponId = 'rifle') {
      const len = weaponId === 'sniper' ? 32 : weaponId === 'shotgun' ? 24 : weaponId === 'rpg' ? 28 : 17;
      const spread = weaponId === 'shotgun' ? 14 : weaponId === 'rpg' ? 16 : 9;
      this.particles.push({
        x: x + Math.cos(angle) * 3,
        y: y + Math.sin(angle) * 3,
        vx: 0,
        vy: 0,
        angle,
        len,
        spread,
        size: len,
        color: weaponId === 'sniper' ? '#a8f9ff' : '#fef08a',
        life: weaponId === 'sniper' ? 0.085 : 0.06,
        maxLife: weaponId === 'sniper' ? 0.085 : 0.06,
        gravity: 0,
        kind: 'muzzle',
      });

      // Barrel smoke puff
      this.particles.push({
        x: x + Math.cos(angle) * 8,
        y: y + Math.sin(angle) * 8,
        vx: Math.cos(angle) * 40 + (Math.random() - 0.5) * 20,
        vy: Math.sin(angle) * 40 - 25,
        size: weaponId === 'shotgun' || weaponId === 'rpg' ? 9 : 5,
        color: 'rgba(226, 232, 240, 0.55)',
        life: 0.28,
        maxLife: 0.28,
        gravity: -35,
        kind: 'dot',
      });

      // Eject spinning brass shell casing (except RPG)
      if (weaponId !== 'rpg') {
        const backSide = Math.cos(angle) >= 0 ? -1 : 1;
        this.casings.push({
          x: x - Math.cos(angle) * 16,
          y: y - Math.sin(angle) * 16,
          vx: backSide * (70 + Math.random() * 80) + (Math.random() - 0.5) * 30,
          vy: -130 - Math.random() * 80,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 18,
          color: weaponId === 'shotgun' ? '#ef4444' : '#facc15',
          w: weaponId === 'sniper' ? 7 : 5,
          h: weaponId === 'shotgun' ? 3.2 : 2.2,
          life: 1.6,
        });
        if (this.casings.length > 48) this.casings.shift();
      } else {
        // RPG backblast smoke cone
        for (let i = 0; i < 8; i++) {
          const ba = angle + Math.PI + (Math.random() - 0.5) * 0.55;
          const spd = 90 + Math.random() * 140;
          this.particles.push({
            x: x - Math.cos(angle) * 34,
            y: y - Math.sin(angle) * 34,
            vx: Math.cos(ba) * spd,
            vy: Math.sin(ba) * spd,
            size: 8 + Math.random() * 8,
            color: i < 3 ? '#fb923c' : 'rgba(226, 232, 240, 0.65)',
            life: 0.38,
            maxLife: 0.38,
            gravity: -25,
            kind: 'dot',
          });
        }
      }
    }

    spawnFloatingText(x, y, text, color = '#fff') {
      this.floatingTexts.push({
        x: x + (Math.random() - 0.5) * 14,
        y,
        vy: -62,
        text,
        color,
        life: 0.78,
        maxLife: 0.78,
      });
    }

    updateEffects(dt, map) {
      this.shakeMag = Math.max(0, this.shakeMag - dt * 42);
      this.damageVignette = Math.max(0, this.damageVignette - dt * 2.1);
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);

      for (const c of this.clouds) {
        c.x += c.speed * dt;
        if (c.x > 2700) c.x = -240;
      }

      for (const m of this.ambientMotes) {
        m.phase += dt * 1.8;
        m.x += (m.vx + Math.sin(m.phase) * 12) * dt;
        m.y += m.vy * dt;
        if (m.y < 20) {
          m.y = map.height - 80;
          m.x = Math.random() * map.width;
        }
        if (m.x < 0) m.x = map.width;
        if (m.x > map.width) m.x = 0;
      }

      for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
        this.scorchMarks[i].life -= dt;
        if (this.scorchMarks[i].life <= 0) this.scorchMarks.splice(i, 1);
      }

      for (let i = this.casings.length - 1; i >= 0; i--) {
        const cs = this.casings[i];
        cs.life -= dt;
        if (cs.life <= 0) {
          this.casings.splice(i, 1);
          continue;
        }
        cs.vy += 680 * dt;
        cs.x += cs.vx * dt;
        cs.y += cs.vy * dt;
        cs.rot += cs.vrot * dt;
        for (const plat of map.platforms) {
          if (
            plat.kind !== 'wall' &&
            cs.x > plat.x &&
            cs.x < plat.x + plat.w &&
            cs.y > plat.y - 2 &&
            cs.y < plat.y + 10 &&
            cs.vy > 0
          ) {
            cs.y = plat.y - 2;
            cs.vy = -cs.vy * 0.38;
            cs.vx *= 0.65;
            cs.vrot *= 0.55;
          }
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        if (p.kind === 'ring') {
          const t = 1 - p.life / p.maxLife;
          p.size = 16 + (p.maxSize - 16) * (1 - Math.pow(1 - t, 3));
        } else if (p.kind !== 'muzzle') {
          p.vy += p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        ft.y += ft.vy * dt;
        ft.vy *= 0.94;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    worldToScreen(wx, wy) {
      return {
        x: (wx - this.camX) * this.zoom + this.viewW / 2,
        y: (wy - this.camY) * this.zoom + this.viewH / 2,
      };
    }

    screenToWorld(sx, sy) {
      return {
        x: (sx - this.viewW / 2) / this.zoom + this.camX,
        y: (sy - this.viewH / 2) / this.zoom + this.camY,
      };
    }

    _findGroundShadow(px, py, platforms) {
      let bestY = null;
      for (const plat of platforms) {
        if (plat.kind === 'wall') continue;
        if (px >= plat.x + 4 && px <= plat.x + plat.w - 4 && plat.y >= py + 12) {
          if (bestY === null || plat.y < bestY) bestY = plat.y;
        }
      }
      return bestY;
    }

    render(snapshot, localPlayerId, targetZoom = 1.0, aimScreenPos = null, dt = 0.016) {
      const map = MAPS[snapshot.mapId] || MAPS.outpost;
      this.updateEffects(dt, map);
      const ctx = this.ctx;
      const w = this.viewW;
      const h = this.viewH;
      const nowSec = performance.now() / 1000;

      const localPlayer = snapshot.players.find((p) => p.id === localPlayerId) || snapshot.players[0];

      const baseFit = Math.max(0.62, Math.min(1.06, Math.min(w / 1180, h / 650)));
      const weaponZoom =
        localPlayer && WEAPONS[localPlayer.w] ? WEAPONS[localPlayer.w].zoomBonus : 1.0;
      const desiredZoom = baseFit / (targetZoom * weaponZoom);
      this.zoom += (desiredZoom - this.zoom) * Math.min(1, dt * 7);

      if (localPlayer) {
        const lookAhead = localPlayer.al ? 76 : 0;
        const tx = localPlayer.x + Math.cos(localPlayer.a) * lookAhead;
        const ty = localPlayer.y + Math.sin(localPlayer.a) * (lookAhead * 0.45);
        this.camX += (tx - this.camX) * Math.min(1, dt * 8.5);
        this.camY += (ty - this.camY) * Math.min(1, dt * 8.5);
      }

      const halfW = w / 2 / this.zoom;
      const halfH = h / 2 / this.zoom;
      if (map.width > halfW * 2) {
        this.camX = Math.max(halfW - 40, Math.min(map.width - halfW + 40, this.camX));
      } else {
        this.camX = map.width / 2;
      }
      if (map.height > halfH * 2) {
        this.camY = Math.max(halfH - 40, Math.min(map.height - halfH + 40, this.camY));
      } else {
        this.camY = map.height / 2;
      }

      const shakeX = (Math.random() - 0.5) * this.shakeMag * 2;
      const shakeY = (Math.random() - 0.5) * this.shakeMag * 2;

      // 1. Sky gradient background
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, map.skyTop);
      sky.addColorStop(1, map.skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sun / moon glow
      const sunX = w * 0.78 - this.camX * 0.03;
      const sunY = h * 0.22;
      const sunGrad = ctx.createRadialGradient(sunX, sunY, 14, sunX, sunY, 180);
      sunGrad.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
      sunGrad.addColorStop(0.24, 'rgba(255, 224, 155, 0.42)');
      sunGrad.addColorStop(1, 'rgba(255, 224, 155, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 180, 0, Math.PI * 2);
      ctx.fill();

      // Dusk stars for Sky Ruins
      if (map.theme === 'dusk') {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
        for (let i = 0; i < 28; i++) {
          const sx = ((i * 197 + 40) - this.camX * 0.05) % w;
          const sy = (i * 73) % (h * 0.45);
          const twinkle = 0.6 + 0.4 * Math.sin(nowSec * 2.5 + i);
          ctx.globalAlpha = twinkle;
          ctx.beginPath();
          ctx.arc(sx < 0 ? sx + w : sx, sy, i % 4 === 0 ? 2 : 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Soft layered parallax clouds
      for (const c of this.clouds) {
        const cx = ((c.x - this.camX * 0.14) % (w + 460)) - 180;
        const cy = c.y * (h / 720);
        const r = 28 * c.s;
        ctx.fillStyle = map.theme === 'sunset' ? 'rgba(255, 210, 175, 0.25)' : 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.arc(cx + r * 0.9, cy + 4, r * 0.78, 0, Math.PI * 2);
        ctx.arc(cx - r * 0.85, cy + 6, r * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Far mountain layer + distant atmospheric horizon haze
      this._drawMountains(ctx, w, h, this.camX * 0.16, map.mountainFar, 0.56, 130, 0.0023);
      if (map.horizonFog) {
        const fog = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.76);
        fog.addColorStop(0, 'rgba(0,0,0,0)');
        fog.addColorStop(1, map.horizonFog);
        ctx.fillStyle = fog;
        ctx.fillRect(0, h * 0.42, w, h * 0.34);
      }
      // Near mountain layer
      this._drawMountains(ctx, w, h, this.camX * 0.32, map.mountainNear, 0.69, 92, 0.0037);

      // 2. World Space
      ctx.save();
      ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-this.camX, -this.camY);

      // Background ambient motes (dust / embers / fireflies)
      ctx.fillStyle = map.ambientColor || 'rgba(255,255,255,0.35)';
      for (const m of this.ambientMotes) {
        const pulse = map.ambientType === 'firefly' ? 0.45 + 0.55 * Math.sin(m.phase * 1.6) : 0.75;
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Map props behind platforms/players
      for (const prop of map.props || []) {
        this._drawProp(ctx, prop, nowSec);
      }

      // Platforms with textures
      for (const plat of map.platforms) {
        this._drawPlatform(ctx, plat, map);
      }

      // Scorch marks from explosions
      for (const sm of this.scorchMarks) {
        const alpha = Math.min(0.5, (sm.life / sm.maxLife) * 0.55);
        const sg = ctx.createRadialGradient(sm.x, sm.y, 4, sm.x, sm.y, sm.r);
        sg.addColorStop(0, `rgba(15, 23, 42, ${alpha})`);
        sg.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pickups
      for (const pk of snapshot.pickups) {
        if (!pk.a) continue;
        this._drawPickup(ctx, pk, nowSec);
      }

      // Brass shell casings
      for (const cs of this.casings) {
        ctx.save();
        ctx.translate(cs.x, cs.y);
        ctx.rotate(cs.rot);
        ctx.globalAlpha = Math.min(1, cs.life);
        ctx.fillStyle = cs.color;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.8;
        ctx.fillRect(-cs.w / 2, -cs.h / 2, cs.w, cs.h);
        ctx.strokeRect(-cs.w / 2, -cs.h / 2, cs.w, cs.h);
        ctx.restore();
      }

      // Grenades
      for (const g of snapshot.grenades) {
        this._drawGrenade(ctx, g, nowSec);
      }

      // Players + ground drop shadows
      for (const p of snapshot.players) {
        if (!p.al) continue;
        const groundY = this._findGroundShadow(p.x, p.y, map.platforms);
        if (groundY !== null) {
          const distToGround = groundY - (p.y + 24);
          if (distToGround >= -4 && distToGround < 260) {
            const scale = Math.max(0.28, 1 - distToGround / 280);
            ctx.fillStyle = `rgba(10, 15, 28, ${0.34 * scale})`;
            ctx.beginPath();
            ctx.ellipse(p.x, groundY + 1, 18 * scale, 5 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Jetpack flames & rising smoke puffs
        if (p.jp && Math.random() < 0.82) {
          const backX = p.x - (Math.cos(p.a) >= 0 ? 12 : -12);
          this.particles.push({
            x: backX + (Math.random() - 0.5) * 6,
            y: p.y + 13,
            vx: -p.vx * 0.12 + (Math.random() - 0.5) * 38,
            vy: 130 + Math.random() * 90,
            size: 5 + Math.random() * 5,
            color: Math.random() < 0.35 ? '#e0f2fe' : Math.random() < 0.65 ? '#fde047' : '#f97316',
            life: 0.17,
            maxLife: 0.17,
            gravity: -40,
            kind: 'dot',
          });
          if (Math.random() < 0.35) {
            this.particles.push({
              x: backX,
              y: p.y + 20,
              vx: (Math.random() - 0.5) * 28,
              vy: 60 + Math.random() * 40,
              size: 7 + Math.random() * 6,
              color: 'rgba(203, 213, 225, 0.45)',
              life: 0.42,
              maxLife: 0.42,
              gravity: -30,
              kind: 'dot',
            });
          }
        }

        this._drawPlayer(ctx, p, p.id === localPlayerId, snapshot.mode, localPlayer ? localPlayer.t : 0, nowSec);
      }

      // Bullets / rockets with bloom tracer cores
      for (const b of snapshot.bullets) {
        if (b.ex) {
          const ang = Math.atan2(b.y - b.py, b.x - b.px);
          this.particles.push({
            x: b.x - Math.cos(ang) * 11,
            y: b.y - Math.sin(ang) * 11,
            vx: (Math.random() - 0.5) * 22,
            vy: (Math.random() - 0.5) * 22,
            size: 8,
            color: Math.random() < 0.35 ? '#fb923c' : 'rgba(226, 232, 240, 0.72)',
            life: 0.28,
            maxLife: 0.28,
            gravity: -22,
            kind: 'dot',
          });
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(ang);
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.fillRect(-11, -4.2, 22, 8.4);
          ctx.strokeRect(-11, -4.2, 22, 8.4);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(11, -4.2);
          ctx.lineTo(19, 0);
          ctx.lineTo(11, 4.2);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(-13, 0, 4.5 + Math.random() * 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          // Outer glow tracer
          ctx.strokeStyle = b.c || '#fde047';
          ctx.lineWidth = (b.w || 3) * 1.9;
          ctx.globalAlpha = 0.42;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(b.px, b.py);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          // Crisp white-hot core
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.4, (b.w || 3) * 0.65);
          ctx.beginPath();
          ctx.moveTo(b.px, b.py);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Particles
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        if (p.kind === 'ring') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 6 * alpha;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'muzzle') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.spread * 0.6);
          ctx.lineTo(p.len, 0);
          ctx.lineTo(0, p.spread * 0.6);
          ctx.lineTo(p.len * 0.25, 0);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(2, 0, p.spread * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Floating damage texts
      ctx.textAlign = 'center';
      ctx.font = '800 17px system-ui, -apple-system, sans-serif';
      for (const ft of this.floatingTexts) {
        const alpha = Math.max(0, ft.life / ft.maxLife);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      // 3. Screen-space subtle vignette + directional damage / low-HP pulse
      const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(10,15,28,0.34)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      const lowHpPulse = localPlayer && localPlayer.al && localPlayer.hp < 35 ? (0.16 + 0.14 * Math.sin(nowSec * 7)) : 0;
      const redIntensity = Math.max(this.damageVignette * 0.48, lowHpPulse);
      if (redIntensity > 0.02) {
        const dv = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
        dv.addColorStop(0, 'rgba(239, 68, 68, 0)');
        dv.addColorStop(1, `rgba(220, 38, 38, ${redIntensity})`);
        ctx.fillStyle = dv;
        ctx.fillRect(0, 0, w, h);
      }

      // 4. Custom desktop crosshair & hitmarker
      if (aimScreenPos) {
        this._drawCrosshair(ctx, aimScreenPos.x, aimScreenPos.y);
      }

      // 5. Minimap
      this._drawMinimap(ctx, snapshot, map, localPlayerId);
    }

    _drawMountains(ctx, w, h, scrollX, color, yBaseFrac, amp, freq) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 40; x += 40) {
        const wx = x + scrollX;
        const ridge =
          Math.sin(wx * freq) * amp * 0.55 +
          Math.sin(wx * freq * 2.1 + 1.3) * amp * 0.28 +
          Math.cos(wx * freq * 0.55) * amp * 0.2;
        ctx.lineTo(x, h * yBaseFrac - Math.abs(ridge));
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    _drawProp(ctx, prop, nowSec) {
      ctx.save();
      ctx.translate(prop.x, prop.y);
      if (prop.kind === 'pine') {
        ctx.fillStyle = '#5b3a29';
        ctx.fillRect(-7, -38, 14, 38);
        ctx.fillStyle = '#2d6a4f';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.4;
        for (let i = 0; i < 3; i++) {
          const y = -28 - i * 24;
          const bw = 42 - i * 8;
          ctx.beginPath();
          ctx.moveTo(-bw, y);
          ctx.lineTo(0, y - 44);
          ctx.lineTo(bw, y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (prop.kind === 'bush') {
        ctx.fillStyle = '#40916c';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.arc(-18, -10, 16, 0, Math.PI * 2);
        ctx.arc(0, -18, 20, 0, Math.PI * 2);
        ctx.arc(20, -10, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (prop.kind === 'sandbag') {
        ctx.fillStyle = '#c2a679';
        ctx.strokeStyle = '#3e3222';
        ctx.lineWidth = 2.2;
        for (let row = 0; row < 2; row++) {
          for (let col = 0; col < 3 - row; col++) {
            const x = col * 24 + row * 12;
            const y = -10 - row * 12;
            ctx.beginPath();
            ctx.roundRect(x, y, 26, 12, 5);
            ctx.fill();
            ctx.stroke();
          }
        }
      } else if (prop.kind === 'flag') {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -76);
        ctx.stroke();
        const wave = Math.sin(nowSec * 5.2 + prop.x * 0.01) * 5;
        ctx.fillStyle = prop.color || '#3b82f6';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(2, -74);
        ctx.quadraticCurveTo(22, -74 + wave, 44, -66 - wave * 0.6);
        ctx.lineTo(38, -55);
        ctx.lineTo(44, -44 + wave * 0.6);
        ctx.quadraticCurveTo(22, -48 - wave, 2, -46);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (prop.kind === 'tower') {
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-4, -96);
        ctx.lineTo(4, -96);
        ctx.lineTo(16, 0);
        ctx.moveTo(-12, -32);
        ctx.lineTo(12, -32);
        ctx.moveTo(-9, -62);
        ctx.lineTo(9, -62);
        ctx.stroke();
        const blink = Math.sin(nowSec * 4.5 + prop.x) > 0.2;
        if (blink) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
          ctx.beginPath();
          ctx.arc(0, -100, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(0, -100, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (prop.kind === 'lamp') {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -34);
        ctx.stroke();
        const glow = ctx.createRadialGradient(0, -36, 3, 0, -36, 48);
        glow.addColorStop(0, 'rgba(254, 240, 138, 0.7)');
        glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, -36, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, -36, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (prop.kind === 'barrel') {
        ctx.fillStyle = '#b91c1c';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-12, -32, 24, 32, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-11, -21, 22, 8);
      } else if (prop.kind === 'rock') {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(-14, -18);
        ctx.lineTo(4, -22);
        ctx.lineTo(20, -10);
        ctx.lineTo(24, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (prop.kind === 'vine') {
        const sway = Math.sin(nowSec * 2.2 + prop.x * 0.05) * 6;
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(sway, 34, sway * 1.4, 72);
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        for (let i = 1; i <= 4; i++) {
          ctx.beginPath();
          ctx.ellipse(sway * (i * 0.3), i * 16, 6, 3, 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    _drawPlatform(ctx, plat, map) {
      if (plat.kind === 'wall') return;
      ctx.save();
      if (plat.kind === 'ground') {
        ctx.fillStyle = map.groundFill;
        ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
        // Subtle strata stripes
        ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
        ctx.fillRect(plat.x, plat.y + 42, plat.w, 18);
        ctx.fillRect(plat.x, plat.y + 84, plat.w, 22);
        // Top grass/crust
        ctx.fillStyle = map.groundTop;
        ctx.fillRect(plat.x, plat.y, plat.w, 16);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(plat.x, plat.y, plat.w, 4);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
      } else if (plat.kind === 'steel') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
        ctx.fillStyle = map.platformEdge;
        ctx.fillRect(plat.x, plat.y, plat.w, 5);
        ctx.save();
        ctx.beginPath();
        ctx.rect(plat.x, plat.y, plat.w, plat.h);
        ctx.clip();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        if (plat.w >= plat.h) {
          for (let x = plat.x; x < plat.x + plat.w; x += 28) {
            ctx.beginPath();
            ctx.moveTo(x, plat.y + 5);
            ctx.lineTo(x + 14, plat.y + plat.h);
            ctx.lineTo(x + 28, plat.y + 5);
            ctx.stroke();
          }
        } else {
          for (let y = plat.y; y < plat.y + plat.h; y += 28) {
            ctx.beginPath();
            ctx.moveTo(plat.x, y);
            ctx.lineTo(plat.x + plat.w, y + 14);
            ctx.lineTo(plat.x, y + 28);
            ctx.stroke();
          }
        }
        ctx.restore();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
      } else if (plat.kind === 'crate') {
        ctx.fillStyle = '#9c6644';
        ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
        ctx.strokeStyle = '#582f0e';
        ctx.lineWidth = 4;
        ctx.strokeRect(plat.x + 3, plat.y + 3, plat.w - 6, plat.h - 6);
        ctx.beginPath();
        ctx.moveTo(plat.x + 5, plat.y + 5);
        ctx.lineTo(plat.x + plat.w - 5, plat.y + plat.h - 5);
        ctx.moveTo(plat.x + plat.w - 5, plat.y + 5);
        ctx.lineTo(plat.x + 5, plat.y + plat.h - 5);
        ctx.stroke();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
      } else {
        // Textured concrete bunker with panel seams & rivets
        ctx.fillStyle = map.platformFill;
        ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
        ctx.fillStyle = map.platformEdge;
        ctx.fillRect(plat.x, plat.y, plat.w, 6);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 1.5;
        for (let x = plat.x + 64; x < plat.x + plat.w - 16; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, plat.y + 6);
          ctx.lineTo(x, plat.y + plat.h);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.fillRect(plat.x + 6, plat.y + 12, 4, 4);
        ctx.fillRect(plat.x + plat.w - 10, plat.y + 12, 4, 4);
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
      }
      ctx.restore();
    }

    _drawPickup(ctx, pk, nowSec) {
      const bob = Math.sin(nowSec * 3.8 + pk.id) * 5;
      ctx.save();
      ctx.translate(pk.x, pk.y - 12 + bob);

      const auraColor =
        pk.t === 'medkit'
          ? 'rgba(34, 197, 94, 0.3)'
          : pk.t === 'grenades'
          ? 'rgba(249, 115, 22, 0.3)'
          : 'rgba(250, 204, 21, 0.28)';
      ctx.fillStyle = auraColor;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      if (pk.t === 'medkit') {
        ctx.fillStyle = '#f8fafc';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-14, -12, 28, 24, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-3.5, -8, 7, 16);
        ctx.fillRect(-8, -3.5, 16, 7);
      } else if (pk.t === 'grenades') {
        ctx.fillStyle = '#4d7c0f';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 2, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-4, -13, 8, 6);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-19, -11, 38, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = (WEAPONS[pk.t] && WEAPONS[pk.t].shortName) || pk.t.toUpperCase();
        ctx.fillText(label, 0, 0.5);
      }
      ctx.restore();
    }

    _drawGrenade(ctx, g, nowSec) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.r);
      ctx.fillStyle = '#3f6212';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-3, -10, 6, 4);
      if (Math.sin(nowSec * (g.f < 0.7 ? 32 : 14)) > 0) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath();
        ctx.arc(0, -1, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(0, -1, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawPlayer(ctx, p, isLocal, mode, localTeam, nowSec) {
      const palette =
        mode === 'tdm'
          ? p.t === 0
            ? PLAYER_COLORS[0]
            : PLAYER_COLORS[1]
          : PLAYER_COLORS[p.c % PLAYER_COLORS.length];
      const facing = Math.cos(p.a) >= 0 ? 1 : -1;
      const lean = Math.max(-0.22, Math.min(0.22, p.vx / 1300));

      ctx.save();
      ctx.translate(p.x, p.y);

      // Spawn protection shield bubble
      if (p.sp > 0) {
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.42 + 0.35 * Math.sin(nowSec * 18)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 33, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Lean body dynamically with velocity
      ctx.save();
      ctx.rotate(lean);

      // Flowing headband tail / scarf behind helmet
      const wave = Math.sin(nowSec * 11 + p.x * 0.03) * 4;
      const tailDir = -facing;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailDir * 10, -21);
      ctx.quadraticCurveTo(tailDir * 22 - p.vx * 0.025, -18 + wave, tailDir * 30 - p.vx * 0.04, -12 - wave * 0.6);
      ctx.stroke();

      // Articulated legs with boots
      const stride = p.gr ? Math.sin(p.wc) * 8 : 4;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-5, 10);
      ctx.lineTo(-5 + stride, 24);
      ctx.moveTo(5, 10);
      ctx.lineTo(5 - stride, 24);
      ctx.stroke();
      ctx.strokeStyle = palette.body;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-5, 11);
      ctx.lineTo(-5 + stride * 0.5, 18);
      ctx.moveTo(5, 11);
      ctx.lineTo(5 - stride * 0.5, 18);
      ctx.stroke();

      // Detailed Jetpack with glowing fuel bar
      ctx.save();
      ctx.scale(facing, 1);
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-21, -11, 13, 23, 4);
      ctx.fill();
      ctx.stroke();
      const fuelFrac = Math.max(0, Math.min(1, p.f / 100));
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-17.5, -7, 4, 14);
      ctx.fillStyle = fuelFrac > 0.35 ? '#facc15' : '#ef4444';
      ctx.fillRect(-17.5, 7 - 14 * fuelFrac, 4, 14 * fuelFrac);
      if (p.jp) {
        const flameH = 16 + Math.random() * 14;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(-19, 12);
        ctx.lineTo(-14.5, 12 + flameH);
        ctx.lineTo(-10, 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.moveTo(-17, 12);
        ctx.lineTo(-14.5, 12 + flameH * 0.55);
        ctx.lineTo(-12, 12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Torso tactical armor + chest highlight
      ctx.fillStyle = p.df > 0.2 ? '#ffffff' : palette.body;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-13.5, -10, 27, 24, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(-10, -5, 20, 8);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(-12, 6, 24, 4);

      // Head / helmet with rim highlight
      ctx.fillStyle = p.df > 0.2 ? '#fecaca' : palette.body;
      ctx.beginPath();
      ctx.arc(0, -18, 13.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.beginPath();
      ctx.arc(-4, -24, 5, 0, Math.PI * 2);
      ctx.fill();

      // Headband
      ctx.fillStyle = palette.accent;
      ctx.fillRect(-13.5, -24.5, 27, 4.5);

      // Glossy Visor with reflection glint
      ctx.fillStyle = palette.visor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(facing > 0 ? 1 : -12, -21, 11, 7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(facing > 0 ? 3 : -10, -19.5, 4, 2);

      ctx.restore(); // end lean

      // Sniper laser sight
      if (p.w === 'sniper' && !p.rl) {
        ctx.save();
        ctx.translate(0, -5);
        ctx.rotate(p.a);
        ctx.strokeStyle = isLocal ? 'rgba(56, 189, 248, 0.48)' : 'rgba(239, 68, 68, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(40, 0);
        ctx.lineTo(420, 0);
        ctx.stroke();
        ctx.restore();
      }

      // Aiming arm + distinct weapon model
      ctx.save();
      ctx.translate(0, -5);
      ctx.rotate(p.a);
      if (facing < 0) ctx.scale(1, -1);
      const kick = p.rk || 0;
      ctx.translate(-kick * 0.85, 0);
      this._drawWeapon(ctx, p.w);
      ctx.restore();

      // Melee slash arc
      if (p.ma > 0) {
        ctx.save();
        ctx.rotate(p.a);
        ctx.strokeStyle = `rgba(255, 255, 255, ${p.ma * 4})`;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(10, -4, 34, -0.9, 0.9);
        ctx.stroke();
        ctx.restore();
      }

      // Overhead Name & HP bar
      const barW = 44;
      const barY = -46;
      const isAlly = mode === 'tdm' && p.t === localTeam && !isLocal;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(-barW / 2, barY, barW, 6.5);
      const hpFrac = Math.max(0, Math.min(1, p.hp / 100));
      ctx.fillStyle = isLocal ? '#22c55e' : isAlly ? '#38bdf8' : hpFrac > 0.45 ? '#facc15' : '#ef4444';
      ctx.fillRect(-barW / 2 + 1, barY + 1, (barW - 2) * hpFrac, 4.5);

      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(15,23,42,0.88)';
      ctx.lineWidth = 3;
      ctx.strokeText(p.name, 0, barY - 4);
      ctx.fillStyle = isLocal ? '#fef08a' : isAlly ? '#bae6fd' : '#f8fafc';
      ctx.fillText(p.name, 0, barY - 4);

      // Compact reload indicator under local player
      if (isLocal && p.rl) {
        ctx.fillStyle = 'rgba(15,23,42,0.75)';
        ctx.beginPath();
        ctx.roundRect(-22, 30, 44, 12, 4);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.font = '800 8px system-ui, sans-serif';
        ctx.fillText('RELOAD', 0, 39);
      }

      ctx.restore();
    }

    _drawWeapon(ctx, weaponId) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      if (weaponId === 'rpg') {
        ctx.fillStyle = '#3f6212';
        ctx.fillRect(-12, -5.5, 42, 11);
        ctx.strokeRect(-12, -5.5, 42, 11);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(26, -6.5, 8, 13);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-2, 4, 6, 8);
      } else if (weaponId === 'sniper') {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(-8, -3, 46, 6);
        ctx.strokeRect(-8, -3, 46, 6);
        ctx.fillStyle = '#475569';
        ctx.fillRect(2, -8, 16, 5);
        ctx.strokeRect(2, -8, 16, 5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(16, -7, 3, 3);
      } else if (weaponId === 'shotgun') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(-5, -4, 32, 7.5);
        ctx.strokeRect(-5, -4, 32, 7.5);
        ctx.fillStyle = '#92400e';
        ctx.fillRect(-9, -2.5, 10, 6);
        ctx.fillRect(10, 3, 9, 4);
      } else if (weaponId === 'smg') {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-3, -3.5, 24, 7);
        ctx.strokeRect(-3, -3.5, 24, 7);
        ctx.fillRect(6, 3.5, 4.5, 9);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(20, -2, 6, 4);
      } else if (weaponId === 'pistol') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(1, -3, 16, 5.5);
        ctx.strokeRect(1, -3, 16, 5.5);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(1, 2, 5, 6);
      } else {
        // M4 Carbine
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-6, -3.5, 34, 7);
        ctx.strokeRect(-6, -3.5, 34, 7);
        ctx.fillStyle = '#475569';
        ctx.fillRect(10, 3.5, 5, 8);
        ctx.fillRect(2, -6.5, 12, 3);
      }
    }

    _drawCrosshair(ctx, x, y) {
      ctx.save();
      ctx.translate(x, y);
      const r = 10;
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.moveTo(-r - 5, 0);
      ctx.lineTo(-r + 4, 0);
      ctx.moveTo(r - 4, 0);
      ctx.lineTo(r + 5, 0);
      ctx.moveTo(0, -r - 5);
      ctx.lineTo(0, -r + 4);
      ctx.moveTo(0, r - 4);
      ctx.lineTo(0, r + 5);
      ctx.stroke();

      if (this.hitMarkerTimer > 0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-8, -8);
        ctx.lineTo(-2, -2);
        ctx.moveTo(8, -8);
        ctx.lineTo(2, -2);
        ctx.moveTo(-8, 8);
        ctx.lineTo(-2, 2);
        ctx.moveTo(8, 8);
        ctx.lineTo(2, 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawMinimap(ctx, snapshot, map, localPlayerId) {
      const mw = this.viewW < 640 ? 116 : 156;
      const mh = Math.round((mw * map.height) / map.width);
      const mx = this.viewW - mw - 14;
      const my = 62;
      const sx = mw / map.width;
      const sy = mh / map.height;

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(mx, my, mw, mh, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      for (const plat of map.platforms) {
        if (plat.kind === 'wall') continue;
        ctx.fillRect(mx + plat.x * sx, my + plat.y * sy, Math.max(2, plat.w * sx), Math.max(2, plat.h * sy));
      }

      const localPlayer = snapshot.players.find((p) => p.id === localPlayerId);
      for (const p of snapshot.players) {
        if (!p.al) continue;
        const isSelf = p.id === localPlayerId;
        const isAlly = snapshot.mode === 'tdm' && localPlayer && p.t === localPlayer.t;
        ctx.fillStyle = isSelf ? '#22c55e' : isAlly ? '#38bdf8' : '#ef4444';
        ctx.beginPath();
        ctx.arc(mx + p.x * sx, my + p.y * sy, isSelf ? 3.8 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  window.GameRenderer = GameRenderer;
})();
