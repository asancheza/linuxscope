use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Snapshot {
    pub schema_version: u32,
    pub captured_unix_ms: u128,
    pub system: System,
    pub processes: Vec<Process>,
    pub selected: Option<Inspection>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct System {
    pub hostname: String,
    pub kernel: String,
    pub uptime_seconds: f64,
    pub load_average: [f64; 3],
    pub memory_total_bytes: u64,
    pub memory_available_bytes: u64,
}

#[derive(Debug, Serialize)]
pub struct Process {
    pub pid: u32,
    pub parent_pid: u32,
    #[serde(serialize_with = "decimal")]
    pub start_ticks: u64,
    pub name: String,
    pub state: String,
    pub threads: u64,
    pub rss_bytes: u64,
    pub fd_count: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct Inspection {
    pub process: Process,
    pub executable: Option<String>,
    pub fd_soft_limit: Option<String>,
    pub descriptors: Vec<Descriptor>,
    pub sockets: Vec<Socket>,
    pub graph: ResourceGraph,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Descriptor {
    pub fd: i32,
    pub target: String,
    pub kind: String,
    #[serde(serialize_with = "optional_decimal")]
    pub position: Option<u64>,
    pub flags_octal: Option<String>,
    #[serde(serialize_with = "optional_decimal")]
    pub mount_id: Option<u64>,
    #[serde(serialize_with = "optional_decimal")]
    pub device: Option<u64>,
    #[serde(serialize_with = "optional_decimal")]
    pub inode: Option<u64>,
    pub unlinked: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct Socket {
    pub fd: i32,
    #[serde(serialize_with = "decimal")]
    pub inode: u64,
    pub protocol: String,
    pub local: String,
    pub remote: String,
    pub state: String,
}

fn optional_decimal<S: serde::Serializer>(
    value: &Option<u64>,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    value.map(|n| n.to_string()).serialize(serializer)
}

fn decimal<S: serde::Serializer>(value: &u64, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(&value.to_string())
}

#[derive(Debug, Serialize)]
pub struct ResourceGraph {
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct Node {
    pub id: String,
    pub kind: String,
    pub label: String,
}

#[derive(Debug, Serialize)]
pub struct Edge {
    pub from: String,
    pub to: String,
    pub relation: String,
}

pub fn resource_graph(process: &Process, descriptors: &[Descriptor]) -> ResourceGraph {
    let process_id = format!("process:{}:{}", process.pid, process.start_ticks);
    let mut nodes = vec![Node {
        id: process_id.clone(),
        kind: "process".into(),
        label: format!("{} ({})", process.name, process.pid),
    }];
    let mut edges = Vec::new();
    let mut objects = std::collections::BTreeSet::new();
    for fd in descriptors {
        let fd_id = format!("{process_id}:fd:{}", fd.fd);
        nodes.push(Node {
            id: fd_id.clone(),
            kind: "descriptor".into(),
            label: format!("FD {}", fd.fd),
        });
        edges.push(Edge {
            from: process_id.clone(),
            to: fd_id.clone(),
            relation: "has_descriptor".into(),
        });
        if let (Some(device), Some(inode)) = (fd.device, fd.inode) {
            // anon_inode objects can share an inode without being the same object.
            let object_id = if fd.kind == "anonymous" {
                format!("{fd_id}:anonymous-target")
            } else {
                format!("object:{device}:{inode}")
            };
            if objects.insert(object_id.clone()) {
                nodes.push(Node {
                    id: object_id.clone(),
                    kind: fd.kind.clone(),
                    label: format!("{} (dev {device}, inode {inode})", fd.target),
                });
            }
            edges.push(Edge {
                from: fd_id,
                to: object_id,
                relation: "observed_target_not_ofd_identity".into(),
            });
        }
    }
    ResourceGraph {
        nodes,
        edges,
        note: "FD targets observed via /proc; OFD sharing is unknown. A snapshot is not atomic; inode numbers and FDs can be reused.".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn graph_keys_inodes_by_device_without_inventing_ofds() {
        let mut process = Process {
            pid: 7,
            parent_pid: 1,
            start_ticks: 12,
            name: "test".into(),
            state: "S".into(),
            threads: 1,
            rss_bytes: 0,
            fd_count: Some(3),
        };
        process.start_ticks = u64::MAX;
        let identity = serde_json::to_value(&process).unwrap();
        assert_eq!(identity["start_ticks"], u64::MAX.to_string());
        process.start_ticks = 12;
        let mut descriptors: Vec<_> = [1, 1, 2]
            .into_iter()
            .enumerate()
            .map(|(i, dev)| Descriptor {
                fd: i as i32,
                target: "/file".into(),
                kind: "file".into(),
                position: Some(0),
                flags_octal: None,
                mount_id: None,
                device: Some(dev),
                inode: Some(42),
                unlinked: Some(false),
            })
            .collect();
        let graph = resource_graph(&process, &descriptors);
        assert_eq!(graph.nodes.iter().filter(|n| n.kind == "file").count(), 2);
        assert_eq!(graph.edges.len(), 6);
        assert!(!graph.nodes.iter().any(|n| n.kind == "ofd"));
        descriptors[0].kind = "anonymous".into();
        descriptors[1].kind = "anonymous".into();
        let graph = resource_graph(&process, &descriptors);
        assert_eq!(
            graph.nodes.iter().filter(|n| n.kind == "anonymous").count(),
            2
        );
        descriptors[0].inode = Some(u64::MAX);
        let json = serde_json::to_value(&descriptors[0]).unwrap();
        assert_eq!(json["inode"], u64::MAX.to_string());
    }
}
