use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use tower::ServiceExt;

#[test]
fn profile_routes_preserve_opt_in_and_host_origin_guards() {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(async {
        for (method, route, body) in [
            ("GET", "/api/profile", ""),
            ("POST", "/api/profile/stop", "{}"),
            ("POST", "/api/profile/start", r#"{"pid":42,"start_ticks":"1","mode":"on_cpu","duration_ms":100,"max_samples":100,"max_output_bytes":65536}"#),
        ] {
            let response = linuxscope::web::router().oneshot(Request::builder().method(method).uri(route)
                .header("host", "127.0.0.1:8080").header("content-type", "application/json")
                .body(Body::from(body)).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::FORBIDDEN);
            let bytes = to_bytes(response.into_body(), 65536).await.unwrap();
            assert!(String::from_utf8_lossy(&bytes).contains("Profiling disabled"));
            for (host, origin) in [("evil.example:8080", "http://evil.example:8080"), ("127.0.0.1:8080", "http://evil.example:8080")] {
                let response = linuxscope::web::router().oneshot(Request::builder().method(method).uri(route)
                    .header("host", host).header("origin", origin).header("content-type", "application/json")
                    .body(Body::from(body)).unwrap()).await.unwrap();
                assert_eq!(response.status(), StatusCode::FORBIDDEN);
            }
        }
        for asset in ["/profiling.js", "/profiling.css"] {
            let response = linuxscope::web::router().oneshot(Request::builder().uri(asset)
                .header("host", "127.0.0.1:8080").body(Body::empty()).unwrap()).await.unwrap();
            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(response.headers().get("x-content-type-options").unwrap(), "nosniff");
            assert!(!to_bytes(response.into_body(), 1024 * 1024).await.unwrap().is_empty());
        }
    });
}
