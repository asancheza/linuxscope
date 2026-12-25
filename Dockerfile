FROM rust:1.96-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY web ./web
COPY tests ./tests
COPY scripts ./scripts
RUN cargo test --locked && cargo build --release --locked

FROM build AS integration-check
RUN apt-get update -qq && apt-get install -y --no-install-recommends python3 strace linux-perf pahole
RUN rustup component add clippy && cargo clippy --locked --all-targets -- -D warnings
ENV LINUXSCOPE_ISOLATED_TEST=1
ENTRYPOINT ["python3", "tests/native_integration.py"]

FROM debian:bookworm-slim
RUN useradd --create-home --uid 10001 linuxscope
COPY --from=build /src/target/release/linuxscope /usr/local/bin/linuxscope
USER linuxscope
ENTRYPOINT ["linuxscope"]
