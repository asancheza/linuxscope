use crate::{
    FD_EXPLANATION, binary, boot, capabilities, collector, cpu, health, investigation,
    kernel_types, memory, profiling, resolver, storage, tracing, traffic,
};
use anyhow::{Result, bail};
use axum::{
    Json, Router,
    extract::{Path, Query, Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use resh_web::{Authorizer, BearerAuth, Config, TerminalService};
use serde::Deserialize;
use std::{net::SocketAddr, path::PathBuf, sync::Arc};

pub struct WebOptions {
    pub listen: SocketAddr,
    pub storage_root: PathBuf,
    pub enable_capture: bool,
    pub enable_tracing: bool,
    pub enable_terminal: bool,
    pub terminal_shell: PathBuf,
    pub terminal_cwd: Option<PathBuf>,
    pub kernel_types_source: Option<PathBuf>,
    pub kernel_types_format: kernel_types::DebugFormat,
}

struct AppState {
    capture: traffic::CaptureManager,
    tracing: tracing::TraceManager,
    investigation: investigation::InvestigationManager,
    profiling: profiling::ProfileManager,
    storage: Result<storage::FilesystemExplorer, String>,
    storage_root: PathBuf,
    enable_capture: bool,
    enable_tracing: bool,
    kernel_types: kernel_types::Inspector,
}

struct TerminalContext {
    auth: Arc<dyn Authorizer>,
    host: String,
    origin: String,
    shell: PathBuf,
    cwd: PathBuf,
}

async fn terminal_context(
    State(context): State<Arc<TerminalContext>>,
    headers: HeaderMap,
) -> Response {
    for (name, expected) in [
        (header::HOST, &context.host),
        (header::ORIGIN, &context.origin),
    ] {
        if headers.get_all(&name).iter().count() != 1
            || headers.get(&name).and_then(|value| value.to_str().ok()) != Some(expected.as_str())
        {
            return unavailable("Terminal requires the exact startup Host and Origin.");
        }
    }
    if context.auth.owner(&headers).is_none() {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({
            "error": "Enter the ephemeral terminal capability printed in the local server console."
        }))).into_response();
    }
    Json(serde_json::json!({
        "uid": unsafe { libc::geteuid() },
        "gid": unsafe { libc::getegid() },
        "cwd": context.cwd,
        "shell": context.shell,
    }))
    .into_response()
}

async fn terminal_asset(Path(name): Path<String>) -> Response {
    let (content_type, bytes): (&str, &[u8]) = match name.as_str() {
        "resh-ui.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../web/resh/resh-ui.js"),
        ),
        "resh-ui.css" => (
            "text/css; charset=utf-8",
            include_bytes!("../web/resh/resh-ui.css"),
        ),
        "ghostty-vt.wasm" => (
            "application/wasm",
            include_bytes!("../web/resh/ghostty-vt.wasm"),
        ),
        "resh-ui.js.LEGAL.txt" => (
            "text/plain; charset=utf-8",
            include_bytes!("../web/resh/resh-ui.js.LEGAL.txt"),
        ),
        "Ghostty-LICENSE" => (
            "text/plain; charset=utf-8",
            include_bytes!("../web/resh/Ghostty-LICENSE"),
        ),
        "Resh-LICENSE" => (
            "text/plain; charset=utf-8",
            include_bytes!("../web/resh/Resh-LICENSE"),
        ),
        "provenance.json" => (
            "application/json",
            include_bytes!("../web/resh/provenance.json"),
        ),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    ([(header::CONTENT_TYPE, content_type)], bytes).into_response()
}

fn unavailable(message: impl Into<String>) -> Response {
    (
        StatusCode::FORBIDDEN,
        Json(serde_json::json!({ "error": message.into() })),
    )
        .into_response()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StartCapture {
    pid: u32,
    start_ticks: String,
    socket_inode: Option<String>,
    duration_ms: u64,
    endpoint: Option<EndpointInput>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EndpointInput {
    address: String,
    port: u16,
    protocol: EndpointProtocol,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum EndpointProtocol {
    Tcp,
    Udp,
    Both,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StartTrace {
    pid: u32,
    start_ticks: String,
    tids: Vec<u32>,
    backend: tracing::TraceBackend,
    duration_ms: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Empty {}

async fn capabilities(State(state): State<Arc<AppState>>) -> Response {
    Json(serde_json::json!({
        "linux": cfg!(target_os = "linux"),
        "capture_enabled": state.enable_capture,
        "tracing_enabled": state.enable_tracing,
        "storage_root": state.storage_root,
        "storage_error": state.storage.as_ref().err(),
        "capture_note": "Requires Linux AF_PACKET and CAP_NET_RAW in the same network namespace; initially observed socket scope only. No TLS decryption.",
        "tracing_note": "Requires installed strace/perf and kernel attach permissions. No eBPF. Never runs arbitrary commands or elevates privileges."
    })).into_response()
}

async fn capture_start(
    State(state): State<Arc<AppState>>,
    Json(input): Json<StartCapture>,
) -> Response {
    if !state.enable_capture {
        return unavailable(
            "Capture disabled; restart with --enable-capture for explicit bounded capture.",
        );
    }
    if !(100..=30_000).contains(&input.duration_ms) {
        return unavailable("Web capture duration must be 100–30000 ms.");
    }
    collect_json(move || {
        state.capture.start(traffic::CaptureOptions {
            pid: input.pid,
            expected_start_ticks: Some(input.start_ticks),
            socket_inode: input.socket_inode,
            endpoint: input.endpoint.map(|endpoint| traffic::CaptureEndpoint {
                address: endpoint.address,
                port: endpoint.port,
                protocol: match endpoint.protocol {
                    EndpointProtocol::Tcp => traffic::CaptureProtocol::Tcp,
                    EndpointProtocol::Udp => traffic::CaptureProtocol::Udp,
                    EndpointProtocol::Both => traffic::CaptureProtocol::Both,
                },
            }),
            duration_ms: input.duration_ms,
            max_packets: 500,
            max_bytes: 2 * 1024 * 1024,
            ..Default::default()
        })
    })
    .await
}

async fn capture_poll(State(state): State<Arc<AppState>>) -> Response {
    collect_json(move || state.capture.poll()).await
}

async fn capture_stop(State(state): State<Arc<AppState>>, Json(_): Json<Empty>) -> Response {
    if !state.enable_capture {
        return unavailable("Capture disabled at server startup.");
    }
    collect_json(move || state.capture.stop()).await
}

async fn capture_pcap(State(state): State<Arc<AppState>>) -> Response {
    match tokio::task::spawn_blocking(move || state.capture.pcap()).await {
        Ok(Ok(bytes)) => (
            [
                (header::CONTENT_TYPE, "application/vnd.tcpdump.pcap"),
                (
                    header::CONTENT_DISPOSITION,
                    "attachment; filename=\"linuxscope-capture.pcap\"",
                ),
            ],
            bytes,
        )
            .into_response(),
        Ok(Err(error)) => (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({"error": format!("{error:#}")})),
        )
            .into_response(),
        Err(error) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": error.to_string()})),
        )
            .into_response(),
    }
}

async fn trace_start(
    State(state): State<Arc<AppState>>,
    Json(input): Json<StartTrace>,
) -> Response {
    if !state.enable_tracing {
        return unavailable(
            "Tracing disabled; restart with --enable-tracing for explicit bounded attachment.",
        );
    }
    collect_json(move || {
        state.tracing.start(tracing::TraceOptions {
            pid: input.pid,
            expected_start_ticks: Some(input.start_ticks),
            tids: input.tids,
            backend: input.backend,
            duration_ms: input.duration_ms,
            max_events: 1000,
            max_output_bytes: 1024 * 1024,
            max_argument_bytes: 128,
        })
    })
    .await
}

async fn trace_poll(State(state): State<Arc<AppState>>) -> Response {
    collect_json(move || state.tracing.snapshot()).await
}

async fn trace_stop(State(state): State<Arc<AppState>>, Json(_): Json<Empty>) -> Response {
    if !state.enable_tracing {
        return unavailable("Tracing disabled at server startup.");
    }
    collect_json(move || state.tracing.stop()).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StoragePath {
    path: PathBuf,
}

async fn storage_browse(
    State(state): State<Arc<AppState>>,
    Query(input): Query<StoragePath>,
) -> Response {
    collect_json(move || {
        state
            .storage
            .as_ref()
            .map_err(|error| anyhow::anyhow!("{error}"))?
            .list(&input.path, 500)
    })
    .await
}

async fn storage_scan(
    State(state): State<Arc<AppState>>,
    Json(input): Json<StoragePath>,
) -> Response {
    collect_json(move || {
        state
            .storage
            .as_ref()
            .map_err(|error| anyhow::anyhow!("{error}"))?
            .scan(
                &input.path,
                storage::ScanLimits {
                    max_entries: 5000,
                    max_depth: 8,
                    max_duration: std::time::Duration::from_millis(250),
                },
            )
    })
    .await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ProcessIdentity {
    pid: u32,
    start_ticks: String,
}

async fn storage_process(Query(input): Query<ProcessIdentity>) -> Response {
    collect_json(move || {
        let inspection = collector::snapshot(Some(input.pid))?
            .selected
            .ok_or_else(|| anyhow::anyhow!("selected process inspection unavailable"))?;
        if inspection.process.start_ticks.to_string() != input.start_ticks {
            bail!("selected process identity changed");
        }
        let io = storage::sample_process_io(input.pid, std::time::Duration::from_millis(200))?;
        if io.process_start_ticks != input.start_ticks {
            bail!("selected process identity changed during I/O sampling");
        }
        Ok(serde_json::json!({ "io": io, "open_deleted": storage::open_deleted(&inspection) }))
    })
    .await
}

async fn resolver_report(Query(input): Query<ProcessIdentity>) -> Response {
    collect_json(move || {
        let report = resolver::inspect(input.pid)?;
        if report.context.process.start_ticks.to_string() != input.start_ticks {
            bail!("selected process lifetime changed before resolver inspection");
        }
        Ok(report)
    })
    .await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BootSelection {
    unit: Option<String>,
}

async fn boot_report(Query(input): Query<BootSelection>) -> Response {
    collect_json(move || boot::report(input.unit.as_deref())).await
}

#[derive(Deserialize)]
struct Selection {
    pid: Option<u32>,
}

async fn snapshot(Query(selection): Query<Selection>) -> Response {
    collect_json(move || collector::snapshot(selection.pid)).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct HealthSelection {
    pid: Option<u32>,
    start_ticks: Option<String>,
}

async fn health_report(
    State(state): State<Arc<AppState>>,
    Query(input): Query<HealthSelection>,
) -> Response {
    if input.pid.is_some() != input.start_ticks.is_some() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "error": "Select both pid and start_ticks, or neither for system scope."
            })),
        )
            .into_response();
    }

    collect_json(move || {
        let trace = state.tracing.snapshot()?;
        let report = health::inspect(
            health::HealthOptions {
                pid: input.pid,
                interval: std::time::Duration::from_millis(200),
            },
            trace.as_ref(),
        )?;
        if let Some(pid) = input.pid
            && !report.target.as_ref().is_some_and(|target| {
                target.pid == pid && Some(&target.start_ticks) == input.start_ticks.as_ref()
            })
        {
            bail!("selected process lifetime changed or was unavailable during health collection");
        }
        Ok(report)
    })
    .await
}

async fn investigation_start(
    State(state): State<Arc<AppState>>,
    Json(input): Json<investigation::StartOptions>,
) -> Response {
    collect_json(move || {
        let trace = state.tracing.snapshot()?;
        state.investigation.start(input, trace.as_ref())
    })
    .await
}

async fn investigation_sample(
    State(state): State<Arc<AppState>>,
    Json(_): Json<Empty>,
) -> Response {
    collect_json(move || {
        let trace = state.tracing.snapshot()?;
        state.investigation.sample(trace.as_ref())
    })
    .await
}

async fn investigation_stop(State(state): State<Arc<AppState>>, Json(_): Json<Empty>) -> Response {
    collect_json(move || state.investigation.stop()).await
}

async fn investigation_report(State(state): State<Arc<AppState>>) -> Response {
    collect_json(move || state.investigation.snapshot()).await
}

async fn investigation_export(
    State(state): State<Arc<AppState>>,
    Json(_): Json<Empty>,
) -> Response {
    collect_json(move || state.investigation.export()).await
}

async fn profile_report(State(state): State<Arc<AppState>>) -> Response {
    if !state.enable_tracing {
        return unavailable(
            "Profiling disabled; restart with --enable-tracing and start explicitly.",
        );
    }
    collect_json(move || state.profiling.snapshot()).await
}

async fn profile_start(
    State(state): State<Arc<AppState>>,
    Json(mut input): Json<profiling::ProfileOptions>,
) -> Response {
    if !state.enable_tracing {
        return unavailable(
            "Profiling disabled; restart with --enable-tracing and start explicitly.",
        );
    }
    input.max_samples = 10_000;
    input.max_output_bytes = 4 * 1024 * 1024;
    collect_json(move || state.profiling.start(input)).await
}

async fn profile_stop(State(state): State<Arc<AppState>>, Json(_): Json<Empty>) -> Response {
    if !state.enable_tracing {
        return unavailable("Profiling disabled at startup.");
    }
    collect_json(move || state.profiling.stop()).await
}

async fn capabilities_probe(Json(_): Json<Empty>) -> Response {
    collect_json(capabilities::probe).await
}

async fn collect_json<T: serde::Serialize + Send + 'static>(
    collect: impl FnOnce() -> Result<T> + Send + 'static,
) -> Response {
    match tokio::task::spawn_blocking(collect).await {
        Ok(Ok(value)) => Json(value).into_response(),
        Ok(Err(error)) => (
            StatusCode::UNPROCESSABLE_ENTITY,
            Json(serde_json::json!({ "error": format!("{error:#}") })),
        )
            .into_response(),
        Err(error) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "error": format!("collector task failed: {error}") })),
        )
            .into_response(),
    }
}

async fn cpu_report(Query(selection): Query<Selection>) -> Response {
    collect_json(move || cpu::sample(selection.pid, std::time::Duration::from_millis(200))).await
}

async fn binary_report(Query(selection): Query<Selection>) -> Response {
    let Some(pid) = selection.pid else {
        return (StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "Select a PID; HTTP does not accept arbitrary binary paths or execution commands" }))).into_response();
    };
    collect_json(move || binary::inspect_pid(pid)).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct KernelTypeSelection {
    name: String,
}

async fn kernel_type_report(
    State(state): State<Arc<AppState>>,
    Query(selection): Query<KernelTypeSelection>,
) -> Response {
    collect_json(move || state.kernel_types.inspect(&selection.name)).await
}

async fn memory_report(Query(selection): Query<Selection>) -> Response {
    collect_json(move || memory::sample(selection.pid, std::time::Duration::from_millis(200))).await
}

async fn storage_report() -> Response {
    collect_json(|| storage::inspect(std::time::Duration::from_millis(200))).await
}

async fn protect(request: Request, next: Next) -> Response {
    let host = request
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let local_host = host
        .parse::<SocketAddr>()
        .is_ok_and(|addr| addr.ip().is_loopback());
    if !local_host {
        return (
            StatusCode::FORBIDDEN,
            "Use the numeric loopback URL printed at startup.",
        )
            .into_response();
    }
    let api_request = request.uri().path().starts_with("/api/");
    if api_request
        && request
            .headers()
            .get("sec-fetch-site")
            .is_some_and(|v| v != "same-origin" && v != "none")
    {
        return (StatusCode::FORBIDDEN, "Cross-origin access is disabled.").into_response();
    }
    if api_request
        && let Some(origin) = request.headers().get(header::ORIGIN)
        && origin.to_str().ok() != Some(format!("http://{host}").as_str())
    {
        return (StatusCode::FORBIDDEN, "Cross-origin access is disabled.").into_response();
    }
    let mut response = next.run(request).await;
    for (name, value) in [
        ("cache-control", "no-store"),
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        (
            "content-security-policy",
            "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        ),
    ] {
        response.headers_mut().insert(
            axum::http::HeaderName::from_static(name),
            HeaderValue::from_static(value),
        );
    }
    response
}

pub fn router() -> Router {
    let (storage_root, storage) = match std::env::current_dir() {
        Ok(root) => {
            let explorer =
                storage::FilesystemExplorer::new(&root).map_err(|error| format!("{error:#}"));
            (root, explorer)
        }
        Err(error) => (
            PathBuf::new(),
            Err(format!("current directory unavailable: {error}")),
        ),
    };
    configured_router(Arc::new(AppState {
        capture: traffic::CaptureManager::new(),
        tracing: tracing::TraceManager::new(),
        investigation: investigation::InvestigationManager::new(),
        profiling: profiling::ProfileManager::new(),
        storage,
        storage_root,
        enable_capture: false,
        enable_tracing: false,
        kernel_types: kernel_types::Inspector::default(),
    }))
}

fn configured_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route(
            "/profiling.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/profiling.js"),
                )
            }),
        )
        .route(
            "/capabilities.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/capabilities.js"),
                )
            }),
        )
        .route(
            "/capabilities.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
                    include_str!("../web/capabilities.css"),
                )
            }),
        )
        .route(
            "/profiling.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
                    include_str!("../web/profiling.css"),
                )
            }),
        )
        .route(
            "/learning-models.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/learning-models.js"),
                )
            }),
        )
        .route(
            "/learning.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
                    include_str!("../web/learning.css"),
                )
            }),
        )
        .route(
            "/investigation.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/investigation.js"),
                )
            }),
        )
        .route(
            "/terminal.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/terminal.js"),
                )
            }),
        )
        .route(
            "/",
            get(|| async { Html(include_str!("../web/index.html")) }),
        )
        .route(
            "/app.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/app.js"),
                )
            }),
        )
        .route(
            "/demo-data.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/demo-data.js"),
                )
            }),
        )
        .route(
            "/kernel-types-examples.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/kernel-types-examples.js"),
                )
            }),
        )
        .route(
            "/course-data.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/course-data.js"),
                )
            }),
        )
        .route(
            "/course.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/course.js"),
                )
            }),
        )
        .route(
            "/health.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/health.js"),
                )
            }),
        )
        .route(
            "/health-catalog.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
                    include_str!("../web/health-catalog.js"),
                )
            }),
        )
        .route(
            "/favicon.svg",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/svg+xml")],
                    include_str!("../web/favicon.svg"),
                )
            }),
        )
        .route(
            "/InterVariable.woff2",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "font/woff2")],
                    include_bytes!("../web/InterVariable.woff2").as_slice(),
                )
            }),
        )
        .route(
            "/Inter-LICENSE.txt",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
                    include_str!("../web/Inter-LICENSE.txt"),
                )
            }),
        )
        .route(
            "/style.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
                    include_str!("../web/style.css"),
                )
            }),
        )
        .route("/api/snapshot", get(snapshot))
        .route("/api/health", get(health_report))
        .route("/api/investigation", get(investigation_report))
        .route("/api/investigation/start", post(investigation_start))
        .route("/api/investigation/sample", post(investigation_sample))
        .route("/api/investigation/stop", post(investigation_stop))
        .route("/api/investigation/export", post(investigation_export))
        .route("/api/capabilities/probe", post(capabilities_probe))
        .route("/api/profile", get(profile_report))
        .route("/api/profile/start", post(profile_start))
        .route("/api/profile/stop", post(profile_stop))
        .route("/api/concepts", get(|| async { Json(health::concepts()) }))
        .route("/api/cases", get(|| async { Json(health::cases()) }))
        .route("/api/cpu", get(cpu_report))
        .route("/api/binary", get(binary_report))
        .route("/api/kernel-types", get(kernel_type_report))
        .route("/api/memory", get(memory_report))
        .route("/api/storage", get(storage_report))
        .route("/api/storage/browse", get(storage_browse))
        .route("/api/storage/scan", post(storage_scan))
        .route("/api/storage/process", get(storage_process))
        .route("/api/resolver", get(resolver_report))
        .route("/api/boot", get(boot_report))
        .route("/api/capabilities", get(capabilities))
        .route("/api/traffic", get(capture_poll))
        .route("/api/traffic/start", post(capture_start))
        .route("/api/traffic/stop", post(capture_stop))
        .route("/api/traffic/pcap", get(capture_pcap))
        .route("/api/trace", get(trace_poll))
        .route("/api/trace/start", post(trace_start))
        .route("/api/trace/stop", post(trace_stop))
        .route(
            "/api/explain",
            get(|| async { Json(serde_json::json!({ "text": FD_EXPLANATION })) }),
        )
        .layer(middleware::from_fn(protect))
        .with_state(state)
}

pub fn run(options: WebOptions) -> Result<()> {
    let listen = options.listen;
    if !listen.ip().is_loopback() {
        bail!("web mode binds to loopback only; use an SSH tunnel for remote access")
    }
    if !options.storage_root.is_dir() {
        bail!("storage root must name an existing directory; no fallback root is used");
    }
    let storage_root = options.storage_root.canonicalize()?;
    if !cfg!(target_os = "linux") {
        eprintln!(
            "Live monitoring requires Linux. This host can serve the educational content; snapshot requests will report an explicit platform error."
        );
    }
    let state = Arc::new(AppState {
        capture: traffic::CaptureManager::new(),
        tracing: tracing::TraceManager::new(),
        investigation: investigation::InvestigationManager::new(),
        profiling: profiling::ProfileManager::new(),
        storage: if cfg!(target_os = "linux") {
            Ok(storage::FilesystemExplorer::new(&storage_root)?)
        } else {
            Err("Filesystem browsing requires Linux openat2; no paths were inspected.".into())
        },
        storage_root,
        enable_capture: options.enable_capture,
        enable_tracing: options.enable_tracing,
        kernel_types: kernel_types::Inspector::new(kernel_types::Source::configured(
            options.kernel_types_source,
            options.kernel_types_format,
        )?),
    });
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(async {
            let listener = tokio::net::TcpListener::bind(listen).await?;
            let address = listener.local_addr()?;
            let (terminal, terminal_routes) = if options.enable_terminal {
                if !options.terminal_shell.is_absolute() || !options.terminal_shell.is_file() {
                    bail!("terminal shell must be an absolute path to an existing executable");
                }
                let cwd = options.terminal_cwd.unwrap_or(std::env::current_dir()?).canonicalize()?;
                if !cwd.is_dir() {
                    bail!("terminal cwd must be an existing directory");
                }
                let host = address.to_string();
                let origin = format!("http://{host}");
                let token = BearerAuth::generate_token();
                let auth: Arc<dyn Authorizer> = Arc::new(BearerAuth::new(vec![(token.clone(), "linuxscope-local".into())])?);
                let mut config = Config::local(origin.clone(), host.clone(), resh_core::Shell {
                    program: options.terminal_shell.clone(),
                    args: Vec::new(),
                    cwd: cwd.clone(),
                });
                config.enabled = true;
                let service = TerminalService::new(config, Arc::clone(&auth))?;
                let context = Arc::new(TerminalContext { auth, host, origin, shell: options.terminal_shell, cwd });
                let routes = Router::new()
                    .route("/api/terminal/context", post(terminal_context))
                    .with_state(context)
                    .route("/resh/{name}", get(terminal_asset))
                    .nest("/api/terminal", service.router());
                eprintln!("LOCAL TERMINAL ENABLED: real shell, current user permissions; NOT read-only or sandboxed; no namespace entry.");
                eprintln!("Terminal capability (enter explicitly in browser; valid only for this server run): {token}");
                (Some(service), Some(routes))
            } else {
                (None, None)
            };
            let mut app = configured_router(Arc::clone(&state));
            if let Some(routes) = terminal_routes {
                app = app.merge(routes.layer(middleware::from_fn(protect)));
            }
            eprintln!(
                "LinuxScope: http://{} (loopback only; intrusive work requires explicit opt-in and Start; Ctrl-C to stop)",
                address
            );
            let shutdown_terminal = terminal.clone();
            let shutdown_state = Arc::clone(&state);
            let served = axum::serve(listener, app)
                .with_graceful_shutdown(async move {
                    wait_for_shutdown().await;
                    let history_shutdown = tokio::task::spawn_blocking(move || shutdown_state.investigation.shutdown());
                    if let Some(service) = shutdown_terminal { service.shutdown().await; }
                    match history_shutdown.await {
                        Ok(Ok(())) => {},
                        Ok(Err(error)) => eprintln!("History shutdown failed: {error:#}"),
                        Err(error) => eprintln!("History shutdown task failed: {error}"),
                    }
                })
                .await;
            if let Some(service) = terminal { service.shutdown().await; }
            served?;
            tokio::task::spawn_blocking(move || {
                let investigation = state.investigation.shutdown();
                let capture = state.capture.poll().and_then(|view| {
                    if view.is_some() { state.capture.stop().map(|_| ()) } else { Ok(()) }
                });
                let tracing = state.tracing.snapshot().and_then(|view| {
                    if view.is_some() { state.tracing.stop().map(|_| ()) } else { Ok(()) }
                });
                let profiling = state.profiling.snapshot().and_then(|view| {
                    if view.is_some() { state.profiling.stop().map(|_| ()) } else { Ok(()) }
                });
                investigation?;
                capture?;
                tracing?;
                profiling?;
                Ok::<_, anyhow::Error>(())
            }).await??;
            Ok(())
        })
}

async fn wait_for_shutdown() {
    let mut signals = tokio::task::JoinSet::new();
    signals.spawn(tokio::signal::ctrl_c());
    #[cfg(unix)]
    match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
        Ok(mut terminate) => {
            signals.spawn(async move {
                terminate.recv().await;
                Ok(())
            });
        }
        Err(error) => eprintln!("cannot register SIGTERM handler: {error}"),
    }
    if let Some(result) = signals.join_next().await {
        match result {
            Ok(Ok(())) => {}
            Ok(Err(error)) => eprintln!("shutdown signal handler failed: {error}"),
            Err(error) => eprintln!("shutdown signal task failed: {error}"),
        }
    }
}
