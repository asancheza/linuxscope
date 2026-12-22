//! Live tests are opt-in and must only run inside an isolated, network-disabled container.
#![cfg(target_os = "linux")]

use linuxscope::traffic::{CaptureManager, CaptureOptions, CaptureStatus};
use std::{
    fs,
    io::{Read, Write},
    net::{TcpListener, TcpStream, UdpSocket},
    os::fd::AsRawFd,
    sync::Arc,
    time::{Duration, Instant},
};

fn isolated() {
    assert_eq!(std::env::var("LINUXSCOPE_CAPTURE_TEST").as_deref(), Ok("1"));
    assert!(
        std::path::Path::new("/.dockerenv").exists(),
        "live capture tests require an isolated Docker container"
    );
}

fn inode(fd: i32) -> String {
    let target = fs::read_link(format!("/proc/self/fd/{fd}")).unwrap();
    target
        .to_str()
        .unwrap()
        .strip_prefix("socket:[")
        .unwrap()
        .strip_suffix(']')
        .unwrap()
        .into()
}

fn options(inode: String) -> CaptureOptions {
    CaptureOptions {
        pid: std::process::id(),
        expected_start_ticks: Some(
            linuxscope::collector::process(std::process::id())
                .unwrap()
                .start_ticks
                .to_string(),
        ),
        socket_inode: Some(inode),
        duration_ms: 2_000,
        max_packets: 256,
        max_bytes: 256 * 1024,
        snaplen: 1_518,
        payload_preview_bytes: 64,
    }
}

fn wait_finished(manager: &CaptureManager) -> linuxscope::traffic::CaptureView {
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        let view = manager.poll().unwrap().unwrap();
        if !matches!(view.status, CaptureStatus::Running) {
            assert!(
                view.error.is_none(),
                "capture backend failed: {:?}",
                view.error
            );
            return view;
        }
        assert!(
            Instant::now() < deadline,
            "capture exceeded its configured deadline"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[test]
#[ignore = "requires isolated Docker --network none, NET_RAW; SETUID/SETGID for tcpdump only; LINUXSCOPE_CAPTURE_TEST=1"]
fn traffic_live_http_pcap_stop_and_restart() {
    isolated();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let manager = Arc::new(CaptureManager::new());
    let start = manager.start(options(inode(listener.as_raw_fd()))).unwrap();
    assert!(matches!(start.status, CaptureStatus::Running));
    assert_eq!(start.sockets[0].correlation, "listener_or_unconnected_port");
    assert!(manager.start(options(inode(listener.as_raw_fd()))).is_err());
    assert!(manager.pcap().is_err());
    let server = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut bytes = [0; 128];
        let count = stream.read(&mut bytes).unwrap();
        assert!(count > 0);
        stream
            .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
            .unwrap();
        (listener, stream)
    });
    let mut client = TcpStream::connect(address).unwrap();
    client
        .write_all(b"GET /controlled HTTP/1.1\r\nHost: isolated.test\r\n\r\n")
        .unwrap();
    let mut response = [0; 128];
    assert!(client.read(&mut response).unwrap() > 0);
    let (listener, _server_stream) = server.join().unwrap();
    let deadline = Instant::now() + Duration::from_secs(1);
    while !manager
        .poll()
        .unwrap()
        .unwrap()
        .packets
        .iter()
        .any(|p| p.layers.iter().any(|l| l.name == "http"))
    {
        assert!(
            Instant::now() < deadline,
            "controlled HTTP packet not observed"
        );
        std::thread::sleep(Duration::from_millis(10));
    }
    let stopped = manager.stop().unwrap();
    assert!(
        matches!(stopped.status, CaptureStatus::Stopped),
        "{:?}",
        stopped.error
    );
    assert_eq!(stopped.stop_reason.as_deref(), Some("explicit_stop"));
    assert!(stopped.stats.kernel_received.is_some());
    assert!(stopped.stats.kernel_dropped.is_some());
    assert!(
        stopped
            .packets
            .iter()
            .any(|p| p.layers.iter().any(|l| l.name == "http"))
    );
    let before = serde_json::to_vec(&stopped).unwrap();
    assert_eq!(
        before,
        serde_json::to_vec(&manager.stop().unwrap()).unwrap()
    );
    let pcap = manager.pcap().unwrap();
    assert_eq!(pcap.len(), stopped.stats.retained_pcap_bytes);
    assert!(pcap.len() <= stopped.options.max_bytes);
    let mut offset = 24;
    let mut records = 0;
    while offset < pcap.len() {
        let length = u32::from_le_bytes(pcap[offset + 8..offset + 12].try_into().unwrap()) as usize;
        assert_eq!(length, stopped.packets[records].captured_len);
        offset += 16 + length;
        records += 1;
    }
    assert_eq!(offset, pcap.len());
    assert_eq!(records, stopped.packets.len());
    // Independent decoder consumes PCAP privately; never print payloads to test logs.
    let file = tempfile::NamedTempFile::new().unwrap();
    fs::write(file.path(), pcap).unwrap();
    let decoded = std::process::Command::new("tcpdump")
        .args(["-Z", "root", "-nn", "-r"])
        .arg(file.path())
        .output()
        .unwrap();
    assert!(
        decoded.status.success(),
        "independent PCAP decoder rejected export"
    );
    assert!(!decoded.stdout.is_empty());
    let mut next = options(inode(listener.as_raw_fd()));
    next.duration_ms = 100;
    manager.start(next).unwrap();
    let ended = wait_finished(&manager);
    assert_eq!(ended.stop_reason.as_deref(), Some("duration_limit"));
    assert!(ended.stats.limit_reached);
    assert!(ended.packets.is_empty());
    assert_eq!(manager.pcap().unwrap().len(), 24);
}

#[test]
#[ignore = "requires isolated Docker --network none, CAP_NET_RAW and LINUXSCOPE_CAPTURE_TEST=1"]
fn traffic_live_udp_dns_limits_and_truncation() {
    isolated();
    let socket = UdpSocket::bind("127.0.0.1:0").unwrap();
    let sender = UdpSocket::bind("127.0.0.1:0").unwrap();
    let manager = CaptureManager::new();
    let mut limits = options(inode(socket.as_raw_fd()));
    limits.max_packets = 1;
    limits.snaplen = 128;
    manager.start(limits.clone()).unwrap();
    sender
        .send_to(&[0x5a; 512], socket.local_addr().unwrap())
        .unwrap();
    let view = wait_finished(&manager);
    assert_eq!(view.stop_reason.as_deref(), Some("packet_limit"));
    assert_eq!(view.packets.len(), 1);
    assert!(view.packets[0].truncated);
    assert!(view.packets[0].captured_len <= limits.snaplen);
    assert_eq!(view.stats.truncated_packets, 1);
    assert!(view.stats.limit_reached);

    limits.max_packets = 100;
    limits.max_bytes = 256;
    manager.start(limits).unwrap();
    for _ in 0..4 {
        sender
            .send_to(&[0x5a; 512], socket.local_addr().unwrap())
            .unwrap();
    }
    let view = wait_finished(&manager);
    assert_eq!(view.stop_reason.as_deref(), Some("byte_limit"));
    assert!(view.stats.retained_pcap_bytes <= 256);
    assert_eq!(
        manager.pcap().unwrap().len(),
        view.stats.retained_pcap_bytes
    );

    let dns = UdpSocket::bind("127.0.0.1:53").unwrap();
    manager.start(options(inode(dns.as_raw_fd()))).unwrap();
    let mut query = vec![0x12, 0x34, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    query.extend_from_slice(b"\x07example\x04test\0\0\x01\0\x01");
    sender.send_to(&query, dns.local_addr().unwrap()).unwrap();
    std::thread::sleep(Duration::from_millis(50));
    let view = manager.stop().unwrap();
    assert!(
        view.packets
            .iter()
            .any(|p| p.layers.iter().any(|l| l.name == "dns"))
    );
}

#[test]
#[ignore = "requires isolated Docker --network none, CAP_NET_RAW and LINUXSCOPE_CAPTURE_TEST=1"]
fn traffic_live_lifetime_socket_close_and_owned_shutdown() {
    isolated();
    let socket = UdpSocket::bind("127.0.0.1:0").unwrap();
    let mut start = options(inode(socket.as_raw_fd()));
    start.expected_start_ticks = Some(u64::MAX.to_string());
    let manager = CaptureManager::new();
    assert!(
        manager
            .start(start)
            .unwrap_err()
            .to_string()
            .contains("lifetime")
    );
    assert!(manager.poll().unwrap().is_none());
    manager.start(options(inode(socket.as_raw_fd()))).unwrap();
    drop(socket);
    let deadline = Instant::now() + Duration::from_secs(2);
    let view = loop {
        let view = manager.poll().unwrap().unwrap();
        if !matches!(view.status, CaptureStatus::Running) {
            break view;
        }
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(10));
    };
    assert!(matches!(view.status, CaptureStatus::Failed));
    assert!(view.error.as_ref().unwrap().contains("closed/unavailable"));
    let socket = UdpSocket::bind("127.0.0.1:0").unwrap();
    manager.start(options(inode(socket.as_raw_fd()))).unwrap();
    let start = Instant::now();
    drop(manager);
    assert!(start.elapsed() < Duration::from_secs(1));
    // The target socket is not owned by the manager and must remain usable after shutdown.
    assert!(socket.local_addr().is_ok());
}

#[test]
#[ignore = "requires isolated Docker --network none --cap-drop ALL and LINUXSCOPE_CAPTURE_TEST=1"]
fn traffic_missing_capability_is_explicit() {
    isolated();
    let socket = UdpSocket::bind("127.0.0.1:0").unwrap();
    let manager = CaptureManager::new();
    let error = manager
        .start(options(inode(socket.as_raw_fd())))
        .unwrap_err();
    assert!(format!("{error:#}").contains("CAP_NET_RAW"));
    assert!(manager.poll().unwrap().is_none());
}

#[test]
#[ignore = "requires isolated Docker --network none, CAP_NET_RAW and LINUXSCOPE_CAPTURE_TEST=1"]
fn traffic_live_established_tuple_excludes_new_unrelated_connections() {
    isolated();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (mut server, _) = listener.accept().unwrap();
    let selected = inode(client.as_raw_fd());
    let manager = CaptureManager::new();
    let view = manager.start(options(selected.clone())).unwrap();
    assert_eq!(view.sockets[0].correlation, "initial_tuple");
    let mut unrelated = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
    let (_unrelated_server, _) = listener.accept().unwrap();
    let marker = b"unrelated-created-after-start";
    unrelated.write_all(marker).unwrap();
    client.write_all(b"GET /owned HTTP/1.1\r\n\r\n").unwrap();
    let mut buffer = [0; 128];
    assert!(server.read(&mut buffer).unwrap() > 0);
    std::thread::sleep(Duration::from_millis(50));
    let view = manager.stop().unwrap();
    assert!(
        matches!(view.status, CaptureStatus::Stopped),
        "{:?}",
        view.error
    );
    assert!(!view.packets.is_empty());
    assert!(
        view.packets
            .iter()
            .all(|packet| packet.matched_socket_inodes == [selected.clone()])
    );
    let pcap = manager.pcap().unwrap();
    assert!(!pcap.windows(marker.len()).any(|bytes| bytes == marker));
    assert!(view.stats.unmatched_packets > 0);
}
