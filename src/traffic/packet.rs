use super::PacketLayer;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Flow {
    pub protocol: u8,
    pub source: SocketAddr,
    pub destination: SocketAddr,
}

pub(super) struct Decoded {
    pub flow: Option<Flow>,
    pub layers: Vec<PacketLayer>,
    pub preview: String,
    pub warnings: Vec<String>,
}

fn layer(name: &str, values: &[(&str, String)]) -> PacketLayer {
    PacketLayer {
        name: name.into(),
        fields: values
            .iter()
            .map(|(k, v)| (k.to_string(), v.clone()))
            .collect(),
    }
}

fn word(bytes: &[u8], offset: usize) -> u16 {
    u16::from_be_bytes([bytes[offset], bytes[offset + 1]])
}

fn dword(bytes: &[u8], offset: usize) -> u32 {
    u32::from_be_bytes(bytes[offset..offset + 4].try_into().unwrap())
}

pub(super) fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        write!(&mut output, "{byte:02x}").unwrap();
    }
    output
}

pub(super) fn decode(bytes: &[u8], preview_bytes: usize) -> Decoded {
    let mut result = Decoded {
        flow: None,
        layers: Vec::new(),
        preview: String::new(),
        warnings: Vec::new(),
    };
    if bytes.len() < 14 {
        result.warnings.push("truncated Ethernet header".into());
        return result;
    }
    result.layers.push(layer(
        "ethernet",
        &[
            ("destination", hex(&bytes[..6])),
            ("source", hex(&bytes[6..12])),
            ("ether_type", format!("0x{:04x}", word(bytes, 12))),
        ],
    ));
    let mut kind = word(bytes, 12);
    let mut offset = 14;
    for _ in 0..2 {
        if !matches!(kind, 0x8100 | 0x88a8) {
            break;
        }
        if bytes.len() < offset + 4 {
            result.warnings.push("truncated VLAN header".into());
            return result;
        }
        result.layers.push(layer(
            "vlan",
            &[("id", (word(bytes, offset) & 0x0fff).to_string())],
        ));
        kind = word(bytes, offset + 2);
        offset += 4;
    }
    let ip = &bytes[offset..];
    let (source, destination, protocol, transport) = match kind {
        0x0800 => {
            if ip.len() < 20 || ip[0] >> 4 != 4 {
                result
                    .warnings
                    .push("truncated or invalid IPv4 header".into());
                return result;
            }
            let header_len = (ip[0] as usize & 15) * 4;
            let length = word(ip, 2) as usize;
            if header_len < 20 || header_len > ip.len() || length < header_len {
                result
                    .warnings
                    .push("invalid/truncated IPv4 lengths".into());
                return result;
            }
            let source = IpAddr::V4(Ipv4Addr::new(ip[12], ip[13], ip[14], ip[15]));
            let destination = IpAddr::V4(Ipv4Addr::new(ip[16], ip[17], ip[18], ip[19]));
            result.layers.push(layer(
                "ipv4",
                &[
                    ("source", source.to_string()),
                    ("destination", destination.to_string()),
                    ("ttl", ip[8].to_string()),
                    ("protocol", ip[9].to_string()),
                    ("total_length", length.to_string()),
                    ("identification", word(ip, 4).to_string()),
                    ("flags_fragment_offset", format!("0x{:04x}", word(ip, 6))),
                ],
            ));
            if word(ip, 6) & 0x3fff != 0 {
                result
                    .warnings
                    .push("IPv4 fragments are not reassembled or correlated".into());
                return result;
            }
            if length > ip.len() {
                result
                    .warnings
                    .push("IPv4 packet truncated by snaplen or source".into())
            }
            (
                source,
                destination,
                ip[9],
                &ip[header_len..length.min(ip.len())],
            )
        }
        0x86dd => {
            if ip.len() < 40 || ip[0] >> 4 != 6 {
                result
                    .warnings
                    .push("truncated or invalid IPv6 header".into());
                return result;
            }
            let source = IpAddr::V6(Ipv6Addr::from(<[u8; 16]>::try_from(&ip[8..24]).unwrap()));
            let destination =
                IpAddr::V6(Ipv6Addr::from(<[u8; 16]>::try_from(&ip[24..40]).unwrap()));
            let length = word(ip, 4) as usize;
            result.layers.push(layer(
                "ipv6",
                &[
                    ("source", source.to_string()),
                    ("destination", destination.to_string()),
                    ("hop_limit", ip[7].to_string()),
                    ("next_header", ip[6].to_string()),
                    ("payload_length", length.to_string()),
                ],
            ));
            if !matches!(ip[6], 6 | 17) {
                result
                    .warnings
                    .push("IPv6 extension headers/other protocols are not correlated".into());
                return result;
            }
            if length == 0 {
                result
                    .warnings
                    .push("IPv6 jumbograms are not supported".into());
                return result;
            }
            if length + 40 > ip.len() {
                result
                    .warnings
                    .push("IPv6 packet truncated by snaplen or source".into())
            }
            (
                source,
                destination,
                ip[6],
                &ip[40..(40 + length).min(ip.len())],
            )
        }
        _ => return result,
    };
    let payload = match protocol {
        6 => {
            if transport.len() < 20 {
                result.warnings.push("truncated TCP header".into());
                return result;
            }
            let header_len = (transport[12] >> 4) as usize * 4;
            if header_len < 20 || header_len > transport.len() {
                result
                    .warnings
                    .push("invalid/truncated TCP header length".into());
                return result;
            }
            result.layers.push(layer(
                "tcp",
                &[
                    ("source_port", word(transport, 0).to_string()),
                    ("destination_port", word(transport, 2).to_string()),
                    ("sequence", dword(transport, 4).to_string()),
                    ("acknowledgment", dword(transport, 8).to_string()),
                    ("flags", format!("0x{:03x}", word(transport, 12) & 0x1ff)),
                    ("window", word(transport, 14).to_string()),
                ],
            ));
            &transport[header_len..]
        }
        17 => {
            if transport.len() < 8 || word(transport, 4) < 8 {
                result.warnings.push("invalid/truncated UDP header".into());
                return result;
            }
            let length = word(transport, 4) as usize;
            if length > transport.len() {
                result.warnings.push("UDP payload truncated".into())
            }
            result.layers.push(layer(
                "udp",
                &[
                    ("source_port", word(transport, 0).to_string()),
                    ("destination_port", word(transport, 2).to_string()),
                    ("length", length.to_string()),
                ],
            ));
            &transport[8..length.min(transport.len())]
        }
        _ => return result,
    };
    let flow = Flow {
        protocol,
        source: SocketAddr::new(source, word(transport, 0)),
        destination: SocketAddr::new(destination, word(transport, 2)),
    };
    result.preview = hex(&payload[..payload.len().min(preview_bytes.min(512))]);
    if flow.source.port() == 53 || flow.destination.port() == 53 {
        let dns = if protocol == 6 {
            if payload.len() >= 2 && payload.len() >= word(payload, 0) as usize + 2 {
                Some(&payload[2..2 + word(payload, 0) as usize])
            } else {
                result.warnings.push(
                    "DNS over TCP requires a complete message in this packet; no reassembly".into(),
                );
                None
            }
        } else {
            Some(payload)
        };
        if let Some(dns) = dns {
            match decode_dns(dns) {
                Ok(layer) => result.layers.push(layer),
                Err(error) => result.warnings.push(error.into()),
            }
        }
    } else if protocol == 6
        && let Some(http) = decode_http(payload)
    {
        result.layers.push(http)
    }
    result.flow = Some(flow);
    result
}

fn dns_name(bytes: &[u8], start: usize) -> Result<(String, usize), &'static str> {
    let mut offset = start;
    let mut end = None;
    let mut output = String::new();
    // Both compression chains and label walks are bounded, including malicious cycles.
    for _ in 0..128 {
        let length = *bytes.get(offset).ok_or("truncated DNS name")? as usize;
        if length == 0 {
            return Ok((output, end.unwrap_or(offset + 1)));
        }
        if length & 0xc0 == 0xc0 {
            let next = *bytes.get(offset + 1).ok_or("truncated DNS pointer")? as usize;
            end.get_or_insert(offset + 2);
            offset = ((length & 0x3f) << 8) | next;
            continue;
        }
        if length > 63 {
            return Err("unsupported DNS label");
        }
        let label = bytes
            .get(offset + 1..offset + 1 + length)
            .ok_or("truncated DNS label")?;
        if !output.is_empty() {
            output.push('.')
        }
        for &byte in label {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_') {
                output.push(byte as char);
            } else {
                use std::fmt::Write;
                write!(output, "\\x{byte:02x}").unwrap();
            }
        }
        if output.len() > 255 {
            return Err("DNS name exceeds display limit");
        }
        offset += length + 1;
    }
    Err("DNS compression/label traversal limit reached")
}

fn decode_dns(bytes: &[u8]) -> Result<PacketLayer, &'static str> {
    if bytes.len() < 12 {
        return Err("truncated DNS header");
    }
    let mut output = layer(
        "dns",
        &[
            ("id", word(bytes, 0).to_string()),
            ("flags", format!("0x{:04x}", word(bytes, 2))),
            ("question_count", word(bytes, 4).to_string()),
            ("answer_count", word(bytes, 6).to_string()),
            ("authority_count", word(bytes, 8).to_string()),
            ("additional_count", word(bytes, 10).to_string()),
            (
                "scope",
                "packet-local; at most 8 questions and 8 answers displayed".into(),
            ),
        ],
    );
    let mut offset = 12;
    let questions = word(bytes, 4);
    for index in 0..questions.min(8) {
        let (name, end) = dns_name(bytes, offset)?;
        if bytes.len() < end + 4 {
            return Err("truncated DNS question");
        }
        output.fields.insert(
            format!("question_{index}"),
            format!(
                "{name} type={} class={}",
                word(bytes, end),
                word(bytes, end + 2)
            ),
        );
        offset = end + 4;
    }
    if questions > 8 {
        output.fields.insert(
            "truncated_display".into(),
            "question display limit reached; answers not decoded".into(),
        );
        return Ok(output);
    }
    for index in 0..word(bytes, 6).min(8) {
        let (name, end) = dns_name(bytes, offset)?;
        if bytes.len() < end + 10 {
            return Err("truncated DNS answer");
        }
        let kind = word(bytes, end);
        let length = word(bytes, end + 8) as usize;
        offset = end + 10;
        let data = bytes
            .get(offset..offset + length)
            .ok_or("truncated DNS answer data")?;
        let value = match (kind, data.len()) {
            (1, 4) => Ipv4Addr::new(data[0], data[1], data[2], data[3]).to_string(),
            (28, 16) => Ipv6Addr::from(<[u8; 16]>::try_from(data).unwrap()).to_string(),
            (5, _) => dns_name(bytes, offset)?.0,
            _ => format!("{} bytes (not decoded)", data.len()),
        };
        output.fields.insert(
            format!("answer_{index}"),
            format!("{name} type={kind} ttl={} {value}", dword(bytes, end + 4)),
        );
        offset += length;
    }
    Ok(output)
}

fn decode_http(payload: &[u8]) -> Option<PacketLayer> {
    let prefix = [
        b"HTTP/1.".as_slice(),
        b"GET ",
        b"POST ",
        b"PUT ",
        b"DELETE ",
        b"HEAD ",
        b"OPTIONS ",
        b"PATCH ",
        b"CONNECT ",
        b"TRACE ",
    ];
    if !prefix.iter().any(|prefix| payload.starts_with(prefix)) {
        return None;
    }
    let end = payload
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .map(|p| p + 4);
    let bounded = &payload[..end.unwrap_or(payload.len()).min(2048)];
    let text = String::from_utf8_lossy(bounded);
    let mut lines = text.split("\r\n");
    let mut output = layer(
        "http",
        &[
            ("start_line", lines.next()?.chars().take(512).collect()),
            (
                "scope",
                "visible HTTP/1 prefix in one packet; no reassembly/decryption".into(),
            ),
            (
                "headers_complete",
                end.is_some_and(|n| n <= 2048).to_string(),
            ),
        ],
    );
    for (index, line) in lines.take(16).enumerate() {
        if line.is_empty() {
            break;
        }
        output
            .fields
            .insert(format!("header_{index}"), line.chars().take(512).collect());
    }
    Some(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frame(protocol: u8, payload: &[u8]) -> Vec<u8> {
        let mut bytes = vec![0; 14 + 20 + if protocol == 6 { 20 } else { 8 }];
        bytes[12..14].copy_from_slice(&0x0800u16.to_be_bytes());
        bytes[14] = 0x45;
        let length = (bytes.len() - 14 + payload.len()) as u16;
        bytes[16..18].copy_from_slice(&length.to_be_bytes());
        bytes[23] = protocol;
        bytes[26..30].copy_from_slice(&[127, 0, 0, 1]);
        bytes[30..34].copy_from_slice(&[127, 0, 0, 1]);
        bytes[34..36].copy_from_slice(&12345u16.to_be_bytes());
        bytes[36..38].copy_from_slice(&80u16.to_be_bytes());
        if protocol == 6 {
            bytes[46] = 0x50
        } else {
            bytes[38..40].copy_from_slice(&((8 + payload.len()) as u16).to_be_bytes());
        }
        bytes.extend_from_slice(payload);
        bytes
    }

    #[test]
    fn decodes_http_layers_without_reassembly_or_unbounded_payload() {
        let bytes = frame(
            6,
            b"GET /controlled HTTP/1.1\r\nHost: test\r\n\r\nsecret-body",
        );
        let decoded = decode(&bytes, 4);
        assert_eq!(decoded.flow.unwrap().destination.port(), 80);
        assert_eq!(decoded.preview.len(), 8);
        assert_eq!(
            decoded
                .layers
                .iter()
                .map(|l| l.name.as_str())
                .collect::<Vec<_>>(),
            ["ethernet", "ipv4", "tcp", "http"]
        );
        assert_eq!(
            decoded.layers.last().unwrap().fields["headers_complete"],
            "true"
        );
        for n in 0..bytes.len() {
            let _ = decode(&bytes[..n], 512);
        }
        let tls = decode(&frame(6, &[0x16, 0x03, 0x03, 0, 0]), 0);
        assert!(!tls.layers.iter().any(|l| l.name == "http"));
    }

    #[test]
    fn dns_compression_cycles_and_truncation_are_bounded() {
        let mut dns = vec![0; 12];
        dns[4..6].copy_from_slice(&1u16.to_be_bytes());
        dns.extend_from_slice(b"\x07example\x04test\0\0\x01\0\x01");
        let mut bytes = frame(17, &dns);
        bytes[36..38].copy_from_slice(&53u16.to_be_bytes());
        let result = decode(&bytes, 0);
        assert!(result.layers.last().unwrap().fields["question_0"].contains("example.test"));
        assert!(dns_name(&[0xc0, 0], 0).is_err());
        for n in 0..dns.len() {
            let _ = decode_dns(&dns[..n]);
        }
        dns.extend_from_slice(&[0xff; 4096]);
        assert!(decode_dns(&dns).is_ok());
    }

    #[test]
    fn rejects_fragment_correlation_and_padding_as_payload() {
        let mut bytes = frame(17, b"abc");
        bytes.extend_from_slice(&[0xff; 20]);
        assert_eq!(decode(&bytes, 512).preview, "616263");
        bytes[20] = 0x20;
        let result = decode(&bytes, 512);
        assert!(result.flow.is_none());
        assert!(result.warnings[0].contains("fragments"));
    }

    #[test]
    fn ipv6_and_vlan_are_decoded_and_extensions_are_not_guessed() {
        let mut bytes = vec![0; 14 + 40 + 8];
        bytes[12..14].copy_from_slice(&0x86ddu16.to_be_bytes());
        bytes[14] = 0x60;
        bytes[18..20].copy_from_slice(&8u16.to_be_bytes());
        bytes[20] = 17;
        bytes[53] = 1;
        bytes[54..56].copy_from_slice(&100u16.to_be_bytes());
        bytes[56..58].copy_from_slice(&200u16.to_be_bytes());
        bytes[58..60].copy_from_slice(&8u16.to_be_bytes());
        assert!(decode(&bytes, 0).flow.is_some());
        bytes[20] = 44;
        assert!(decode(&bytes, 0).flow.is_none());
        bytes[20] = 17;
        bytes[12..14].copy_from_slice(&0x8100u16.to_be_bytes());
        bytes.splice(14..14, [0, 42, 0x86, 0xdd]);
        assert_eq!(decode(&bytes, 0).layers[1].fields["id"], "42");
    }
}
