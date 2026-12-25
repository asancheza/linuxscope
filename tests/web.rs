use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use linuxscope::web::router;
use tower::ServiceExt;

#[test]
fn investigations_are_explicit_opt_in_json_posts_and_keep_origin_protection() {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(async {
        let app = router();
        for path in ["/api/traffic", "/api/trace"] {
            let response = app.clone().oneshot(Request::builder().uri(path)
                .header("host", "127.0.0.1:8080").body(Body::empty()).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(&to_bytes(response.into_body(), 1000).await.unwrap()[..], b"null");
        }
        let start = serde_json::json!({"pid": 1, "start_ticks": "1", "socket_inode": null, "duration_ms": 100});
        let trace = serde_json::json!({"pid": 1, "start_ticks": "1", "tids": [], "backend": "strace", "duration_ms": 100});
        for (path, body) in [("/api/traffic/start", start), ("/api/trace/start", trace)] {
            let response = app.clone().oneshot(Request::builder().uri(path).header("host", "127.0.0.1:8080")
                .body(Body::empty()).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
            let response = app.clone().oneshot(Request::builder().method("POST").uri(path)
                .header("host", "127.0.0.1:8080").header("content-type", "application/json")
                .body(Body::from(body.to_string())).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::FORBIDDEN);
            let data: serde_json::Value = serde_json::from_slice(&to_bytes(response.into_body(), 1000).await.unwrap()).unwrap();
            assert!(data["error"].as_str().unwrap().contains("disabled"));
        }
        for path in ["/api/traffic/stop", "/api/trace/stop", "/api/storage/scan"] {
            let response = app.clone().oneshot(Request::builder().method("POST").uri(path)
                .header("host", "127.0.0.1:8080").header("content-type", "text/plain")
                .body(Body::from("{}")).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::UNSUPPORTED_MEDIA_TYPE);
            let response = app.clone().oneshot(Request::builder().method("POST").uri(path)
                .header("host", "127.0.0.1:8080").header("origin", "https://foreign.example")
                .header("content-type", "application/json").body(Body::from("{}")).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::FORBIDDEN);
        }
        for path in ["/api/storage/browse?path=..", "/api/storage/browse?path=%2Fetc"] {
            let response = app.clone().oneshot(Request::builder().uri(path)
                .header("host", "127.0.0.1:8080").body(Body::empty()).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        }
        let response = app.clone().oneshot(Request::builder().method("GET").uri("/api/storage/scan")
            .header("host", "127.0.0.1:8080").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
        let response = app.clone().oneshot(Request::builder().uri("/api/traffic/pcap")
            .header("host", "127.0.0.1:8080").body(Body::empty()).unwrap()).await.unwrap();
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        let response = app.oneshot(Request::builder().method("POST").uri("/api/trace/start")
            .header("host", "127.0.0.1:8080").header("content-type", "application/json")
            .body(Body::from(r#"{"pid":1,"start_ticks":"1","tids":[],"backend":"strace","duration_ms":100,"command":"sh"}"#)).unwrap()).await.unwrap();
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    });
}

#[test]
fn serves_embedded_assets_and_rejects_foreign_browser_access() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            for path in [
                "/",
                "/app.js",
                "/terminal.js",
                "/investigation.js",
                "/profiling.js",
                "/profiling.css",
                "/learning-models.js",
                "/learning.css",
                "/demo-data.js",
                "/kernel-types-examples.js",
                "/course-data.js",
                "/course.js",
                "/health.js",
                "/health-catalog.js",
                "/style.css",
                "/favicon.svg",
                "/InterVariable.woff2",
                "/Inter-LICENSE.txt",
                "/api/explain",
            ] {
                let response = router()
                    .oneshot(
                        Request::builder()
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::OK, "{path}");
                assert_eq!(response.headers()["cache-control"], "no-store");
                assert!(
                    response.headers()["content-security-policy"]
                        .to_str()
                        .unwrap()
                        .contains("frame-ancestors 'none'")
                );
                assert!(
                    !to_bytes(response.into_body(), 1_000_000)
                        .await
                        .unwrap()
                        .is_empty()
                );
            }
            for (header, value) in [
                ("host", "attacker.example:8080"),
                ("origin", "https://attacker.example"),
                ("sec-fetch-site", "cross-site"),
            ] {
                let mut request = Request::builder()
                    .uri("/api/explain")
                    .header("host", "127.0.0.1:8080")
                    .body(Body::empty())
                    .unwrap();
                request.headers_mut().insert(header, value.parse().unwrap());
                let response = router().oneshot(request).await.unwrap();
                assert_eq!(response.status(), StatusCode::FORBIDDEN, "{header}");
            }
            let response = router()
                .oneshot(
                    Request::builder()
                        .uri("/")
                        .header("host", "127.0.0.1:8080")
                        .header("sec-fetch-site", "cross-site")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::OK);
        });
}

#[test]
fn terminal_is_absent_by_default_and_no_capability_is_disclosed() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            for (method, path) in [
                ("POST", "/api/terminal/context"),
                ("POST", "/api/terminal/tickets"),
                ("GET", "/api/terminal/ws"),
            ] {
                let response = router()
                    .oneshot(
                        Request::builder()
                            .method(method)
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .header("origin", "http://127.0.0.1:8080")
                            .header("content-type", "application/json")
                            .body(Body::from("{}"))
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::NOT_FOUND, "{path}");
            }
            let response = router()
                .oneshot(
                    Request::builder()
                        .uri("/api/capabilities")
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            let body = String::from_utf8(
                to_bytes(response.into_body(), 10000)
                    .await
                    .unwrap()
                    .to_vec(),
            )
            .unwrap();
            assert!(!body.contains("token") && !body.contains("Bearer"));
        });
}

#[test]
fn kernel_types_accept_only_names_and_preserve_read_only_origin_protection() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            for (method, path, origin, expected) in [
                (
                    "GET",
                    "/api/kernel-types?name=task_struct&source=/etc/passwd",
                    None,
                    StatusCode::BAD_REQUEST,
                ),
                (
                    "GET",
                    "/api/kernel-types?name=task_struct&command=sh",
                    None,
                    StatusCode::BAD_REQUEST,
                ),
                (
                    "GET",
                    "/api/kernel-types?name=file%3A%2F%2Ftypes",
                    None,
                    StatusCode::UNPROCESSABLE_ENTITY,
                ),
                (
                    "GET",
                    "/api/kernel-types?name=--reorganize",
                    None,
                    StatusCode::UNPROCESSABLE_ENTITY,
                ),
                (
                    "GET",
                    "/api/kernel-types?name=task_struct",
                    Some("https://foreign.example"),
                    StatusCode::FORBIDDEN,
                ),
                (
                    "POST",
                    "/api/kernel-types?name=task_struct",
                    None,
                    StatusCode::METHOD_NOT_ALLOWED,
                ),
            ] {
                let mut request = Request::builder()
                    .method(method)
                    .uri(path)
                    .header("host", "127.0.0.1:8080");
                if let Some(origin) = origin {
                    request = request.header("origin", origin);
                }
                let response = router()
                    .oneshot(request.body(Body::empty()).unwrap())
                    .await
                    .unwrap();
                assert_eq!(response.status(), expected, "{method} {path}");
            }
        });
}

#[test]
fn health_catalog_parity_and_read_only_lifetime_guarded_routes() {
    let generated = include_str!("../web/health-catalog.js")
        .strip_prefix("// Generated from the Rust catalog by scripts/build-health-catalog.mjs.\nwindow.LinuxScopeHealthCatalog = ")
        .and_then(|text| text.strip_suffix(";\n"))
        .expect("catalog generation format");
    let catalog: serde_json::Value = serde_json::from_str(generated).unwrap();
    assert_eq!(
        catalog["concepts"],
        serde_json::to_value(linuxscope::health::concepts()).unwrap()
    );
    assert_eq!(
        catalog["cases"],
        serde_json::to_value(linuxscope::health::cases()).unwrap()
    );
    assert_eq!(catalog["concepts"].as_array().unwrap().len(), 10);
    for case in catalog["cases"].as_array().unwrap() {
        assert!(
            catalog["concepts"]
                .as_array()
                .unwrap()
                .iter()
                .any(|concept| concept["id"] == case["concept_id"])
        );
    }
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            let app = router();
            for (path, expected) in [
                ("/api/concepts", catalog["concepts"].clone()),
                ("/api/cases", catalog["cases"].clone()),
            ] {
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::OK);
                let actual: serde_json::Value = serde_json::from_slice(
                    &to_bytes(response.into_body(), 1_000_000).await.unwrap(),
                )
                .unwrap();
                assert_eq!(actual, expected);
            }
            for path in ["/api/health", "/api/concepts", "/api/cases"] {
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .method("POST")
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .header("sec-fetch-site", "cross-site")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::FORBIDDEN);
            }
            for path in [
                "/api/health?pid=1",
                "/api/health?start_ticks=1",
                "/api/health?command=scan",
            ] {
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::BAD_REQUEST);
            }
            let response = app
                .clone()
                .oneshot(
                    Request::builder()
                        .uri("/api/health?pid=2147483647&start_ticks=0")
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
            for path in ["/api/traffic", "/api/trace"] {
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .uri(path)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(
                    &to_bytes(response.into_body(), 100).await.unwrap()[..],
                    b"null",
                    "read-only health must never start instrumentation"
                );
            }
        });
}

#[test]
fn api_reports_platform_or_live_state_without_success_shaped_errors() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            let response = router()
                .oneshot(
                    Request::builder()
                        .uri("/api/snapshot")
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            let status = response.status();
            let bytes = to_bytes(response.into_body(), 10_000_000).await.unwrap();
            let data: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            if cfg!(target_os = "linux") {
                assert_eq!(status, StatusCode::OK);
                assert!(data["system"]["memory_total_bytes"].as_u64().unwrap() > 0);
                assert!(data["processes"].is_array());
            } else {
                assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
                assert!(data["error"].as_str().unwrap().contains("requires Linux"));
                assert!(data.get("processes").is_none());
            }

            let response = router()
                .oneshot(
                    Request::builder()
                        .uri("/api/snapshot?pid=not-a-pid")
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::BAD_REQUEST);
            for path in [
                format!("/api/memory?pid={}", std::process::id()),
                "/api/storage".into(),
            ] {
                let response = router()
                    .oneshot(
                        Request::builder()
                            .uri(&path)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                let status = response.status();
                let data: serde_json::Value = serde_json::from_slice(
                    &to_bytes(response.into_body(), 10_000_000).await.unwrap(),
                )
                .unwrap();
                if cfg!(target_os = "linux") {
                    assert_eq!(status, StatusCode::OK, "{path}: {data}");
                    if path.starts_with("/api/memory") {
                        assert!(data["host_bytes"]["MemTotal"].is_string());
                        assert!(!data["mappings"].as_array().unwrap().is_empty());
                    } else {
                        assert!(data["mounts"].is_array());
                        assert!(data["devices"].is_array());
                    }
                } else {
                    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
                    assert!(data["error"].as_str().unwrap().contains("requires Linux"));
                }
            }
            let response = router()
                .oneshot(
                    Request::builder()
                        .uri(format!("/api/cpu?pid={}", std::process::id()))
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            let status = response.status();
            let data: serde_json::Value =
                serde_json::from_slice(&to_bytes(response.into_body(), 10_000_000).await.unwrap())
                    .unwrap();
            if cfg!(target_os = "linux") {
                assert_eq!(status, StatusCode::OK);
                assert!(data["logical_cpus"].as_u64().unwrap() > 0);
                assert!(data["interval_ms"].as_f64().unwrap() >= 200.0);
                assert!(
                    data["threads"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .any(|t| t["tid"].as_u64() == Some(u64::from(std::process::id())))
                );
            } else {
                assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
                assert!(data["error"].as_str().unwrap().contains("requires Linux"));
                assert!(data.get("cpus").is_none());
            }
            let response = router()
                .oneshot(
                    Request::builder()
                        .uri(format!("/api/binary?pid={}", std::process::id()))
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            let status = response.status();
            let data: serde_json::Value =
                serde_json::from_slice(&to_bytes(response.into_body(), 10_000_000).await.unwrap())
                    .unwrap();
            if cfg!(target_os = "linux") {
                assert_eq!(status, StatusCode::OK);
                assert!(
                    data["segments"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .any(|s| s["kind"] == "LOAD")
                );
            } else {
                assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
                assert!(data.get("segments").is_none());
            }
            let response = router()
                .oneshot(
                    Request::builder()
                        .uri("/api/binary?path=/etc/passwd")
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        });
}
