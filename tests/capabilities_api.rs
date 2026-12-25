use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use tower::ServiceExt;

#[test]
fn diagnostics_are_explicit_post_and_preserve_origin_scope() {
    tokio::runtime::Builder::new_current_thread()
        .build()
        .unwrap()
        .block_on(async {
            let router = linuxscope::web::router();
            let request = |method: &str, host: &str, origin: &str, body: &str| {
                Request::builder()
                    .method(method)
                    .uri("/api/capabilities/probe")
                    .header("host", host)
                    .header("origin", origin)
                    .header("content-type", "application/json")
                    .body(Body::from(body.to_string()))
                    .unwrap()
            };
            let response = router
                .clone()
                .oneshot(request(
                    "GET",
                    "127.0.0.1:8080",
                    "http://127.0.0.1:8080",
                    "",
                ))
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
            for (host, origin) in [
                ("evil.example:8080", "http://evil.example:8080"),
                ("127.0.0.1:8080", "http://evil.example:8080"),
            ] {
                let response = router
                    .clone()
                    .oneshot(request("POST", host, origin, "{}"))
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::FORBIDDEN);
            }
            let response = router
                .clone()
                .oneshot(request(
                    "POST",
                    "127.0.0.1:8080",
                    "http://127.0.0.1:8080",
                    r#"{"pid":1,"command":"sudo"}"#,
                ))
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
            let response = router
                .clone()
                .oneshot(request(
                    "POST",
                    "127.0.0.1:8080",
                    "http://127.0.0.1:8080",
                    "{}",
                ))
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(response.headers().get("cache-control").unwrap(), "no-store");
            let report: serde_json::Value =
                serde_json::from_slice(&to_bytes(response.into_body(), 256 * 1024).await.unwrap())
                    .unwrap();
            assert_eq!(report["source"], "explicit_read_only_probe");
            assert!(
                report["checks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|check| !check["scope"].as_str().unwrap().is_empty())
            );
            assert!(
                report["checks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|check| ["perf_on_cpu", "perf_off_cpu"]
                        .contains(&check["id"].as_str().unwrap()))
                    .all(|check| check["status"] != "available")
            );
            for asset in ["/capabilities.js", "/capabilities.css"] {
                let response = router
                    .clone()
                    .oneshot(
                        Request::builder()
                            .uri(asset)
                            .header("host", "127.0.0.1:8080")
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::OK);
                assert_eq!(
                    response.headers().get("x-content-type-options").unwrap(),
                    "nosniff"
                );
            }
        });
}
