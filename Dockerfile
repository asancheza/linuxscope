FROM rust:1.96-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY web ./web
COPY tests ./tests
RUN cargo test --locked && cargo build --release --locked

FROM debian:bookworm-slim
RUN useradd --create-home --uid 10001 linuxscope
COPY --from=build /src/target/release/linuxscope /usr/local/bin/linuxscope
USER linuxscope
ENTRYPOINT ["linuxscope"]
