//! Explicit, bounded, local packet capture. Constructing or polling a manager never starts capture.
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::thread::JoinHandle;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(any(target_os = "linux", test))]
mod packet;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CaptureProtocol {
    Tcp,
    Udp,
    Both,
}

/// Explicit opt-in to traffic for an endpoint in the current network namespace,
/// including other processes. This is not a process-ownership filter.
#[derive(Debug, Clone, Serialize)]
pub struct CaptureEndpoint {
    pub address: String,
    pub port: u16,
    pub protocol: CaptureProtocol,
}

impl CaptureEndpoint {
    fn parsed_address(&self) -> Result<std::net::IpAddr> {
        if self.address.len() > 45 {
            bail!("endpoint address must be a literal non-unspecified IPv4/IPv6 address");
        }
        let address: std::net::IpAddr = self.address.parse().context(
            "endpoint address must be a literal IPv4/IPv6 address, not a hostname or filter",
        )?;
        if address.to_canonical().is_unspecified() || self.port == 0 {
            bail!("endpoint requires a non-unspecified IP address and nonzero port");
        }
        Ok(address)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CaptureScope {
    InitialProcessSockets,
    NamespaceEndpoint,
}

#[derive(Debug, Clone, Serialize)]
pub struct CaptureOptions {
    pub pid: u32,
    /// Optional caller-selected process lifetime, as a decimal string.
    pub expected_start_ticks: Option<String>,
    /// Decimal socket inode; None selects initial process sockets unless endpoint is explicitly set.
    pub socket_inode: Option<String>,
    /// Broader namespace endpoint traffic, not process ownership; excludes socket_inode selection.
    pub endpoint: Option<CaptureEndpoint>,
    pub duration_ms: u64,
    pub max_packets: usize,
    /// Includes the PCAP global header and per-record headers.
    pub max_bytes: usize,
    pub snaplen: usize,
    pub payload_preview_bytes: usize,
}

impl Default for CaptureOptions {
    fn default() -> Self {
        Self {
            pid: 0,
            expected_start_ticks: None,
            socket_inode: None,
            endpoint: None,
            duration_ms: 10_000,
            max_packets: 1_000,
            max_bytes: 4 * 1024 * 1024,
            snaplen: 1_518,
            payload_preview_bytes: 128,
        }
    }
}

impl CaptureOptions {
    fn validate(&self) -> Result<()> {
        if self.pid == 0
            || !(100..=60_000).contains(&self.duration_ms)
            || !(1..=10_000).contains(&self.max_packets)
            || !(256..=16 * 1024 * 1024).contains(&self.max_bytes)
            || !(128..=65_535).contains(&self.snaplen)
            || self.payload_preview_bytes > 512
        {
            bail!(
                "invalid capture limits: PID > 0, duration 100..60000 ms, packets 1..10000, PCAP bytes 256..16777216, snaplen 128..65535, preview 0..512 bytes"
            );
        }
        if let Some(inode) = &self.socket_inode
            && (inode.len() > 20 || inode.parse::<u64>().ok().filter(|n| *n > 0).is_none())
        {
            bail!("socket_inode must be a positive decimal u64 string");
        }
        if let Some(ticks) = &self.expected_start_ticks
            && (ticks.len() > 20 || ticks.parse::<u64>().is_err())
        {
            bail!("expected_start_ticks must be a decimal u64 string");
        }
        if let Some(endpoint) = &self.endpoint {
            if self.socket_inode.is_some() {
                bail!("endpoint and socket_inode are mutually exclusive capture scopes");
            }
            endpoint.parsed_address()?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CaptureStatus {
    Running,
    Stopped,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
pub struct CaptureIdentity {
    pub pid: u32,
    pub start_ticks: String,
    pub network_namespace: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SocketEvidence {
    pub inode: String,
    pub protocol: String,
    pub local: String,
    pub remote: String,
    pub state: String,
    /// "initial_tuple" or "listener_or_unconnected_port"; never proof of packet ownership.
    pub correlation: String,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct CaptureStats {
    pub retained_packets: usize,
    pub retained_pcap_bytes: usize,
    pub truncated_packets: usize,
    pub unmatched_packets: u64,
    pub unsupported_link_packets: u64,
    /// Available after Stop; covers the whole socket BEFORE user-space tuple filtering.
    pub kernel_received: Option<u64>,
    pub kernel_dropped: Option<u64>,
    pub limit_reached: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct PacketView {
    pub index: usize,
    /// Decimal string, timestamped on user-space receipt, not at a kernel tracepoint.
    pub received_unix_us: String,
    pub elapsed_us: u64,
    pub interface_index: i32,
    pub direction: String,
    pub wire_len: usize,
    pub captured_len: usize,
    pub truncated: bool,
    /// In endpoint mode this is "namespace_endpoint", with no inferred socket inodes.
    pub correlation: String,
    pub matched_socket_inodes: Vec<String>,
    pub layers: Vec<PacketLayer>,
    pub payload_preview_hex: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PacketLayer {
    pub name: String,
    pub fields: std::collections::BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CaptureView {
    pub schema_version: u32,
    pub status: CaptureStatus,
    pub stop_reason: Option<String>,
    pub error: Option<String>,
    pub backend: String,
    pub scope: CaptureScope,
    pub identity: CaptureIdentity,
    pub options: CaptureOptions,
    pub started_unix_ms: String,
    pub ended_unix_ms: Option<String>,
    pub sockets: Vec<SocketEvidence>,
    pub stats: CaptureStats,
    pub packets: Vec<PacketView>,
    pub warnings: Vec<String>,
}

struct Shared {
    view: CaptureView,
    pcap: Vec<u8>,
}

struct Session {
    shared: Arc<Mutex<Shared>>,
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

/// One current session. A new successful Start replaces the previous frozen capture.
/// All operations serialize lifecycle transitions; callers may share this manager in an Arc.
#[derive(Default)]
pub struct CaptureManager {
    session: Mutex<Option<Session>>,
}

impl CaptureManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn start(&self, options: CaptureOptions) -> Result<CaptureView> {
        options.validate()?;
        let mut current = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("capture lifecycle lock poisoned"))?;
        if let Some(session) = current.as_mut() {
            session.reap(false)?;
            if session.worker.is_some() {
                bail!("capture is already running; stop it before starting another");
            }
        }
        #[cfg(not(target_os = "linux"))]
        bail!(
            "real traffic capture requires Linux AF_PACKET and CAP_NET_RAW; no capture was started"
        );
        #[cfg(target_os = "linux")]
        {
            let prepared = linux::Prepared::new(&options)?;
            let now = unix_us()?;
            let scope = if options.endpoint.is_some() {
                CaptureScope::NamespaceEndpoint
            } else {
                CaptureScope::InitialProcessSockets
            };
            let mut warnings = if options.endpoint.is_some() {
                vec![
                    "EXPLICIT NAMESPACE ENDPOINT SCOPE: captures matching TCP/UDP endpoint traffic from ANY process in the current network namespace, including sockets opened after Start. The selected PID provides lifetime/namespace context ONLY; no packet or socket ownership by that PID is inferred. This broader capture may expose other processes' sensitive traffic.".into(),
                    "Endpoint matching checks the literal address and port in either direction across supported interfaces; the protocol selection is explicit. No initial process socket is required or tracked. Selected PID lifetime and network namespace are checked every 250ms and at completion, with a non-atomic race window.".into(),
                ]
            } else {
                vec![
                    "Correlation uses frozen initial TCP/UDP tuples, not PID packet filtering. Matching packets are candidates, not proof this process sent/received them. Shared/inherited sockets and SO_REUSEPORT ownership are not resolved.".into(),
                    "Listener/unconnected sockets match a local port (and address unless wildcard); this includes other processes using that endpoint and newly accepted flows. New unrelated sockets are excluded. Initial sockets are rechecked every 250ms; changes/closure stop capture, with a non-atomic race window.".into(),
                ]
            };
            warnings.extend([
                "Capture requires CAP_NET_RAW in the current network namespace. No elevation, installation, namespace entry or TLS decryption is performed.".into(),
                "All interfaces in this namespace feed the packet socket before user-space filtering; no promiscuous mode is enabled. Unmatched bytes are discarded, not exported. Kernel received/dropped counters become available after Stop and cover this broader stream, not just the selected capture scope. Loopback and multi-interface observations can duplicate packets.".into(),
                "Timestamps are user-space receipt times. Offloads may alter checksums/segmentation. Ethernet/loopback only; IPv4/IPv6 TCP/UDP, up to two VLAN tags; fragments and IPv6 extension headers are not correlated. No stream reassembly; DNS and visible HTTP are packet-local, bounded, best-effort decodes.".into(),
                "Payload previews, decoded layers and PCAP can contain sensitive data. Capture data stays in manager memory until replaced or the manager is dropped; explicit PCAP export returns a copy without clearing the session. Integrations must not log it. Stop freezes the capture; process memory/exports are not encrypted.".into(),
            ]);
            let shared = Arc::new(Mutex::new(Shared {
                pcap: pcap_header(options.snaplen),
                view: CaptureView {
                    schema_version: 1,
                    status: CaptureStatus::Running,
                    stop_reason: None,
                    error: None,
                    backend: "linux_af_packet".into(),
                    scope,
                    identity: prepared.identity.clone(),
                    options: options.clone(),
                    started_unix_ms: (now / 1_000).to_string(),
                    ended_unix_ms: None,
                    sockets: prepared.sockets.clone(),
                    stats: CaptureStats {
                        retained_pcap_bytes: 24,
                        ..Default::default()
                    },
                    packets: Vec::new(),
                    warnings,
                },
            }));
            let stop = Arc::new(AtomicBool::new(false));
            let thread_shared = Arc::clone(&shared);
            let thread_stop = Arc::clone(&stop);
            let worker = std::thread::Builder::new()
                .name("linuxscope-traffic".into())
                .spawn(move || prepared.run(options, thread_shared, thread_stop))
                .context("starting capture worker")?;
            *current = Some(Session {
                shared,
                stop,
                worker: Some(worker),
            });
            current.as_ref().unwrap().view()
        }
    }

    pub fn poll(&self) -> Result<Option<CaptureView>> {
        let mut current = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("capture lifecycle lock poisoned"))?;
        let Some(session) = current.as_mut() else {
            return Ok(None);
        };
        session.reap(false)?;
        session.view().map(Some)
    }

    /// Waits for the owned worker to exit. Idempotent; packets cannot change after this returns.
    pub fn stop(&self) -> Result<CaptureView> {
        let mut current = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("capture lifecycle lock poisoned"))?;
        let session = current.as_mut().context("no capture session")?;
        session.stop.store(true, Ordering::Release);
        session.reap(true)?;
        session.view()
    }

    /// Classic little-endian microsecond PCAP, LINKTYPE_ETHERNET (1). Only frozen captures export.
    pub fn pcap(&self) -> Result<Vec<u8>> {
        let mut current = self
            .session
            .lock()
            .map_err(|_| anyhow::anyhow!("capture lifecycle lock poisoned"))?;
        let session = current.as_mut().context("no capture session")?;
        session.reap(false)?;
        if session.worker.is_some() {
            bail!("stop capture before PCAP export")
        }
        let shared = session
            .shared
            .lock()
            .map_err(|_| anyhow::anyhow!("capture data lock poisoned"))?;
        Ok(shared.pcap.clone())
    }
}

impl Session {
    fn view(&self) -> Result<CaptureView> {
        Ok(self
            .shared
            .lock()
            .map_err(|_| anyhow::anyhow!("capture data lock poisoned"))?
            .view
            .clone())
    }

    fn reap(&mut self, wait: bool) -> Result<()> {
        let terminal = !matches!(
            self.shared
                .lock()
                .map_err(|_| anyhow::anyhow!("capture data lock poisoned"))?
                .view
                .status,
            CaptureStatus::Running
        );
        if self
            .worker
            .as_ref()
            .is_some_and(|worker| wait || terminal || worker.is_finished())
        {
            let worker = self.worker.take().unwrap();
            if worker.join().is_err() {
                let mut shared = self.shared.lock().map_err(|_| {
                    anyhow::anyhow!("capture worker panicked and data lock poisoned")
                })?;
                shared.view.status = CaptureStatus::Failed;
                shared.view.stop_reason = Some("worker_failed".into());
                shared.view.error = Some("capture worker panicked".into());
            }
        }
        Ok(())
    }
}

impl Drop for CaptureManager {
    fn drop(&mut self) {
        let current = self.session.get_mut().unwrap_or_else(|e| e.into_inner());
        if let Some(session) = current {
            session.stop.store(true, Ordering::Release);
            if let Some(worker) = session.worker.take() {
                // Drop cannot report errors, but must join only its own worker.
                let _ = worker.join();
            }
        }
    }
}

#[cfg(target_os = "linux")]
fn unix_us() -> Result<u64> {
    Ok(std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?
        .as_micros()
        .try_into()?)
}

#[cfg(any(target_os = "linux", test))]
fn pcap_header(snaplen: usize) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(24);
    bytes.extend_from_slice(&0xa1b2c3d4u32.to_le_bytes());
    bytes.extend_from_slice(&2u16.to_le_bytes());
    bytes.extend_from_slice(&4u16.to_le_bytes());
    bytes.extend_from_slice(&0u32.to_le_bytes());
    bytes.extend_from_slice(&0u32.to_le_bytes());
    bytes.extend_from_slice(&(snaplen as u32).to_le_bytes());
    bytes.extend_from_slice(&1u32.to_le_bytes());
    bytes
}

#[cfg(any(target_os = "linux", test))]
fn append_record(pcap: &mut Vec<u8>, timestamp_us: u64, wire_len: usize, bytes: &[u8]) {
    for value in [
        (timestamp_us / 1_000_000) as u32,
        (timestamp_us % 1_000_000) as u32,
        bytes.len() as u32,
        wire_len as u32,
    ] {
        pcap.extend_from_slice(&value.to_le_bytes());
    }
    pcap.extend_from_slice(bytes);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_limits_and_never_starts_implicitly() {
        let manager = CaptureManager::new();
        assert!(manager.poll().unwrap().is_none());
        assert!(manager.stop().is_err());
        assert!(manager.pcap().is_err());
        assert!(manager.start(CaptureOptions::default()).is_err());
        let mut options = CaptureOptions {
            pid: 1,
            ..Default::default()
        };
        assert!(options.validate().is_ok());
        for duration in [0, 99, 60_001, u64::MAX] {
            options.duration_ms = duration;
            assert!(options.validate().is_err());
        }
        options.duration_ms = 100;
        options.socket_inode = Some("1 or true".into());
        assert!(options.validate().is_err());
        options.socket_inode = None;
        options.expected_start_ticks = Some("not a lifetime".into());
        assert!(options.validate().is_err());
    }

    #[test]
    fn endpoint_scope_requires_explicit_literal_non_wildcard_selection() {
        let mut options = CaptureOptions {
            pid: 1,
            ..Default::default()
        };
        assert!(options.endpoint.is_none());
        assert!(options.validate().is_ok());
        let endpoint = CaptureEndpoint {
            address: "127.0.0.53".into(),
            port: 53,
            protocol: CaptureProtocol::Both,
        };
        options.endpoint = Some(endpoint.clone());
        assert!(options.validate().is_ok());
        for address in [
            "",
            "localhost",
            "0.0.0.0",
            "::",
            "::ffff:0.0.0.0",
            "127.0.0.1:53",
            "127.0.0.0/8",
            "host 127.0.0.1 or port 53",
            "127.0.0.1; true",
            "fe80::1%lo",
        ] {
            options.endpoint = Some(CaptureEndpoint {
                address: address.into(),
                ..endpoint.clone()
            });
            assert!(
                options.validate().is_err(),
                "accepted invalid endpoint address"
            );
        }
        options.endpoint = Some(CaptureEndpoint {
            address: "::1".into(),
            ..endpoint.clone()
        });
        assert!(options.validate().is_ok());
        options.endpoint.as_mut().unwrap().port = 0;
        assert!(options.validate().is_err());
        options.endpoint = Some(endpoint);
        options.socket_inode = Some("42".into());
        assert!(options.validate().is_err());
    }

    #[test]
    fn pcap_preserves_record_lengths_and_truncation() {
        let mut bytes = pcap_header(128);
        append_record(&mut bytes, 2_000_123, 900, &[0; 128]);
        assert_eq!(&bytes[..4], &[0xd4, 0xc3, 0xb2, 0xa1]);
        assert_eq!(u32::from_le_bytes(bytes[20..24].try_into().unwrap()), 1);
        assert_eq!(u32::from_le_bytes(bytes[24..28].try_into().unwrap()), 2);
        assert_eq!(u32::from_le_bytes(bytes[28..32].try_into().unwrap()), 123);
        assert_eq!(u32::from_le_bytes(bytes[32..36].try_into().unwrap()), 128);
        assert_eq!(u32::from_le_bytes(bytes[36..40].try_into().unwrap()), 900);
        assert_eq!(bytes.len(), 24 + 16 + 128);
    }

    #[cfg(not(target_os = "linux"))]
    #[test]
    fn unsupported_platform_is_explicit() {
        let error = CaptureManager::new()
            .start(CaptureOptions {
                pid: 1,
                ..Default::default()
            })
            .unwrap_err();
        assert!(error.to_string().contains("requires Linux"));
    }
}
