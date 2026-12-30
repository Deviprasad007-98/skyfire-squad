use std::collections::HashMap;
use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::constants::*;

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInput {
    #[serde(default)]
    pub move_x: f32,
    #[serde(default)]
    pub move_y: f32,
    #[serde(default)]
    pub jump: bool,
    #[serde(default)]
    pub aim_angle: f32,
    #[serde(default)]
    pub shoot: bool,
    #[serde(default)]
    pub grenade: bool,
    #[serde(default)]
    pub melee: bool,
    #[serde(default)]
    pub reload: bool,
    #[serde(default)]
    pub switch_weapon: bool,
    #[serde(default = "neg_one")]
    pub select_slot: i8,
}

fn neg_one() -> i8 {
    -1
}

#[derive(Clone, Debug)]
pub struct WeaponSlot {
    pub id: String,
    pub ammo: u16,
    pub reloading: bool,
    pub reload_timer: f32,
}

impl WeaponSlot {
    pub fn new(id: &str) -> Self {
        let def = weapon_def(id);
        Self {
            id: def.id.to_string(),
            ammo: def.mag_size,
            reloading: false,
            reload_timer: 0.0,
        }
    }
}

#[derive(Clone, Debug)]
pub struct BotState {
    pub think_timer: f32,
    pub strafe_timer: f32,
    pub jet_timer: f32,
    pub move_dir: f32,
}

#[derive(Clone, Debug)]
pub struct Player {
    pub id: String,
    pub name: String,
    pub color_index: usize,
    pub team: u8,
    pub is_bot: bool,
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub aim_angle: f32,
    pub hp: f32,
    pub fuel: f32,
    pub alive: bool,
    pub grounded: bool,
    pub jetpacking: bool,
    pub respawn_timer: f32,
    pub spawn_protect: f32,
    pub last_damage_time: f32,
    pub fire_cooldown: f32,
    pub melee_cooldown: f32,
    pub melee_anim: f32,
    pub grenade_cooldown: f32,
    pub grenades: u8,
    pub slots: [WeaponSlot; 2],
    pub active_slot: usize,
    pub kills: u32,
    pub deaths: u32,
    pub walk_cycle: f32,
    pub recoil_kick: f32,
    pub damage_flash: f32,
    pub input: PlayerInput,
    pub ai: Option<BotState>,
}

#[derive(Clone, Debug)]
pub struct Bullet {
    pub id: u64,
    pub owner_id: String,
    pub team: u8,
    pub weapon_id: String,
    pub x: f32,
    pub y: f32,
    pub prev_x: f32,
    pub prev_y: f32,
    pub vx: f32,
    pub vy: f32,
    pub damage: f32,
    pub dist_left: f32,
    pub color: &'static str,
    pub tracer_width: f32,
    pub explosive: bool,
    pub blast_radius: f32,
}

#[derive(Clone, Debug)]
pub struct Grenade {
    pub id: u64,
    pub owner_id: String,
    pub team: u8,
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub fuse: f32,
    pub rotation: f32,
}

#[derive(Clone, Debug)]
pub struct Pickup {
    pub id: usize,
    pub x: f32,
    pub y: f32,
    pub kind: &'static str,
    pub active: bool,
    pub respawn_timer: f32,
}

#[derive(Clone, Debug, Serialize)]
pub struct KillFeedEntry {
    pub killer: String,
    pub victim: String,
    pub cause: String,
    #[serde(rename = "killerTeam")]
    pub killer_team: i8,
    #[serde(rename = "victimTeam")]
    pub victim_team: u8,
    pub timer: f32,
}

pub struct GameSimulation {
    pub map: MapDef,
    pub mode: String, // "ffa" | "tdm"
    pub duration_sec: f32,
    pub target_kills: u32,
    pub bot_count: usize,
    pub phase: String, // "lobby" | "playing" | "ended"
    pub time_left: f32,
    pub tick_count: u64,
    pub next_entity_id: u64,
    pub players: HashMap<String, Player>,
    pub bullets: Vec<Bullet>,
    pub grenades: Vec<Grenade>,
    pub pickups: Vec<Pickup>,
    pub kill_feed: Vec<KillFeedEntry>,
    pub events: Vec<Value>,
    pub team_scores: [u32; 2],
    pub winner: Option<String>,
}

fn line_intersects_rect(x1: f32, y1: f32, x2: f32, y2: f32, r: &Platform) -> bool {
    let (mut t0, mut t1) = (0.0_f32, 1.0_f32);
    let dx = x2 - x1;
    let dy = y2 - y1;
    let checks = [
        (-dx, x1 - r.x),
        (dx, r.x + r.w - x1),
        (-dy, y1 - r.y),
        (dy, r.y + r.h - y1),
    ];
    for (p, q) in checks {
        if p.abs() < 1e-6 {
            if q < 0.0 {
                return false;
            }
        } else {
            let t = q / p;
            if p < 0.0 {
                if t > t1 { return false; }
                if t > t0 { t0 = t; }
            } else {
                if t < t0 { return false; }
                if t < t1 { t1 = t; }
            }
        }
    }
    t0 <= t1
}

fn line_intersects_circle(x1: f32, y1: f32, x2: f32, y2: f32, cx: f32, cy: f32, cr: f32) -> bool {
    let dx = x2 - x1;
    let dy = y2 - y1;
    let len_sq = dx * dx + dy * dy;
    let t = if len_sq > 1e-6 {
        (((cx - x1) * dx + (cy - y1) * dy) / len_sq).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let px = x1 + t * dx;
    let py = y1 + t * dy;
    (px - cx).powi(2) + (py - cy).powi(2) <= cr * cr
}

impl GameSimulation {
    pub fn new(map_id: &str, mode: &str, duration_sec: f32, bot_count: usize) -> Self {
        let map = load_map(map_id);
        let pickups = map
            .pickups
            .iter()
            .enumerate()
            .map(|(i, p)| Pickup {
                id: i + 1,
                x: p.x,
                y: p.y,
                kind: p.kind,
                active: true,
                respawn_timer: 0.0,
            })
            .collect();
        let mode_norm = if mode == "tdm" { "tdm" } else { "ffa" }.to_string();
        let target_kills = if mode_norm == "tdm" { 25 } else { 15 };
        Self {
            map,
            mode: mode_norm,
            duration_sec: duration_sec.clamp(60.0, 600.0),
            target_kills,
            bot_count: bot_count.min(7),
            phase: "lobby".to_string(),
            time_left: duration_sec.clamp(60.0, 600.0),
            tick_count: 0,
            next_entity_id: 1,
            players: HashMap::new(),
            bullets: Vec::new(),
            grenades: Vec::new(),
            pickups,
            kill_feed: Vec::new(),
            events: Vec::new(),
            team_scores: [0, 0],
            winner: None,
        }
    }

    pub fn configure(&mut self, map_id: Option<&str>, mode: Option<&str>, duration_sec: Option<f32>, bot_count: Option<usize>) {
        if let Some(m) = map_id {
            self.map = load_map(m);
            self.reset_pickups();
        }
        if let Some(md) = mode {
            self.mode = if md == "tdm" { "tdm" } else { "ffa" }.to_string();
            self.target_kills = if self.mode == "tdm" { 25 } else { 15 };
        }
        if let Some(d) = duration_sec {
            self.duration_sec = d.clamp(60.0, 600.0);
        }
        if let Some(b) = bot_count {
            self.bot_count = b.min(7);
        }
    }

    fn reset_pickups(&mut self) {
        self.pickups = self
            .map
            .pickups
            .iter()
            .enumerate()
            .map(|(i, p)| Pickup {
                id: i + 1,
                x: p.x,
                y: p.y,
                kind: p.kind,
                active: true,
                respawn_timer: 0.0,
            })
            .collect();
    }

    fn pick_team(&self) -> u8 {
        if self.mode != "tdm" {
            return 0;
        }
        let t0 = self.players.values().filter(|p| p.team == 0).count();
        let t1 = self.players.values().filter(|p| p.team == 1).count();
        if t0 <= t1 { 0 } else { 1 }
    }

    fn pick_spawn(&self, player_id: &str, team: u8) -> (f32, f32) {
        let mut rng = rand::thread_rng();
        let candidates: Vec<&Spawn> = if self.mode == "tdm" {
            let team_s: Vec<&Spawn> = self.map.spawns.iter().filter(|s| s.team == team).collect();
            if team_s.is_empty() { self.map.spawns.iter().collect() } else { team_s }
        } else {
            self.map.spawns.iter().collect()
        };

        let mut best = candidates[0];
        let mut best_score = f32::NEG_INFINITY;
        for s in candidates {
            let mut min_dist = 9999.0_f32;
            for other in self.players.values() {
                if other.id == player_id || !other.alive { continue; }
                if self.mode == "tdm" && other.team == team { continue; }
                let d = (s.x - other.x).hypot(s.y - other.y);
                if d < min_dist { min_dist = d; }
            }
            let score = min_dist + rng.gen_range(0.0..140.0);
            if score > best_score {
                best_score = score;
                best = s;
            }
        }
        (best.x, best.y)
    }

    pub fn add_player(&mut self, id: String, name: String, color_index: usize, is_bot: bool) {
        if self.players.contains_key(&id) {
            return;
        }
        let team = self.pick_team();
        let (x, y) = self.pick_spawn(&id, team);
        let safe_name: String = name.trim().chars().take(14).collect();
        let player = Player {
            id: id.clone(),
            name: if safe_name.is_empty() { "Soldier".to_string() } else { safe_name },
            color_index: color_index % 8,
            team,
            is_bot,
            x,
            y,
            vx: 0.0,
            vy: 0.0,
            aim_angle: if team == 1 { std::f32::consts::PI } else { 0.0 },
            hp: PLAYER_MAX_HP,
            fuel: JETPACK_MAX,
            alive: true,
            grounded: false,
            jetpacking: false,
            respawn_timer: 0.0,
            spawn_protect: SPAWN_PROTECT_TIME,
            last_damage_time: -10.0,
            fire_cooldown: 0.0,
            melee_cooldown: 0.0,
            melee_anim: 0.0,
            grenade_cooldown: 0.0,
            grenades: START_GRENADES,
            slots: [WeaponSlot::new("rifle"), WeaponSlot::new("pistol")],
            active_slot: 0,
            kills: 0,
            deaths: 0,
            walk_cycle: 0.0,
            recoil_kick: 0.0,
            damage_flash: 0.0,
            input: PlayerInput::default(),
            ai: if is_bot {
                Some(BotState {
                    think_timer: 0.0,
                    strafe_timer: 0.0,
                    jet_timer: 0.0,
                    move_dir: if rand::random() { 1.0 } else { -1.0 },
                })
            } else {
                None
            },
        };
        self.players.insert(id, player);
    }

    pub fn remove_player(&mut self, id: &str) {
        self.players.remove(id);
    }

    pub fn sync_bots(&mut self) {
        let bot_ids: Vec<String> = self
            .players
            .values()
            .filter(|p| p.is_bot)
            .map(|p| p.id.clone())
            .collect();
        if bot_ids.len() > self.bot_count {
            for id in bot_ids.iter().skip(self.bot_count) {
                self.players.remove(id);
            }
        } else if bot_ids.len() < self.bot_count {
            for i in bot_ids.len()..self.bot_count {
                let id = format!("bot_{}", self.next_entity_id);
                self.next_entity_id += 1;
                let name = format!("{} [AI]", BOT_NAMES[i % BOT_NAMES.len()]);
                self.add_player(id, name, (i + 1) % 8, true);
            }
        }
    }

    pub fn start_match(&mut self) {
        self.phase = "playing".to_string();
        self.time_left = self.duration_sec;
        self.bullets.clear();
        self.grenades.clear();
        self.kill_feed.clear();
        self.events.clear();
        self.team_scores = [0, 0];
        self.winner = None;
        self.reset_pickups();
        self.sync_bots();

        let ids: Vec<String> = self.players.keys().cloned().collect();
        for (idx, id) in ids.iter().enumerate() {
            let team = if self.mode == "tdm" { (idx % 2) as u8 } else { 0 };
            let (sx, sy) = self.pick_spawn(id, team);
            if let Some(p) = self.players.get_mut(id) {
                p.team = team;
                p.x = sx;
                p.y = sy;
                p.vx = 0.0;
                p.vy = 0.0;
                p.hp = PLAYER_MAX_HP;
                p.fuel = JETPACK_MAX;
                p.alive = true;
                p.respawn_timer = 0.0;
                p.spawn_protect = SPAWN_PROTECT_TIME;
                p.grenades = START_GRENADES;
                p.kills = 0;
                p.deaths = 0;
                p.slots = [WeaponSlot::new("rifle"), WeaponSlot::new("pistol")];
                p.active_slot = 0;
            }
        }
        self.events.push(json!({ "type": "match_start", "mapId": self.map.id, "mode": self.mode }));
    }

    pub fn set_input(&mut self, id: &str, inp: PlayerInput) {
        if let Some(p) = self.players.get_mut(id) {
            if p.is_bot {
                return;
            }
            p.input.move_x = inp.move_x.clamp(-1.0, 1.0);
            p.input.move_y = inp.move_y.clamp(-1.0, 1.0);
            p.input.jump = inp.jump;
            if inp.aim_angle.is_finite() {
                p.input.aim_angle = inp.aim_angle;
            }
            p.input.shoot = inp.shoot;
            if inp.grenade { p.input.grenade = true; }
            if inp.melee { p.input.melee = true; }
            if inp.reload { p.input.reload = true; }
            if inp.switch_weapon { p.input.switch_weapon = true; }
            if inp.select_slot == 0 || inp.select_slot == 1 {
                p.input.select_slot = inp.select_slot;
            }
        }
    }

    fn has_los(&self, x1: f32, y1: f32, x2: f32, y2: f32) -> bool {
        !self.map.platforms.iter().any(|r| line_intersects_rect(x1, y1, x2, y2, r))
    }

    pub fn step(&mut self, dt: f32) {
        if self.phase != "playing" {
            return;
        }
        self.tick_count += 1;
        let sim_time = self.tick_count as f32 * dt;
        self.time_left = (self.time_left - dt).max(0.0);
        if self.time_left <= 0.0 {
            self.end_match();
            return;
        }

        for pk in &mut self.pickups {
            if !pk.active {
                pk.respawn_timer -= dt;
                if pk.respawn_timer <= 0.0 {
                    pk.active = true;
                }
            }
        }

        let ids: Vec<String> = self.players.keys().cloned().collect();
        for id in &ids {
            let alive = self.players.get(id).map(|p| p.alive).unwrap_or(false);
            if !alive {
                let should_respawn = if let Some(p) = self.players.get_mut(id) {
                    p.respawn_timer -= dt;
                    p.respawn_timer <= 0.0
                } else {
                    false
                };
                if should_respawn {
                    let team = self.players.get(id).map(|p| p.team).unwrap_or(0);
                    let (sx, sy) = self.pick_spawn(id, team);
                    if let Some(p) = self.players.get_mut(id) {
                        p.x = sx;
                        p.y = sy;
                        p.vx = 0.0;
                        p.vy = 0.0;
                        p.hp = PLAYER_MAX_HP;
                        p.fuel = JETPACK_MAX;
                        p.alive = true;
                        p.spawn_protect = SPAWN_PROTECT_TIME;
                        p.grenades = START_GRENADES;
                        for s in &mut p.slots {
                            s.ammo = weapon_def(&s.id).mag_size;
                            s.reloading = false;
                            s.reload_timer = 0.0;
                        }
                    }
                }
                continue;
            }
            self.update_bot_ai(id, dt);
            self.update_player(id, dt, sim_time);
        }

        self.update_bullets(dt, sim_time);
        self.update_grenades(dt, sim_time);

        self.kill_feed.retain_mut(|k| {
            k.timer -= dt;
            k.timer > 0.0
        });
        if self.kill_feed.len() > 5 {
            let drop_n = self.kill_feed.len() - 5;
            self.kill_feed.drain(0..drop_n);
        }
    }

    fn update_bot_ai(&mut self, id: &str, dt: f32) {
        let Some(bot_snap) = self.players.get(id).filter(|p| p.is_bot).map(|p| (p.x, p.y, p.team, p.fuel, p.grenades, p.grenade_cooldown, p.melee_cooldown)) else {
            return;
        };
        let (bx, by, bteam, bfuel, bgren, bgcd, bmcd) = bot_snap;

        let mut nearest: Option<(f32, f32, f32, bool)> = None;
        for other in self.players.values() {
            if other.id == id || !other.alive { continue; }
            if self.mode == "tdm" && other.team == bteam { continue; }
            let d = (bx - other.x).hypot(by - other.y);
            let los = self.has_los(bx, by - 6.0, other.x, other.y - 6.0);
            if nearest.map(|n| d < n.0 && (los || !n.3)).unwrap_or(true) {
                nearest = Some((d, other.x - bx, other.y - by, los));
            }
        }

        let mut rng = rand::thread_rng();
        let map_w = self.map.width;
        let map_h = self.map.height;
        if let Some(bot) = self.players.get_mut(id) {
            if let Some(ai) = bot.ai.as_mut() {
                ai.think_timer -= dt;
                ai.strafe_timer -= dt;
                ai.jet_timer = (ai.jet_timer - dt).max(0.0);
                bot.input.shoot = false;
                bot.input.grenade = false;
                bot.input.melee = false;
                bot.input.reload = false;

                if let Some((d, dx, dy, los)) = nearest {
                    bot.input.aim_angle = dy.atan2(dx) + if los { rng.gen_range(-0.08..0.08) } else { 0.0 };
                    if los && d < 850.0 {
                        bot.input.shoot = true;
                        if d < 62.0 && bmcd <= 0.0 { bot.input.melee = true; }
                        if d > 210.0 && d < 540.0 && bgren > 0 && bgcd <= 0.0 && rng.gen_bool(0.008) {
                            bot.input.grenade = true;
                        }
                    }
                    if ai.strafe_timer <= 0.0 {
                        ai.strafe_timer = rng.gen_range(0.7..1.8);
                        ai.move_dir = if d > 340.0 { dx.signum() } else if d < 150.0 { -dx.signum() } else if rng.gen() { 1.0 } else { -1.0 };
                    }
                    if dy < -80.0 && bfuel > 25.0 {
                        ai.jet_timer = rng.gen_range(0.35..0.75);
                    } else if (!los && bfuel > 35.0 && rng.gen_bool(0.03)) || (by > map_h - 260.0 && bfuel > 30.0 && rng.gen_bool(0.025)) {
                        ai.jet_timer = rng.gen_range(0.4..0.85);
                    }
                } else if ai.think_timer <= 0.0 {
                    ai.think_timer = rng.gen_range(1.2..2.5);
                    ai.move_dir = if rng.gen() { 1.0 } else { -1.0 };
                }

                if bx < 180.0 { ai.move_dir = 1.0; }
                if bx > map_w - 180.0 { ai.move_dir = -1.0; }
                bot.input.move_x = ai.move_dir;
                bot.input.jump = ai.jet_timer > 0.0 && bfuel > 10.0;
                if bot.slots[bot.active_slot].ammo == 0 && !bot.slots[bot.active_slot].reloading {
                    bot.input.reload = true;
                }
            }
        }
    }

    fn update_player(&mut self, id: &str, dt: f32, sim_time: f32) {
        let mut fire_now: Option<(f32, f32, f32, WeaponDef)> = None;
        let mut melee_now: Option<(f32, f32, f32)> = None;
        let mut grenade_now: Option<(f32, f32, f32, f32, f32, u8)> = None;

        if let Some(p) = self.players.get_mut(id) {
            p.spawn_protect = (p.spawn_protect - dt).max(0.0);
            p.fire_cooldown = (p.fire_cooldown - dt).max(0.0);
            p.melee_cooldown = (p.melee_cooldown - dt).max(0.0);
            p.melee_anim = (p.melee_anim - dt).max(0.0);
            p.grenade_cooldown = (p.grenade_cooldown - dt).max(0.0);
            p.damage_flash = (p.damage_flash - dt * 4.5).max(0.0);
            p.recoil_kick = (p.recoil_kick - dt * 28.0).max(0.0);

            if p.hp < PLAYER_MAX_HP && sim_time - p.last_damage_time >= HP_REGEN_DELAY {
                p.hp = (p.hp + HP_REGEN_RATE * dt).min(PLAYER_MAX_HP);
            }
            if p.input.aim_angle.is_finite() {
                p.aim_angle = p.input.aim_angle;
            }

            let accel = if p.grounded { MOVE_ACCEL } else { AIR_ACCEL };
            if p.input.move_x.abs() > 0.05 {
                p.vx += p.input.move_x * accel * dt;
                p.walk_cycle += dt * p.input.move_x.abs() * if p.grounded { 11.0 } else { 4.0 };
            } else {
                p.vx *= if p.grounded { GROUND_FRICTION } else { AIR_DRAG };
            }
            p.vx = p.vx.clamp(-MAX_RUN_SPEED * 1.4, MAX_RUN_SPEED * 1.4);

            let wants_jet = p.input.jump || p.input.move_y < -0.42;
            if wants_jet && p.fuel > 1.5 {
                p.jetpacking = true;
                p.vy = (p.vy - JETPACK_THRUST * dt).max(-MAX_JETPACK_RISE);
                p.fuel = (p.fuel - JETPACK_DRAIN_PER_SEC * dt).max(0.0);
                p.grounded = false;
            } else {
                p.jetpacking = false;
                let recharge = if p.grounded { JETPACK_RECHARGE_GROUND } else { JETPACK_RECHARGE_AIR };
                p.fuel = (p.fuel + recharge * dt).min(JETPACK_MAX);
            }
            p.vy = (p.vy + GRAVITY * dt).min(MAX_FALL_SPEED);

            // Axis-separated AABB collisions
            p.x += p.vx * dt;
            for plat in &self.map.platforms {
                if p.x + PLAYER_HALF_W > plat.x && p.x - PLAYER_HALF_W < plat.x + plat.w
                    && p.y + PLAYER_HALF_H > plat.y && p.y - PLAYER_HALF_H < plat.y + plat.h
                {
                    if p.vx > 0.0 { p.x = plat.x - PLAYER_HALF_W; } else if p.vx < 0.0 { p.x = plat.x + plat.w + PLAYER_HALF_W; }
                    p.vx = 0.0;
                }
            }
            p.grounded = false;
            p.y += p.vy * dt;
            for plat in &self.map.platforms {
                if p.x + PLAYER_HALF_W > plat.x && p.x - PLAYER_HALF_W < plat.x + plat.w
                    && p.y + PLAYER_HALF_H > plat.y && p.y - PLAYER_HALF_H < plat.y + plat.h
                {
                    if p.vy > 0.0 {
                        p.y = plat.y - PLAYER_HALF_H;
                        p.grounded = true;
                    } else if p.vy < 0.0 {
                        p.y = plat.y + plat.h + PLAYER_HALF_H;
                    }
                    p.vy = 0.0;
                }
            }
            p.x = p.x.clamp(PLAYER_HALF_W + 4.0, self.map.width - PLAYER_HALF_W - 4.0);
            p.y = p.y.clamp(PLAYER_HALF_H + 4.0, self.map.height - PLAYER_HALF_H - 4.0);

            if p.input.switch_weapon {
                p.active_slot = 1 - p.active_slot;
                p.input.switch_weapon = false;
            } else if p.input.select_slot == 0 || p.input.select_slot == 1 {
                p.active_slot = p.input.select_slot as usize;
                p.input.select_slot = -1;
            }

            let slot = &mut p.slots[p.active_slot];
            let wdef = weapon_def(&slot.id);
            if slot.reloading {
                slot.reload_timer -= dt;
                if slot.reload_timer <= 0.0 {
                    slot.ammo = wdef.mag_size;
                    slot.reloading = false;
                    self.events.push(json!({ "type": "reload_done", "playerId": id, "weapon": wdef.id }));
                }
            }
            if p.input.reload {
                p.input.reload = false;
                if !slot.reloading && slot.ammo < wdef.mag_size {
                    slot.reloading = true;
                    slot.reload_timer = wdef.reload_time;
                    self.events.push(json!({ "type": "reload", "playerId": id, "weapon": wdef.id }));
                }
            }
            if p.input.melee {
                p.input.melee = false;
                if p.melee_cooldown <= 0.0 {
                    p.melee_cooldown = MELEE_COOLDOWN;
                    p.melee_anim = 0.22;
                    melee_now = Some((p.x + p.aim_angle.cos() * 32.0, p.y - 4.0 + p.aim_angle.sin() * 32.0, p.aim_angle));
                }
            }
            if p.input.grenade {
                p.input.grenade = false;
                if p.grenades > 0 && p.grenade_cooldown <= 0.0 {
                    p.grenades -= 1;
                    p.grenade_cooldown = GRENADE_COOLDOWN;
                    grenade_now = Some((p.x, p.y, p.vx, p.vy, p.aim_angle, p.team));
                }
            }
            if p.input.shoot && !slot.reloading && p.fire_cooldown <= 0.0 {
                if slot.ammo > 0 {
                    slot.ammo -= 1;
                    p.fire_cooldown = wdef.fire_rate;
                    p.recoil_kick = wdef.recoil;
                    p.vx -= p.aim_angle.cos() * wdef.recoil * 9.0;
                    p.vy -= p.aim_angle.sin() * wdef.recoil * 5.0;
                    fire_now = Some((p.x + p.aim_angle.cos() * wdef.barrel_len, p.y - 6.0 + p.aim_angle.sin() * wdef.barrel_len, p.aim_angle, wdef));
                    if slot.ammo == 0 {
                        slot.reloading = true;
                        slot.reload_timer = wdef.reload_time;
                    }
                } else {
                    slot.reloading = true;
                    slot.reload_timer = wdef.reload_time;
                }
            }

            // Pickups
            for pk in &mut self.pickups {
                if !pk.active { continue; }
                if (p.x - pk.x).hypot(p.y - pk.y) < 38.0 {
                    let picked = match pk.kind {
                        "medkit" if p.hp < PLAYER_MAX_HP => {
                            p.hp = (p.hp + 50.0).min(PLAYER_MAX_HP);
                            true
                        }
                        "grenades" if p.grenades < MAX_GRENADES => {
                            p.grenades = (p.grenades + 2).min(MAX_GRENADES);
                            true
                        }
                        kind => {
                            let wk = weapon_def(kind);
                            if let Some(s) = p.slots.iter_mut().find(|s| s.id == kind) {
                                if s.ammo < wk.mag_size { s.ammo = wk.mag_size; s.reloading = false; true } else { false }
                            } else {
                                p.slots[p.active_slot] = WeaponSlot::new(kind);
                                true
                            }
                        }
                    };
                    if picked {
                        pk.active = false;
                        pk.respawn_timer = if pk.kind == "medkit" { 14.0 } else if pk.kind == "rpg" || pk.kind == "sniper" { 18.0 } else { 11.0 };
                        self.events.push(json!({ "type": "pickup", "playerId": id, "x": pk.x, "y": pk.y, "item": pk.kind }));
                    }
                }
            }
        }

        if let Some((mx, my, ang, wdef)) = fire_now {
            let team = self.players.get(id).map(|p| p.team).unwrap_or(0);
            let mut rng = rand::thread_rng();
            for _ in 0..wdef.pellets {
                let a = ang + rng.gen_range(-wdef.spread..wdef.spread);
                let bid = self.next_entity_id;
                self.next_entity_id += 1;
                self.bullets.push(Bullet {
                    id: bid,
                    owner_id: id.to_string(),
                    team,
                    weapon_id: wdef.id.to_string(),
                    x: mx,
                    y: my,
                    prev_x: mx,
                    prev_y: my,
                    vx: a.cos() * wdef.bullet_speed,
                    vy: a.sin() * wdef.bullet_speed,
                    damage: wdef.damage,
                    dist_left: wdef.range,
                    color: wdef.color,
                    tracer_width: wdef.tracer_width,
                    explosive: wdef.explosive,
                    blast_radius: wdef.blast_radius,
                });
            }
            self.events.push(json!({ "type": "shoot", "playerId": id, "weapon": wdef.id, "x": mx, "y": my, "angle": ang }));
        }

        if let Some((hx, hy, ang)) = melee_now {
            self.events.push(json!({ "type": "melee", "playerId": id, "x": hx, "y": hy, "angle": ang }));
            let my_team = self.players.get(id).map(|p| p.team).unwrap_or(0);
            let targets: Vec<(String, f32, f32)> = self.players.values()
                .filter(|o| o.id != id && o.alive && (self.mode != "tdm" || o.team != my_team) && (hx - o.x).hypot(hy - o.y) <= MELEE_RANGE)
                .map(|o| (o.id.clone(), o.x, o.y))
                .collect();
            for (tid, tx, ty) in targets {
                if let Some(t) = self.players.get_mut(&tid) {
                    let a = (ty - hy).atan2(tx - hx);
                    t.vx += a.cos() * MELEE_KNOCKBACK;
                    t.vy += a.sin() * MELEE_KNOCKBACK - 140.0;
                }
                self.apply_damage(&tid, MELEE_DAMAGE, Some(id), "MELEE", sim_time);
            }
        }

        if let Some((px, py, pvx, pvy, ang, team)) = grenade_now {
            let gid = self.next_entity_id;
            self.next_entity_id += 1;
            let sx = px + ang.cos() * 20.0;
            let sy = py - 10.0 + ang.sin() * 20.0;
            self.grenades.push(Grenade {
                id: gid,
                owner_id: id.to_string(),
                team,
                x: sx,
                y: sy,
                vx: ang.cos() * GRENADE_SPEED + pvx * 0.35,
                vy: ang.sin() * GRENADE_SPEED - 110.0 + pvy * 0.25,
                fuse: GRENADE_FUSE,
                rotation: 0.0,
            });
            self.events.push(json!({ "type": "grenade_throw", "playerId": id, "x": sx, "y": sy }));
        }
    }

    fn update_bullets(&mut self, dt: f32, sim_time: f32) {
        let mut explosions = Vec::new();
        let mut hits = Vec::new();
        let mut keep = Vec::with_capacity(self.bullets.len());

        for mut b in self.bullets.drain(..) {
            b.prev_x = b.x;
            b.prev_y = b.y;
            let sx = b.vx * dt;
            let sy = b.vy * dt;
            b.x += sx;
            b.y += sy;
            b.dist_left -= sx.hypot(sy);

            let mut remove = b.dist_left <= 0.0;
            let mut hit_wall = false;
            if !remove {
                for plat in &self.map.platforms {
                    if line_intersects_rect(b.prev_x, b.prev_y, b.x, b.y, plat) {
                        remove = true;
                        hit_wall = true;
                        break;
                    }
                }
            }
            if !remove {
                for t in self.players.values() {
                    if t.id == b.owner_id || !t.alive { continue; }
                    if self.mode == "tdm" && t.team == b.team { continue; }
                    if line_intersects_circle(b.prev_x, b.prev_y, b.x, b.y, t.x, t.y - 3.0, 24.0) {
                        if b.explosive {
                            explosions.push((b.x, b.y, b.blast_radius, b.damage, b.owner_id.clone(), "RPG"));
                        } else {
                            let wname = weapon_def(&b.weapon_id).short_name;
                            hits.push((t.id.clone(), b.damage, b.owner_id.clone(), wname, b.x, b.y));
                        }
                        remove = true;
                        break;
                    }
                }
            }
            if hit_wall {
                if b.explosive {
                    explosions.push((b.x, b.y, b.blast_radius, b.damage, b.owner_id.clone(), "RPG"));
                } else {
                    self.events.push(json!({ "type": "hit_spark", "x": b.x, "y": b.y, "flesh": false }));
                }
            }
            if !remove {
                keep.push(b);
            }
        }
        self.bullets = keep;

        for (tid, dmg, owner, wname, hx, hy) in hits {
            self.apply_damage(&tid, dmg, Some(&owner), wname, sim_time);
            self.events.push(json!({ "type": "hit_spark", "x": hx, "y": hy, "flesh": true }));
        }
        for (ex, ey, r, dmg, owner, cause) in explosions {
            self.explode(ex, ey, r, dmg, Some(&owner), cause, sim_time);
        }
    }

    fn update_grenades(&mut self, dt: f32, sim_time: f32) {
        let r = 7.0;
        let mut blasts = Vec::new();
        let mut keep = Vec::with_capacity(self.grenades.len());

        for mut g in self.grenades.drain(..) {
            g.fuse -= dt;
            g.vy += GRAVITY * 0.85 * dt;
            g.rotation += g.vx * dt * 0.04;
            g.x += g.vx * dt;
            for plat in &self.map.platforms {
                if g.x + r > plat.x && g.x - r < plat.x + plat.w && g.y + r > plat.y && g.y - r < plat.y + plat.h {
                    if g.vx > 0.0 { g.x = plat.x - r; } else { g.x = plat.x + plat.w + r; }
                    g.vx = -g.vx * 0.52;
                }
            }
            g.y += g.vy * dt;
            for plat in &self.map.platforms {
                if g.x + r > plat.x && g.x - r < plat.x + plat.w && g.y + r > plat.y && g.y - r < plat.y + plat.h {
                    if g.vy > 0.0 { g.y = plat.y - r; } else { g.y = plat.y + plat.h + r; }
                    g.vy = -g.vy * 0.45;
                    g.vx *= 0.82;
                }
            }
            if g.fuse <= 0.0 {
                blasts.push((g.x, g.y, g.owner_id));
            } else {
                keep.push(g);
            }
        }
        self.grenades = keep;
        for (gx, gy, owner) in blasts {
            self.explode(gx, gy, GRENADE_RADIUS, GRENADE_MAX_DAMAGE, Some(&owner), "GRENADE", sim_time);
        }
    }

    fn explode(&mut self, x: f32, y: f32, radius: f32, max_damage: f32, attacker_id: Option<&str>, cause: &str, sim_time: f32) {
        self.events.push(json!({ "type": "explosion", "x": x, "y": y, "radius": radius }));
        let attacker_team = attacker_id.and_then(|aid| self.players.get(aid)).map(|p| p.team);
        let victims: Vec<(String, f32, f32, f32)> = self.players.values()
            .filter(|p| p.alive && (self.mode != "tdm" || attacker_id == Some(p.id.as_str()) || attacker_team != Some(p.team)))
            .filter_map(|p| {
                let d = (x - p.x).hypot(y - p.y);
                if d <= radius { Some((p.id.clone(), d, p.x, p.y)) } else { None }
            })
            .collect();
        for (vid, d, vx, vy) in victims {
            let falloff = 1.0 - d / radius;
            let mut dmg = max_damage * (0.28 + 0.72 * falloff);
            if attacker_id == Some(vid.as_str()) { dmg *= 0.55; }
            if let Some(p) = self.players.get_mut(&vid) {
                let ang = (vy - y).atan2(vx - x);
                let kb = 520.0 * falloff;
                p.vx += ang.cos() * kb;
                p.vy += ang.sin() * kb - 160.0 * falloff;
            }
            self.apply_damage(&vid, dmg.round(), attacker_id, cause, sim_time);
        }
    }

    fn apply_damage(&mut self, target_id: &str, amount: f32, attacker_id: Option<&str>, cause: &str, sim_time: f32) {
        let Some((tx, ty, vname, vteam, died)) = self.players.get_mut(target_id).and_then(|t| {
            if !t.alive || t.spawn_protect > 0.0 {
                return None;
            }
            t.hp -= amount;
            t.last_damage_time = sim_time;
            t.damage_flash = 1.0;
            let died = t.hp <= 0.0;
            if died {
                t.hp = 0.0;
                t.alive = false;
                t.respawn_timer = RESPAWN_TIME;
                t.deaths += 1;
            }
            Some((t.x, t.y, t.name.clone(), t.team, died))
        }) else {
            return;
        };

        self.events.push(json!({
            "type": "damage",
            "targetId": target_id,
            "attackerId": attacker_id,
            "amount": amount.round(),
            "x": tx,
            "y": ty - 26.0
        }));

        if died {
            let mut killer_name = "World".to_string();
            let mut killer_team: i8 = -1;
            let mut hit_target_kills = false;
            if let Some(aid) = attacker_id {
                if aid != target_id {
                    if let Some(a) = self.players.get_mut(aid) {
                        a.kills += 1;
                        killer_name = a.name.clone();
                        killer_team = a.team as i8;
                        if self.mode == "tdm" {
                            self.team_scores[a.team as usize] += 1;
                            hit_target_kills = self.team_scores[a.team as usize] >= self.target_kills;
                        } else {
                            hit_target_kills = a.kills >= self.target_kills;
                        }
                    }
                }
            }
            self.kill_feed.push(KillFeedEntry {
                killer: killer_name,
                victim: vname,
                cause: cause.to_string(),
                killer_team,
                victim_team: vteam,
                timer: 5.5,
            });
            self.events.push(json!({
                "type": "kill",
                "killerId": attacker_id,
                "victimId": target_id,
                "x": tx,
                "y": ty,
                "cause": cause
            }));
            if hit_target_kills {
                self.end_match();
            }
        }
    }

    fn end_match(&mut self) {
        self.phase = "ended".to_string();
        let winner = if self.mode == "tdm" {
            if self.team_scores[0] > self.team_scores[1] {
                "COBALT TEAM".to_string()
            } else if self.team_scores[1] > self.team_scores[0] {
                "CRIMSON TEAM".to_string()
            } else {
                "DRAW".to_string()
            }
        } else {
            let mut sorted: Vec<&Player> = self.players.values().collect();
            sorted.sort_by(|a, b| b.kills.cmp(&a.kills).then(a.deaths.cmp(&b.deaths)));
            sorted.first().map(|p| p.name.clone()).unwrap_or_else(|| "DRAW".to_string())
        };
        self.winner = Some(winner.clone());
        self.events.push(json!({ "type": "match_end", "winner": winner }));
    }

    pub fn snapshot(&mut self, include_events: bool) -> Value {
        let players: Vec<Value> = self.players.values().map(|p| {
            let slot = &p.slots[p.active_slot];
            json!({
                "id": p.id, "name": p.name, "c": p.color_index, "t": p.team, "b": if p.is_bot { 1 } else { 0 },
                "x": (p.x * 10.0).round() / 10.0, "y": (p.y * 10.0).round() / 10.0,
                "vx": p.vx.round(), "vy": p.vy.round(), "a": (p.aim_angle * 100.0).round() / 100.0,
                "hp": p.hp.round(), "f": p.fuel.round(), "al": if p.alive { 1 } else { 0 },
                "gr": if p.grounded { 1 } else { 0 }, "jp": if p.jetpacking { 1 } else { 0 },
                "sp": (p.spawn_protect * 10.0).round() / 10.0, "rt": (p.respawn_timer * 10.0).round() / 10.0,
                "ma": (p.melee_anim * 100.0).round() / 100.0, "gn": p.grenades,
                "w": slot.id, "am": slot.ammo, "rl": if slot.reloading { 1 } else { 0 },
                "sl": p.active_slot, "sw": [p.slots[0].id, p.slots[1].id],
                "k": p.kills, "d": p.deaths,
                "wc": (p.walk_cycle * 10.0).round() / 10.0,
                "rk": (p.recoil_kick * 10.0).round() / 10.0,
                "df": (p.damage_flash * 10.0).round() / 10.0,
            })
        }).collect();

        let bullets: Vec<Value> = self.bullets.iter().map(|b| json!({
            "id": b.id, "x": b.x.round(), "y": b.y.round(), "px": b.prev_x.round(), "py": b.prev_y.round(),
            "c": b.color, "w": b.tracer_width, "ex": if b.explosive { 1 } else { 0 }
        })).collect();

        let grenades: Vec<Value> = self.grenades.iter().map(|g| json!({
            "id": g.id, "x": g.x.round(), "y": g.y.round(),
            "r": (g.rotation * 100.0).round() / 100.0, "f": (g.fuse * 10.0).round() / 10.0
        })).collect();

        let pickups: Vec<Value> = self.pickups.iter().map(|pk| json!({
            "id": pk.id, "x": pk.x, "y": pk.y, "t": pk.kind, "a": if pk.active { 1 } else { 0 }
        })).collect();

        let events = if include_events { std::mem::take(&mut self.events) } else { Vec::new() };

        json!({
            "mapId": self.map.id,
            "mode": self.mode,
            "phase": self.phase,
            "timeLeft": self.time_left.ceil() as u32,
            "targetKills": self.target_kills,
            "botCount": self.bot_count,
            "teamScores": self.team_scores,
            "winner": self.winner,
            "players": players,
            "bullets": bullets,
            "grenades": grenades,
            "pickups": pickups,
            "killFeed": self.kill_feed,
            "events": events
        })
    }
}
