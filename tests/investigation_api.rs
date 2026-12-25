use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use linuxscope::web::router;
use tower::ServiceExt;

#[test]
fn history_requests_are_explicit_bounded_and_origin_protected() {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async {
            let app = router();
            let response = app
                .clone()
                .oneshot(
                    Request::builder()
                        .uri("/api/investigation")
                        .header("host", "127.0.0.1:8080")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(
                &to_bytes(response.into_body(), 1000).await.unwrap()[..],
                b"null"
            );
            for action in ["start", "sample", "stop", "export"] {
                let path = format!("/api/investigation/{action}");
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .uri(&path)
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
                            .method("POST")
                            .uri(&path)
                            .header("host", "127.0.0.1:8080")
                            .header("origin", "https://untrusted.example")
                            .header("content-type", "application/json")
                            .body(Body::from("{}"))
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::FORBIDDEN);
            }
            for (action, body) in [
                (
                    "start",
                    r#"{"pid":1,"start_ticks":"1","symptom":"fd_leak","command":"sh"}"#,
                ),
                (
                    "start",
                    r#"{"pid":1,"start_ticks":"1","symptom":"invented"}"#,
                ),
                ("start", r#"{"pid":1,"start_ticks":"1","symptom":"fd_leak","periodic":{"interval_ms":999,"duration_ms":2000,"max_samples":2}}"#),
                ("start", r#"{"pid":1,"start_ticks":"1","symptom":"fd_leak","periodic":{"interval_ms":1000,"duration_ms":2000,"max_samples":2,"command":"sh"}}"#),
                ("start", r#"{"pid":1,"start_ticks":"1","symptom":"fd_leak","periodic":{"interval_ms":1000,"duration_ms":2000,"max_samples":61}}"#),
                ("sample", "{}"),
                ("stop", "{}"),
                ("export", "{}"),
            ] {
                let response = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .method("POST")
                            .uri(format!("/api/investigation/{action}"))
                            .header("host", "127.0.0.1:8080")
                            .header("content-type", "application/json")
                            .body(Body::from(body))
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
            }
        });
}
