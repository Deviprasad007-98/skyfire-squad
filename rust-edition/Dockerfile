# Multi-stage build for Skyfire Squad Rust (Axum + Tokio) multiplayer server
FROM rust:1.85-slim AS builder
WORKDIR /app

COPY rust-edition/Cargo.toml ./Cargo.toml
COPY rust-edition/src ./src
RUN cargo build --release

FROM debian:bookworm-slim
WORKDIR /app

COPY --from=builder /app/target/release/skyfire-squad-server /app/skyfire-squad-server
COPY public /public

ENV PORT=10000
EXPOSE 10000
CMD ["/app/skyfire-squad-server"]
