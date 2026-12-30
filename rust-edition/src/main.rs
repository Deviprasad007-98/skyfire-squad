mod constants;
mod simulation;

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use rand::Rng;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::{mpsc, Mutex};
use tower_http::{cors::CorsLayer, services::ServeDir};

use crate::constants::FIXED_DT;
use crate::simulation::{GameSimulation, PlayerInput};

type Tx = mpsc::UnboundedSender<Message>;

struct Room {
    code: String,
    host_id: String,
    sim: GameSimulation,
    clients: HashMap<String, Tx>,
}

struct AppState {
    rooms: Mutex<HashMap<String, Room>>,
    next_client_id: AtomicU64,
    started_at: Instant,
    port: u16,
}

#[derive(Debug, Deserialize)]
struct ClientMessage {
    #[serde(rename = "type")]
    msg_type: String,
    name: Option<String>,
    code: Option<String>,
    #[serde(rename = "colorIndex")]
    color_index: Option<usize>,
    #[serde(rename = "mapId")]
    map_id: Option<String>,
    mode: Option<String>,
    #[serde(rename = "durationSec")]
    duration_sec: Option<f32>,
    #[serde(rename = "botCount")]
    bot_count: Option<usize>,
    data: Option<PlayerInput>,
    t: Option<Value>,
}

fn generate_code(rooms: &HashMap<String, Room>) -> String {
    const CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut rng = rand::thread_rng();
    for _ in 0..30 {
        let code: String = (0..4)
            .map(|_| CHARS[rng.gen_range(0..CHARS.len())] as char)
            .collect();
        if !rooms.contains_key(&code) {
            return code;
        }
    }
    format!("{}", rng.gen_range(1000..9999))
}

fn lobby_info(room: &Room) -> Value {
    let players: Vec<Value> = room
        .sim
        .players
        .values()
        .map(|p| {
            json!({
                "id": p.id,
                "name": p.name,
                "colorIndex": p.color_index,
                "team": p.team,
                "isBot": p.is_bot,
            })
        })
        .collect();
    json!({
        "type": "room_state",
        "code": room.code,
        "hostId": room.host_id,
        "mapId": room.sim.map.id,
        "mode": room.sim.mode,
        "durationSec": room.sim.duration_sec,
        "targetKills": room.sim.target_kills,
        "botCount": room.sim.bot_count,
        "phase": room.sim.phase,
        "players": players,
    })
}

fn broadcast(room: &Room, payload: &Value) {
    let text = payload.to_string();
    for tx in room.clients.values() {
        let _ = tx.send(Message::Text(text.clone()));
    }
}

async fn leave_room(state: &Arc<AppState>, client_id: &str, current_room: &mut Option<String>) {
    let Some(code) = current_room.take() else {
        return;
    };
    let mut rooms = state.rooms.lock().await;
    let should_remove = if let Some(room) = rooms.get_mut(&code) {
        room.clients.remove(client_id);
        room.sim.remove_player(client_id);
        if room.clients.is_empty() {
            true
        } else {
            if room.host_id == client_id {
                if let Some(next_host) = room.clients.keys().next().cloned() {
                    room.host_id = next_host;
                }
            }
            let info = lobby_info(room);
            broadcast(room, &info);
            false
        }
    } else {
        false
    };
    if should_remove {
        rooms.remove(&code);
    }
}

async fn handle_socket(socket: WebSocket, state: Arc<AppState>) {
    let client_id = format!("p_{}", state.next_client_id.fetch_add(1, Ordering::Relaxed));
    let (mut ws_sender, mut ws_receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();

    let writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_sender.send(msg).await.is_err() {
                break;
            }
        }
    });

    let _ = tx.send(Message::Text(json!({ "type": "welcome", "playerId": client_id }).to_string()));
    let mut current_room: Option<String> = None;

    while let Some(Ok(msg)) = ws_receiver.next().await {
        let Message::Text(text) = msg else { continue };
        let Ok(cmd) = serde_json::from_str::<ClientMessage>(&text) else { continue };

        match cmd.msg_type.as_str() {
            "create_room" => {
                leave_room(&state, &client_id, &mut current_room).await;
                let mut rooms = state.rooms.lock().await;
                let code = generate_code(&rooms);
                let mut sim = GameSimulation::new(
                    cmd.map_id.as_deref().unwrap_or("outpost"),
                    cmd.mode.as_deref().unwrap_or("ffa"),
                    cmd.duration_sec.unwrap_or(180.0),
                    cmd.bot_count.unwrap_or(2),
                );
                sim.add_player(
                    client_id.clone(),
                    cmd.name.unwrap_or_else(|| "Soldier".to_string()),
                    cmd.color_index.unwrap_or(0),
                    false,
                );
                sim.sync_bots();
                let mut clients = HashMap::new();
                clients.insert(client_id.clone(), tx.clone());
                let room = Room {
                    code: code.clone(),
                    host_id: client_id.clone(),
                    sim,
                    clients,
                };
                let _ = tx.send(Message::Text(
                    json!({ "type": "joined_room", "code": code, "hostId": room.host_id, "playerId": client_id }).to_string(),
                ));
                broadcast(&room, &lobby_info(&room));
                rooms.insert(code.clone(), room);
                current_room = Some(code);
            }
            "join_room" => {
                let code = cmd.code.unwrap_or_default().trim().to_uppercase();
                leave_room(&state, &client_id, &mut current_room).await;
                let mut rooms = state.rooms.lock().await;
                let Some(room) = rooms.get_mut(&code) else {
                    let _ = tx.send(Message::Text(
                        json!({ "type": "error", "message": format!("Room \"{code}\" not found.") }).to_string(),
                    ));
                    continue;
                };
                if room.clients.len() >= 8 {
                    let _ = tx.send(Message::Text(
                        json!({ "type": "error", "message": "Room is full (max 8 players)." }).to_string(),
                    ));
                    continue;
                }
                room.clients.insert(client_id.clone(), tx.clone());
                let color_idx = cmd.color_index.unwrap_or(room.clients.len());
                room.sim.add_player(
                    client_id.clone(),
                    cmd.name.unwrap_or_else(|| "Soldier".to_string()),
                    color_idx,
                    false,
                );
                let _ = tx.send(Message::Text(
                    json!({ "type": "joined_room", "code": code, "hostId": room.host_id, "playerId": client_id }).to_string(),
                ));
                broadcast(room, &lobby_info(room));
                if room.sim.phase == "playing" {
                    let snap = room.sim.snapshot(false);
                    let _ = tx.send(Message::Text(json!({ "type": "snapshot", "data": snap }).to_string()));
                }
                current_room = Some(code);
            }
            "update_room" => {
                if let Some(code) = &current_room {
                    let mut rooms = state.rooms.lock().await;
                    if let Some(room) = rooms.get_mut(code) {
                        if room.host_id == client_id {
                            room.sim.configure(cmd.map_id.as_deref(), cmd.mode.as_deref(), cmd.duration_sec, cmd.bot_count);
                            room.sim.sync_bots();
                            broadcast(room, &lobby_info(room));
                        }
                    }
                }
            }
            "start_match" => {
                if let Some(code) = &current_room {
                    let mut rooms = state.rooms.lock().await;
                    if let Some(room) = rooms.get_mut(code) {
                        if room.host_id == client_id {
                            room.sim.start_match();
                            broadcast(room, &lobby_info(room));
                        }
                    }
                }
            }
            "leave_room" => {
                leave_room(&state, &client_id, &mut current_room).await;
            }
            "input" => {
                if let (Some(code), Some(inp)) = (&current_room, cmd.data) {
                    let mut rooms = state.rooms.lock().await;
                    if let Some(room) = rooms.get_mut(code) {
                        if room.sim.phase == "playing" {
                            room.sim.set_input(&client_id, inp);
                        }
                    }
                }
            }
            "ping" => {
                let _ = tx.send(Message::Text(json!({ "type": "pong", "t": cmd.t }).to_string()));
            }
            _ => {}
        }
    }

    leave_room(&state, &client_id, &mut current_room).await;
    writer.abort();
}

async fn ws_handler(ws: WebSocketUpgrade, State(state): State<Arc<AppState>>) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state))
}

async fn health_handler(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let rooms = state.rooms.lock().await.len();
    Json(json!({
        "ok": true,
        "engine": "rust-axum-tokio",
        "rooms": rooms,
        "uptime": state.started_at.elapsed().as_secs(),
    }))
}

async fn info_handler(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(json!({
        "port": state.port,
        "engine": "rust",
        "lanUrls": [],
    }))
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3001);

    let state = Arc::new(AppState {
        rooms: Mutex::new(HashMap::new()),
        next_client_id: AtomicU64::new(1),
        started_at: Instant::now(),
        port,
    });

    // Fixed 60 Hz physics simulation, 30 Hz network snapshots
    let sim_state = Arc::clone(&state);
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs_f64(1.0 / 60.0));
        let mut tick: u64 = 0;
        loop {
            interval.tick().await;
            tick += 1;
            let send_snap = tick % 2 == 0;
            let mut rooms = sim_state.rooms.lock().await;
            for room in rooms.values_mut() {
                if room.sim.phase == "playing" {
                    room.sim.step(FIXED_DT);
                    if send_snap || room.sim.phase == "ended" {
                        let snap = room.sim.snapshot(true);
                        broadcast(room, &json!({ "type": "snapshot", "data": snap }));
                    }
                }
            }
        }
    });

    // Reuse the existing Skyfire Squad mobile/desktop frontend from ../public
    let app = Router::new()
        .route("/", get(|| async { axum::response::Redirect::permanent("/index.html") }))
        .route("/api/health", get(health_handler))
        .route("/api/info", get(info_handler))
        .route("/ws", get(ws_handler))
        .fallback_service(ServeDir::new("../public"))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    println!("\n==========================================");
    println!("  SKYFIRE SQUAD (Rust/Axum/Tokio) server!");
    println!("  Local: http://localhost:{port}");
    println!("==========================================\n");

    let listener = tokio::net::TcpListener::bind(addr).await.expect("Failed to bind port");
    axum::serve(listener, app).await.expect("Server error");
}
