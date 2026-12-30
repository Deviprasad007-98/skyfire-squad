use serde::{Deserialize, Serialize};

pub const GRAVITY: f32 = 980.0;
pub const MOVE_ACCEL: f32 = 2200.0;
pub const MAX_RUN_SPEED: f32 = 310.0;
pub const AIR_ACCEL: f32 = 1450.0;
pub const GROUND_FRICTION: f32 = 0.80;
pub const AIR_DRAG: f32 = 0.985;
pub const JETPACK_THRUST: f32 = 1650.0;
pub const MAX_JETPACK_RISE: f32 = 430.0;
pub const MAX_FALL_SPEED: f32 = 740.0;
pub const JETPACK_MAX: f32 = 100.0;
pub const JETPACK_DRAIN_PER_SEC: f32 = 46.0;
pub const JETPACK_RECHARGE_GROUND: f32 = 52.0;
pub const JETPACK_RECHARGE_AIR: f32 = 18.0;
pub const PLAYER_HALF_W: f32 = 16.0;
pub const PLAYER_HALF_H: f32 = 26.0;
pub const PLAYER_MAX_HP: f32 = 100.0;
pub const HP_REGEN_DELAY: f32 = 3.6;
pub const HP_REGEN_RATE: f32 = 18.0;
pub const RESPAWN_TIME: f32 = 3.2;
pub const SPAWN_PROTECT_TIME: f32 = 1.6;
pub const MELEE_RANGE: f32 = 68.0;
pub const MELEE_DAMAGE: f32 = 48.0;
pub const MELEE_COOLDOWN: f32 = 0.55;
pub const MELEE_KNOCKBACK: f32 = 460.0;
pub const GRENADE_SPEED: f32 = 670.0;
pub const GRENADE_FUSE: f32 = 2.0;
pub const GRENADE_RADIUS: f32 = 155.0;
pub const GRENADE_MAX_DAMAGE: f32 = 92.0;
pub const MAX_GRENADES: u8 = 4;
pub const START_GRENADES: u8 = 2;
pub const GRENADE_COOLDOWN: f32 = 0.75;
pub const FIXED_DT: f32 = 1.0 / 60.0;

pub const BOT_NAMES: &[&str] = &[
    "Viper", "Ghost", "Blaze", "Nova", "Hawk", "Cobalt", "Apex", "Falcon", "Echo", "Storm",
];

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct WeaponDef {
    pub id: &'static str,
    pub short_name: &'static str,
    pub damage: f32,
    pub fire_rate: f32,
    pub mag_size: u16,
    pub reload_time: f32,
    pub bullet_speed: f32,
    pub spread: f32,
    pub pellets: u8,
    pub range: f32,
    pub recoil: f32,
    pub color: &'static str,
    pub tracer_width: f32,
    pub barrel_len: f32,
    pub explosive: bool,
    pub blast_radius: f32,
}

pub fn weapon_def(id: &str) -> WeaponDef {
    match id {
        "smg" => WeaponDef {
            id: "smg",
            short_name: "SMG",
            damage: 11.0,
            fire_rate: 0.072,
            mag_size: 36,
            reload_time: 1.2,
            bullet_speed: 980.0,
            spread: 0.095,
            pellets: 1,
            range: 720.0,
            recoil: 0.9,
            color: "#ffef9f",
            tracer_width: 2.4,
            barrel_len: 22.0,
            explosive: false,
            blast_radius: 0.0,
        },
        "shotgun" => WeaponDef {
            id: "shotgun",
            short_name: "SHG",
            damage: 13.0,
            fire_rate: 0.68,
            mag_size: 7,
            reload_time: 1.65,
            bullet_speed: 880.0,
            spread: 0.22,
            pellets: 6,
            range: 460.0,
            recoil: 6.5,
            color: "#ff9f1c",
            tracer_width: 3.0,
            barrel_len: 28.0,
            explosive: false,
            blast_radius: 0.0,
        },
        "sniper" => WeaponDef {
            id: "sniper",
            short_name: "SNP",
            damage: 78.0,
            fire_rate: 1.15,
            mag_size: 5,
            reload_time: 1.9,
            bullet_speed: 1680.0,
            spread: 0.008,
            pellets: 1,
            range: 1600.0,
            recoil: 8.5,
            color: "#a8f9ff",
            tracer_width: 4.0,
            barrel_len: 40.0,
            explosive: false,
            blast_radius: 0.0,
        },
        "rpg" => WeaponDef {
            id: "rpg",
            short_name: "RPG",
            damage: 94.0,
            fire_rate: 1.4,
            mag_size: 3,
            reload_time: 2.2,
            bullet_speed: 640.0,
            spread: 0.02,
            pellets: 1,
            range: 1200.0,
            recoil: 9.0,
            color: "#ff595e",
            tracer_width: 7.0,
            barrel_len: 34.0,
            explosive: true,
            blast_radius: 135.0,
        },
        "pistol" => WeaponDef {
            id: "pistol",
            short_name: "PST",
            damage: 21.0,
            fire_rate: 0.24,
            mag_size: 12,
            reload_time: 1.0,
            bullet_speed: 1020.0,
            spread: 0.032,
            pellets: 1,
            range: 820.0,
            recoil: 2.0,
            color: "#fff3b0",
            tracer_width: 2.8,
            barrel_len: 18.0,
            explosive: false,
            blast_radius: 0.0,
        },
        _ => WeaponDef {
            id: "rifle",
            short_name: "M4",
            damage: 17.0,
            fire_rate: 0.115,
            mag_size: 28,
            reload_time: 1.45,
            bullet_speed: 1080.0,
            spread: 0.045,
            pellets: 1,
            range: 980.0,
            recoil: 1.2,
            color: "#ffd166",
            tracer_width: 3.2,
            barrel_len: 30.0,
            explosive: false,
            blast_radius: 0.0,
        },
    }
}

#[derive(Clone, Debug)]
pub struct Platform {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Clone, Debug)]
pub struct Spawn {
    pub x: f32,
    pub y: f32,
    pub team: u8,
}

#[derive(Clone, Debug)]
pub struct PickupDef {
    pub x: f32,
    pub y: f32,
    pub kind: &'static str,
}

#[derive(Clone, Debug)]
pub struct MapDef {
    pub id: &'static str,
    pub width: f32,
    pub height: f32,
    pub platforms: Vec<Platform>,
    pub spawns: Vec<Spawn>,
    pub pickups: Vec<PickupDef>,
}

pub fn load_map(id: &str) -> MapDef {
    match id {
        "canyon" => MapDef {
            id: "canyon",
            width: 2400.0,
            height: 1220.0,
            platforms: vec![
                Platform { x: 0.0, y: 1120.0, w: 2400.0, h: 120.0 },
                Platform { x: -40.0, y: 0.0, w: 40.0, h: 1240.0 },
                Platform { x: 2400.0, y: 0.0, w: 40.0, h: 1240.0 },
                Platform { x: 0.0, y: -40.0, w: 2400.0, h: 40.0 },
                Platform { x: 0.0, y: 740.0, w: 340.0, h: 380.0 },
                Platform { x: 2060.0, y: 740.0, w: 340.0, h: 380.0 },
                Platform { x: 640.0, y: 660.0, w: 120.0, h: 460.0 },
                Platform { x: 1640.0, y: 660.0, w: 120.0, h: 460.0 },
                Platform { x: 900.0, y: 860.0, w: 600.0, h: 38.0 },
                Platform { x: 1020.0, y: 1056.0, w: 80.0, h: 64.0 },
                Platform { x: 1300.0, y: 1056.0, w: 80.0, h: 64.0 },
                Platform { x: 340.0, y: 560.0, w: 310.0, h: 24.0 },
                Platform { x: 1750.0, y: 560.0, w: 310.0, h: 24.0 },
                Platform { x: 860.0, y: 540.0, w: 680.0, h: 28.0 },
                Platform { x: 120.0, y: 360.0, w: 260.0, h: 30.0 },
                Platform { x: 2020.0, y: 360.0, w: 260.0, h: 30.0 },
                Platform { x: 1040.0, y: 300.0, w: 320.0, h: 28.0 },
                Platform { x: 1165.0, y: 480.0, w: 70.0, h: 60.0 },
                Platform { x: 470.0, y: 1060.0, w: 80.0, h: 60.0 },
                Platform { x: 1850.0, y: 1060.0, w: 80.0, h: 60.0 },
            ],
            spawns: vec![
                Spawn { x: 170.0, y: 680.0, team: 0 },
                Spawn { x: 240.0, y: 290.0, team: 0 },
                Spawn { x: 480.0, y: 490.0, team: 0 },
                Spawn { x: 480.0, y: 980.0, team: 0 },
                Spawn { x: 2230.0, y: 680.0, team: 1 },
                Spawn { x: 2160.0, y: 290.0, team: 1 },
                Spawn { x: 1920.0, y: 490.0, team: 1 },
                Spawn { x: 1920.0, y: 980.0, team: 1 },
            ],
            pickups: vec![
                PickupDef { x: 1200.0, y: 270.0, kind: "rpg" },
                PickupDef { x: 1200.0, y: 830.0, kind: "medkit" },
                PickupDef { x: 1200.0, y: 1090.0, kind: "shotgun" },
                PickupDef { x: 250.0, y: 330.0, kind: "sniper" },
                PickupDef { x: 2150.0, y: 330.0, kind: "sniper" },
                PickupDef { x: 490.0, y: 530.0, kind: "grenades" },
                PickupDef { x: 1910.0, y: 530.0, kind: "grenades" },
            ],
        },
        "skyruins" => MapDef {
            id: "skyruins",
            width: 2400.0,
            height: 1180.0,
            platforms: vec![
                Platform { x: 0.0, y: 1080.0, w: 2400.0, h: 120.0 },
                Platform { x: -40.0, y: 0.0, w: 40.0, h: 1200.0 },
                Platform { x: 2400.0, y: 0.0, w: 40.0, h: 1200.0 },
                Platform { x: 0.0, y: -40.0, w: 2400.0, h: 40.0 },
                Platform { x: 180.0, y: 820.0, w: 280.0, h: 36.0 },
                Platform { x: 1940.0, y: 820.0, w: 280.0, h: 36.0 },
                Platform { x: 640.0, y: 760.0, w: 260.0, h: 28.0 },
                Platform { x: 1500.0, y: 760.0, w: 260.0, h: 28.0 },
                Platform { x: 960.0, y: 650.0, w: 480.0, h: 40.0 },
                Platform { x: 1160.0, y: 590.0, w: 80.0, h: 60.0 },
                Platform { x: 400.0, y: 500.0, w: 240.0, h: 26.0 },
                Platform { x: 1760.0, y: 500.0, w: 240.0, h: 26.0 },
                Platform { x: 840.0, y: 380.0, w: 220.0, h: 26.0 },
                Platform { x: 1340.0, y: 380.0, w: 220.0, h: 26.0 },
                Platform { x: 1090.0, y: 210.0, w: 220.0, h: 26.0 },
                Platform { x: 520.0, y: 1010.0, w: 90.0, h: 70.0 },
                Platform { x: 1790.0, y: 1010.0, w: 90.0, h: 70.0 },
                Platform { x: 1140.0, y: 1010.0, w: 120.0, h: 70.0 },
            ],
            spawns: vec![
                Spawn { x: 260.0, y: 760.0, team: 0 },
                Spawn { x: 520.0, y: 440.0, team: 0 },
                Spawn { x: 770.0, y: 690.0, team: 0 },
                Spawn { x: 300.0, y: 1010.0, team: 0 },
                Spawn { x: 2140.0, y: 760.0, team: 1 },
                Spawn { x: 1880.0, y: 440.0, team: 1 },
                Spawn { x: 1630.0, y: 690.0, team: 1 },
                Spawn { x: 2100.0, y: 1010.0, team: 1 },
            ],
            pickups: vec![
                PickupDef { x: 1200.0, y: 180.0, kind: "rpg" },
                PickupDef { x: 1200.0, y: 560.0, kind: "medkit" },
                PickupDef { x: 950.0, y: 350.0, kind: "sniper" },
                PickupDef { x: 1450.0, y: 350.0, kind: "sniper" },
                PickupDef { x: 520.0, y: 470.0, kind: "shotgun" },
                PickupDef { x: 1880.0, y: 470.0, kind: "shotgun" },
            ],
        },
        _ => MapDef {
            id: "outpost",
            width: 2400.0,
            height: 1180.0,
            platforms: vec![
                Platform { x: 0.0, y: 1080.0, w: 2400.0, h: 120.0 },
                Platform { x: -40.0, y: 0.0, w: 40.0, h: 1200.0 },
                Platform { x: 2400.0, y: 0.0, w: 40.0, h: 1200.0 },
                Platform { x: 0.0, y: -40.0, w: 2400.0, h: 40.0 },
                Platform { x: 140.0, y: 880.0, w: 320.0, h: 36.0 },
                Platform { x: 140.0, y: 916.0, w: 38.0, h: 164.0 },
                Platform { x: 422.0, y: 970.0, w: 38.0, h: 110.0 },
                Platform { x: 1940.0, y: 880.0, w: 320.0, h: 36.0 },
                Platform { x: 2222.0, y: 916.0, w: 38.0, h: 164.0 },
                Platform { x: 1940.0, y: 970.0, w: 38.0, h: 110.0 },
                Platform { x: 860.0, y: 860.0, w: 680.0, h: 34.0 },
                Platform { x: 1170.0, y: 894.0, w: 60.0, h: 186.0 },
                Platform { x: 540.0, y: 690.0, w: 260.0, h: 28.0 },
                Platform { x: 180.0, y: 560.0, w: 250.0, h: 30.0 },
                Platform { x: 1600.0, y: 690.0, w: 260.0, h: 28.0 },
                Platform { x: 1970.0, y: 560.0, w: 250.0, h: 30.0 },
                Platform { x: 960.0, y: 520.0, w: 480.0, h: 32.0 },
                Platform { x: 960.0, y: 430.0, w: 28.0, h: 90.0 },
                Platform { x: 1412.0, y: 430.0, w: 28.0, h: 90.0 },
                Platform { x: 560.0, y: 360.0, w: 260.0, h: 24.0 },
                Platform { x: 1580.0, y: 360.0, w: 260.0, h: 24.0 },
                Platform { x: 1090.0, y: 260.0, w: 220.0, h: 24.0 },
                Platform { x: 650.0, y: 1020.0, w: 80.0, h: 60.0 },
                Platform { x: 1670.0, y: 1020.0, w: 80.0, h: 60.0 },
                Platform { x: 1160.0, y: 460.0, w: 80.0, h: 60.0 },
            ],
            spawns: vec![
                Spawn { x: 260.0, y: 1010.0, team: 0 },
                Spawn { x: 300.0, y: 810.0, team: 0 },
                Spawn { x: 300.0, y: 490.0, team: 0 },
                Spawn { x: 680.0, y: 620.0, team: 0 },
                Spawn { x: 2140.0, y: 1010.0, team: 1 },
                Spawn { x: 2100.0, y: 810.0, team: 1 },
                Spawn { x: 2100.0, y: 490.0, team: 1 },
                Spawn { x: 1720.0, y: 620.0, team: 1 },
            ],
            pickups: vec![
                PickupDef { x: 1200.0, y: 430.0, kind: "sniper" },
                PickupDef { x: 1200.0, y: 830.0, kind: "medkit" },
                PickupDef { x: 1200.0, y: 230.0, kind: "rpg" },
                PickupDef { x: 670.0, y: 660.0, kind: "shotgun" },
                PickupDef { x: 1730.0, y: 660.0, kind: "smg" },
                PickupDef { x: 290.0, y: 530.0, kind: "grenades" },
                PickupDef { x: 2110.0, y: 530.0, kind: "grenades" },
                PickupDef { x: 690.0, y: 330.0, kind: "medkit" },
                PickupDef { x: 1710.0, y: 330.0, kind: "medkit" },
            ],
        },
    }
}
