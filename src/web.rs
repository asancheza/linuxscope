use crate::{FD_EXPLANATION, binary, collector, cpu, memory, storage};
use anyhow::{Result, bail};
use axum::{
    Json, Router,
    extract::{Query, Request},
    http::{HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use serde::Deserialize;
use std::net::SocketAddr;

#[derive(Deserialize)]
struct Selection {
    pid: Option<u32>,
}

async fn snapshot(Query(selection): Query<Selection>) -> Response {
    collect_json(move || collector::snapshot(selection.pid)).await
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

async fn memory_report(Query(selection): Query<Selection>) -> Response {
    collect_json(move || memory::inspect(selection.pid)).await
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
            "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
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
    Router::new()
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
        .route("/api/cpu", get(cpu_report))
        .route("/api/binary", get(binary_report))
        .route("/api/memory", get(memory_report))
        .route("/api/storage", get(storage_report))
        .route(
            "/api/explain",
            get(|| async { Json(serde_json::json!({ "text": FD_EXPLANATION })) }),
        )
        .layer(middleware::from_fn(protect))
}

pub fn run(listen: SocketAddr) -> Result<()> {
    if !listen.ip().is_loopback() {
        bail!("web mode binds to loopback only; use an SSH tunnel for remote access")
    }
    if !cfg!(target_os = "linux") {
        eprintln!(
            "Live monitoring requires Linux. This host can serve the educational content; snapshot requests will report an explicit platform error."
        );
    }
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(async {
            let listener = tokio::net::TcpListener::bind(listen).await?;
            eprintln!(
                "LinuxScope: http://{} (read-only, local access; Ctrl-C to stop)",
                listener.local_addr()?
            );
            axum::serve(listener, router())
                .with_graceful_shutdown(async {
                    if let Err(error) = tokio::signal::ctrl_c().await {
                        eprintln!("cannot register shutdown signal: {error}");
                    }
                })
                .await?;
            Ok(())
        })
}
