use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use linuxscope::web::router;
use tower::ServiceExt;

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
                "/demo-data.js",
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
