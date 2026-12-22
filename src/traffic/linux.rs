use super::{
    CaptureEndpoint, CaptureIdentity, CaptureOptions, CaptureProtocol, CaptureStatus, PacketView,
    Shared, SocketEvidence, append_record, packet, unix_us,
};
use anyhow::{Context, Result, bail};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::{self, Read},
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    os::fd::{AsRawFd, FromRawFd, OwnedFd},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

const MAX_PROC_BYTES: u64 = 4 * 1024 * 1024;
const MAX_FDS: usize = 4096;
const MAX_SOCKETS: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
struct Rule {
    inode: u64,
    protocol: u8,
    local: SocketAddr,
    remote: SocketAddr,
    state: String,
}

struct EndpointRule {
    address: IpAddr,
    port: u16,
    protocol: CaptureProtocol,
}

impl EndpointRule {
    fn new(endpoint: &CaptureEndpoint) -> Result<Self> {
        Ok(Self {
            address: endpoint.parsed_address()?.to_canonical(),
            port: endpoint.port,
            protocol: endpoint.protocol,
        })
    }

    fn matches(&self, flow: &packet::Flow) -> bool {
        let protocol_matches = match self.protocol {
            CaptureProtocol::Tcp => flow.protocol == 6,
            CaptureProtocol::Udp => flow.protocol == 17,
            CaptureProtocol::Both => matches!(flow.protocol, 6 | 17),
        };
        let endpoint_matches = |endpoint: SocketAddr| {
            endpoint.port() == self.port && normalized(endpoint.ip()) == self.address
        };
        protocol_matches && (endpoint_matches(flow.source) || endpoint_matches(flow.destination))
    }
}

fn normalized(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map(IpAddr::V4).unwrap_or(ip),
        _ => ip,
    }
}

impl Rule {
    fn broad(&self) -> bool {
        self.remote.port() == 0 || self.remote.ip().is_unspecified()
    }

    fn matches(&self, flow: &packet::Flow) -> bool {
        if self.protocol != flow.protocol {
            return false;
        }
        let endpoint = |local: SocketAddr, remote: SocketAddr| {
            local.port() == self.local.port()
                && (self.local.ip().is_unspecified()
                    || normalized(local.ip()) == normalized(self.local.ip()))
                && (self.broad()
                    || (remote.port() == self.remote.port()
                        && normalized(remote.ip()) == normalized(self.remote.ip())))
        };
        endpoint(flow.source, flow.destination) || endpoint(flow.destination, flow.source)
    }

    fn evidence(&self) -> SocketEvidence {
        SocketEvidence {
            inode: self.inode.to_string(),
            protocol: if self.protocol == 6 { "tcp" } else { "udp" }.into(),
            local: self.local.to_string(),
            remote: self.remote.to_string(),
            state: self.state.clone(),
            correlation: if self.broad() {
                "listener_or_unconnected_port"
            } else {
                "initial_tuple"
            }
            .into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Namespace {
    device: u64,
    inode: u64,
}

fn namespace(path: impl AsRef<Path>) -> Result<Namespace> {
    let path = path.as_ref();
    let metadata = fs::metadata(path)
        .with_context(|| format!("reading network namespace {}", path.display()))?;
    Ok(Namespace {
        device: metadata.dev(),
        inode: metadata.ino(),
    })
}

fn verify_identity(pid: u32, ticks: &str, expected_ns: &Namespace) -> Result<()> {
    if crate::collector::process(pid)?.start_ticks.to_string() != ticks {
        bail!("target PID {pid} was reused; capture stopped");
    }
    let actual = namespace(format!("/proc/{pid}/ns/net"))?;
    verify_namespace(expected_ns, &actual)?;
    let current = namespace("/proc/thread-self/ns/net")?;
    verify_namespace(expected_ns, &current)
}

fn verify_namespace(expected: &Namespace, actual: &Namespace) -> Result<()> {
    if expected != actual {
        bail!(
            "network namespace mismatch/change; capture will not enter or capture a different namespace"
        );
    }
    Ok(())
}

fn read_bounded(path: &Path) -> Result<String> {
    let mut bytes = Vec::new();
    fs::File::open(path)
        .with_context(|| format!("opening {}", path.display()))?
        .take(MAX_PROC_BYTES + 1)
        .read_to_end(&mut bytes)
        .with_context(|| format!("reading {}", path.display()))?;
    if bytes.len() as u64 > MAX_PROC_BYTES {
        bail!(
            "{} exceeds bounded capture socket-table budget",
            path.display()
        );
    }
    String::from_utf8(bytes).with_context(|| format!("invalid text in {}", path.display()))
}

fn fd_inodes(dir: &Path) -> Result<BTreeSet<u64>> {
    let mut inodes = BTreeSet::new();
    for (count, entry) in fs::read_dir(dir.join("fd"))
        .context("listing target descriptors")?
        .enumerate()
    {
        if count >= MAX_FDS {
            bail!("target exceeds {MAX_FDS} descriptor inspection limit")
        }
        let entry = entry?;
        let target = match fs::read_link(entry.path()) {
            Ok(target) => target,
            Err(error) if error.kind() == io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error).context("reading target descriptor link"),
        };
        if let Some(inode) = target
            .to_str()
            .and_then(|s| s.strip_prefix("socket:["))
            .and_then(|s| s.strip_suffix(']'))
        {
            inodes.insert(inode.parse().context("invalid socket inode")?);
        }
    }
    if inodes.len() > MAX_SOCKETS {
        bail!("target exceeds {MAX_SOCKETS} socket inspection limit")
    }
    Ok(inodes)
}

fn address(text: &str) -> Result<SocketAddr> {
    let (hex, port) = text
        .split_once(':')
        .context("socket endpoint missing port")?;
    let port = u16::from_str_radix(port, 16)?;
    let ip = match hex.len() {
        8 => IpAddr::V4(Ipv4Addr::from(u32::from_str_radix(hex, 16)?.to_ne_bytes())),
        32 => {
            let mut bytes = [0; 16];
            for (index, chunk) in hex.as_bytes().chunks_exact(8).enumerate() {
                let value = u32::from_str_radix(std::str::from_utf8(chunk)?, 16)?;
                bytes[index * 4..index * 4 + 4].copy_from_slice(&value.to_ne_bytes());
            }
            IpAddr::V6(Ipv6Addr::from(bytes))
        }
        _ => bail!("invalid socket address"),
    };
    Ok(SocketAddr::new(ip, port))
}

fn rules(dir: &Path, selected: Option<u64>) -> Result<BTreeMap<u64, Rule>> {
    let inodes = fd_inodes(dir)?;
    if let Some(inode) = selected
        && !inodes.contains(&inode)
    {
        bail!("selected socket inode is no longer held by this process")
    }
    let mut rules = BTreeMap::new();
    for (name, protocol) in [("tcp", 6), ("tcp6", 6), ("udp", 17), ("udp6", 17)] {
        let path = dir.join("net").join(name);
        let text = match read_bounded(&path) {
            Ok(text) => text,
            // IPv6 can be disabled. Other table access/parse errors must not become empty success.
            Err(error)
                if error
                    .downcast_ref::<io::Error>()
                    .is_some_and(|e| e.kind() == io::ErrorKind::NotFound)
                    && name.ends_with('6') =>
            {
                continue;
            }
            Err(error) => return Err(error),
        };
        for line in text.lines().skip(1) {
            let fields: Vec<_> = line.split_whitespace().take(11).collect();
            if fields.len() < 10 {
                bail!("malformed {name} socket row")
            }
            let inode: u64 = fields[9].parse().context("invalid socket table inode")?;
            if !inodes.contains(&inode) || selected.is_some_and(|selected| selected != inode) {
                continue;
            }
            let local = address(fields[1])?;
            if local.port() == 0 {
                continue;
            }
            rules.insert(
                inode,
                Rule {
                    inode,
                    protocol,
                    local,
                    remote: address(fields[2])?,
                    state: if protocol == 6 && fields[3] == "0A" {
                        "LISTEN".into()
                    } else {
                        format!("proc_state_{}", fields[3])
                    },
                },
            );
        }
    }
    Ok(rules)
}

pub(super) struct Prepared {
    socket: OwnedFd,
    pub identity: CaptureIdentity,
    pub sockets: Vec<SocketEvidence>,
    namespace: Namespace,
    initial_rules: BTreeMap<u64, Rule>,
    endpoint: Option<EndpointRule>,
    proc_dir: PathBuf,
}

impl Prepared {
    pub fn new(options: &CaptureOptions) -> Result<Self> {
        let process = crate::collector::process(options.pid)?;
        let ticks = process.start_ticks.to_string();
        if options
            .expected_start_ticks
            .as_ref()
            .is_some_and(|expected| expected != &ticks)
        {
            bail!("target PID lifetime differs from expected_start_ticks; capture not started");
        }
        let proc_dir = PathBuf::from(format!("/proc/{}", options.pid));
        let ns = namespace(proc_dir.join("ns/net"))?;
        verify_identity(options.pid, &ticks, &ns)?;
        let selected = options
            .socket_inode
            .as_ref()
            .map(|n| n.parse::<u64>())
            .transpose()?;
        let endpoint = options
            .endpoint
            .as_ref()
            .map(EndpointRule::new)
            .transpose()?;
        let initial_rules = if endpoint.is_some() {
            BTreeMap::new()
        } else {
            rules(&proc_dir, selected)?
        };
        if endpoint.is_none() && initial_rules.is_empty() {
            bail!("no eligible bound TCP/UDP sockets for target/selection; capture not started");
        }
        // AF_PACKET is created in this thread's namespace, not implicitly in the target PID's.
        let fd = unsafe {
            libc::socket(
                libc::AF_PACKET,
                libc::SOCK_RAW | libc::SOCK_NONBLOCK | libc::SOCK_CLOEXEC,
                (libc::ETH_P_ALL as u16).to_be() as i32,
            )
        };
        if fd < 0 {
            return Err(io::Error::last_os_error()).context("opening Linux AF_PACKET socket (requires CAP_NET_RAW in this namespace; no privilege escalation attempted)");
        }
        // Own the descriptor immediately so every subsequent failure closes it.
        let socket = unsafe { OwnedFd::from_raw_fd(fd) };
        let receive_buffer: libc::c_int = 262_144;
        if unsafe {
            libc::setsockopt(
                fd,
                libc::SOL_SOCKET,
                libc::SO_RCVBUF,
                (&receive_buffer as *const libc::c_int).cast(),
                std::mem::size_of_val(&receive_buffer) as libc::socklen_t,
            )
        } < 0
        {
            return Err(io::Error::last_os_error())
                .context("setting bounded packet receive buffer");
        }
        verify_identity(options.pid, &ticks, &ns)?;
        if endpoint.is_none() {
            let current_rules = rules(&proc_dir, selected)?;
            for (inode, rule) in &initial_rules {
                if current_rules.get(inode) != Some(rule) {
                    bail!(
                        "target socket changed while starting capture; retry with a fresh selection"
                    );
                }
            }
        }
        Ok(Self {
            socket,
            identity: CaptureIdentity {
                pid: options.pid,
                start_ticks: ticks,
                network_namespace: format!("{}:{}", ns.device, ns.inode),
            },
            sockets: initial_rules.values().map(Rule::evidence).collect(),
            namespace: ns,
            initial_rules,
            endpoint,
            proc_dir,
        })
    }

    fn check_target(&self) -> Result<()> {
        verify_identity(
            self.identity.pid,
            &self.identity.start_ticks,
            &self.namespace,
        )?;
        if self.endpoint.is_some() {
            return Ok(());
        }
        let current = rules(&self.proc_dir, None)?;
        for (inode, initial) in &self.initial_rules {
            let Some(rule) = current.get(inode) else {
                bail!("initial socket {inode} closed/unavailable; capture stopped")
            };
            // TCP state transitions are normal. Endpoint changes are not evidence of the original flow.
            if rule.protocol != initial.protocol
                || rule.local != initial.local
                || rule.remote != initial.remote
            {
                bail!("initial socket {inode} endpoints changed; capture stopped");
            }
        }
        verify_identity(
            self.identity.pid,
            &self.identity.start_ticks,
            &self.namespace,
        )
    }

    pub fn run(self, options: CaptureOptions, shared: Arc<Mutex<Shared>>, stop: Arc<AtomicBool>) {
        let result = self
            .capture(&options, &shared, &stop)
            .and_then(|reason| self.check_target().map(|()| reason));
        let stats = self.statistics();
        drop(self.socket);
        if let Ok(mut shared) = shared.lock() {
            match result {
                Ok(reason) => {
                    shared.view.status = CaptureStatus::Stopped;
                    shared.view.stop_reason = Some(reason.into());
                    shared.view.stats.limit_reached =
                        matches!(reason, "duration_limit" | "packet_limit" | "byte_limit");
                }
                Err(error) => {
                    shared.view.status = CaptureStatus::Failed;
                    shared.view.stop_reason = Some("backend_or_target_failed".into());
                    shared.view.error = Some(format!("{error:#}"));
                }
            }
            match stats {
                Ok((received, dropped)) => {
                    shared.view.stats.kernel_received = Some(received);
                    shared.view.stats.kernel_dropped = Some(dropped);
                }
                Err(error) => {
                    shared.view.status = CaptureStatus::Failed;
                    shared.view.error = Some(format!(
                        "{}packet statistics unavailable: {error:#}",
                        shared
                            .view
                            .error
                            .as_ref()
                            .map(|e| format!("{e}; "))
                            .unwrap_or_default()
                    ));
                }
            }
            match unix_us() {
                Ok(now) => shared.view.ended_unix_ms = Some((now / 1_000).to_string()),
                Err(error) => {
                    shared.view.status = CaptureStatus::Failed;
                    shared.view.error =
                        Some(format!("capture end timestamp unavailable: {error:#}"));
                }
            }
        }
    }

    fn statistics(&self) -> Result<(u64, u64)> {
        let mut stats = libc::tpacket_stats {
            tp_packets: 0,
            tp_drops: 0,
        };
        let mut length = std::mem::size_of_val(&stats) as libc::socklen_t;
        let result = unsafe {
            libc::getsockopt(
                self.socket.as_raw_fd(),
                libc::SOL_PACKET,
                libc::PACKET_STATISTICS,
                (&mut stats as *mut libc::tpacket_stats).cast(),
                &mut length,
            )
        };
        if result < 0 {
            return Err(io::Error::last_os_error()).context("reading packet statistics");
        }
        if length as usize != std::mem::size_of_val(&stats) {
            bail!("unexpected packet statistics size")
        }
        Ok((stats.tp_packets as u64, stats.tp_drops as u64))
    }

    fn capture(
        &self,
        options: &CaptureOptions,
        shared: &Mutex<Shared>,
        stop: &AtomicBool,
    ) -> Result<&'static str> {
        let start = Instant::now();
        let deadline = start + Duration::from_millis(options.duration_ms);
        let mut next_check = start;
        let mut buffer = vec![0u8; options.snaplen];
        loop {
            if stop.load(Ordering::Acquire) {
                return Ok("explicit_stop");
            }
            if Instant::now() >= deadline {
                self.check_target()?;
                return Ok("duration_limit");
            }
            if Instant::now() >= next_check {
                self.check_target()?;
                next_check = Instant::now() + Duration::from_millis(250);
            }
            let mut poll_fd = libc::pollfd {
                fd: self.socket.as_raw_fd(),
                events: libc::POLLIN,
                revents: 0,
            };
            let remaining = deadline
                .saturating_duration_since(Instant::now())
                .as_millis()
                .min(25) as i32;
            let ready = unsafe { libc::poll(&mut poll_fd, 1, remaining) };
            if ready < 0 {
                let error = io::Error::last_os_error();
                if error.kind() == io::ErrorKind::Interrupted {
                    continue;
                }
                return Err(error).context("polling capture socket");
            }
            if ready == 0 {
                continue;
            }
            if poll_fd.revents & (libc::POLLERR | libc::POLLHUP | libc::POLLNVAL) != 0 {
                bail!("capture socket poll error: {}", poll_fd.revents)
            }
            let mut link: libc::sockaddr_ll = unsafe { std::mem::zeroed() };
            let mut address_len = std::mem::size_of_val(&link) as libc::socklen_t;
            let length = unsafe {
                libc::recvfrom(
                    self.socket.as_raw_fd(),
                    buffer.as_mut_ptr().cast(),
                    buffer.len(),
                    libc::MSG_TRUNC,
                    (&mut link as *mut libc::sockaddr_ll).cast(),
                    &mut address_len,
                )
            };
            if length < 0 {
                let error = io::Error::last_os_error();
                if matches!(
                    error.kind(),
                    io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted
                ) {
                    continue;
                }
                return Err(error).context("receiving packet");
            }
            if stop.load(Ordering::Acquire) {
                return Ok("explicit_stop");
            }
            if Instant::now() >= deadline {
                return Ok("duration_limit");
            }
            let wire_len = length as usize;
            let timestamp = unix_us()?;
            let captured_len = wire_len.min(buffer.len());
            let bytes = &buffer[..captured_len];
            let mut state = shared
                .lock()
                .map_err(|_| anyhow::anyhow!("capture data lock poisoned"))?;
            // Non-Ethernet hardware headers must never be exported as LINKTYPE_ETHERNET.
            if !matches!(link.sll_hatype, 1 | 772) {
                state.view.stats.unsupported_link_packets += 1;
                continue;
            }
            let decoded = packet::decode(bytes, options.payload_preview_bytes);
            let Some(flow) = decoded.flow else {
                state.view.stats.unmatched_packets += 1;
                continue;
            };
            let (matched, correlation) = if let Some(endpoint) = &self.endpoint {
                if !endpoint.matches(&flow) {
                    state.view.stats.unmatched_packets += 1;
                    continue;
                }
                (Vec::new(), "namespace_endpoint")
            } else {
                let rules: Vec<_> = self
                    .initial_rules
                    .values()
                    .filter(|rule| rule.matches(&flow))
                    .collect();
                if rules.is_empty() {
                    state.view.stats.unmatched_packets += 1;
                    continue;
                }
                let correlation = if rules.iter().any(|rule| rule.broad()) {
                    "listener_or_unconnected_port"
                } else {
                    "initial_tuple"
                };
                (
                    rules.iter().map(|rule| rule.inode.to_string()).collect(),
                    correlation,
                )
            };
            if state.pcap.len() + 16 + captured_len > options.max_bytes {
                state.view.stats.limit_reached = true;
                return Ok("byte_limit");
            }
            append_record(&mut state.pcap, timestamp, wire_len, bytes);
            let index = state.view.packets.len();
            state.view.packets.push(PacketView {
                index,
                received_unix_us: timestamp.to_string(),
                elapsed_us: start.elapsed().as_micros().try_into()?,
                interface_index: link.sll_ifindex,
                direction: if link.sll_pkttype == libc::PACKET_OUTGOING {
                    "outgoing"
                } else {
                    "incoming_or_other"
                }
                .into(),
                wire_len,
                captured_len,
                truncated: wire_len > captured_len,
                correlation: correlation.into(),
                matched_socket_inodes: matched,
                layers: decoded.layers,
                payload_preview_hex: decoded.preview,
                warnings: decoded.warnings,
            });
            state.view.stats.retained_packets += 1;
            state.view.stats.retained_pcap_bytes = state.pcap.len();
            if wire_len > captured_len {
                state.view.stats.truncated_packets += 1
            }
            if state.view.stats.retained_packets >= options.max_packets {
                state.view.stats.limit_reached = true;
                return Ok("packet_limit");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoint_matches_literal_address_port_and_protocol_in_both_directions() {
        let mut endpoint = EndpointRule::new(&CaptureEndpoint {
            address: "127.0.0.53".into(),
            port: 53,
            protocol: CaptureProtocol::Udp,
        })
        .unwrap();
        let mut flow = packet::Flow {
            protocol: 17,
            source: "127.0.0.1:32100".parse().unwrap(),
            destination: "127.0.0.53:53".parse().unwrap(),
        };
        assert!(endpoint.matches(&flow));
        std::mem::swap(&mut flow.source, &mut flow.destination);
        assert!(endpoint.matches(&flow));
        flow.source.set_port(54);
        assert!(!endpoint.matches(&flow));
        flow.source = "127.0.0.54:53".parse().unwrap();
        assert!(!endpoint.matches(&flow));
        flow.source = "127.0.0.53:53".parse().unwrap();
        flow.protocol = 6;
        assert!(!endpoint.matches(&flow));
        endpoint.protocol = CaptureProtocol::Tcp;
        assert!(endpoint.matches(&flow));
        endpoint.protocol = CaptureProtocol::Both;
        assert!(endpoint.matches(&flow));
        flow.protocol = 17;
        assert!(endpoint.matches(&flow));
        flow.protocol = 1;
        assert!(!endpoint.matches(&flow));
        let ipv6 = EndpointRule::new(&CaptureEndpoint {
            address: "::1".into(),
            port: 53,
            protocol: CaptureProtocol::Both,
        })
        .unwrap();
        flow.protocol = 17;
        flow.source = "[::1]:53".parse().unwrap();
        assert!(ipv6.matches(&flow));
        assert!(!endpoint.matches(&flow));
        let mapped = EndpointRule::new(&CaptureEndpoint {
            address: "::ffff:127.0.0.53".into(),
            port: 53,
            protocol: CaptureProtocol::Udp,
        })
        .unwrap();
        flow.source = "127.0.0.53:53".parse().unwrap();
        assert!(mapped.matches(&flow));
    }

    #[test]
    fn distinguishes_tuple_candidates_from_listener_breadth() {
        let mut rule = Rule {
            inode: 1,
            protocol: 6,
            local: "127.0.0.1:1000".parse().unwrap(),
            remote: "127.0.0.1:2000".parse().unwrap(),
            state: "ESTABLISHED".into(),
        };
        let mut flow = packet::Flow {
            protocol: 6,
            source: rule.local,
            destination: rule.remote,
        };
        assert!(rule.matches(&flow));
        std::mem::swap(&mut flow.source, &mut flow.destination);
        assert!(rule.matches(&flow));
        flow.source.set_port(3000);
        assert!(!rule.matches(&flow));
        rule.remote = "0.0.0.0:0".parse().unwrap();
        assert!(rule.matches(&flow));
        assert_eq!(rule.evidence().correlation, "listener_or_unconnected_port");
        flow.protocol = 17;
        assert!(!rule.matches(&flow));
    }

    #[test]
    fn namespace_mismatch_is_never_accepted() {
        assert!(
            verify_namespace(
                &Namespace {
                    device: 1,
                    inode: 2
                },
                &Namespace {
                    device: 1,
                    inode: 3
                }
            )
            .is_err()
        );
    }

    #[test]
    fn reads_only_owned_socket_rows_with_bounded_proc_budget() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        fs::create_dir(temp.path().join("fd")).unwrap();
        fs::create_dir(temp.path().join("net")).unwrap();
        symlink("socket:[42]", temp.path().join("fd/4")).unwrap();
        for name in ["tcp", "udp"] {
            fs::write(temp.path().join("net").join(name), "header\n").unwrap();
        }
        fs::write(temp.path().join("net/tcp"), "header\n0: 0100007F:1F90 00000000:0000 0A 0:0 00:0 0 0 0 42\n0: 0100007F:1F91 00000000:0000 0A 0:0 00:0 0 0 0 99\n").unwrap();
        let found = rules(temp.path(), Some(42)).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[&42].local.to_string(), "127.0.0.1:8080");
        assert!(rules(temp.path(), Some(99)).is_err());
        fs::File::create(temp.path().join("oversize"))
            .unwrap()
            .set_len(MAX_PROC_BYTES + 1)
            .unwrap();
        assert!(read_bounded(&temp.path().join("oversize")).is_err());
    }
}
