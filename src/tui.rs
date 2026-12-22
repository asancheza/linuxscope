use crate::{collector, model::Snapshot};
use anyhow::{Context, Result, bail};
use crossterm::event::{self, Event, KeyCode, KeyEventKind};
use ratatui::{
    DefaultTerminal,
    layout::{Constraint, Layout},
    style::{Color, Modifier, Style},
    widgets::{Block, Borders, Cell, Paragraph, Row, Table, TableState, Wrap},
};
use std::io::IsTerminal;
use std::time::{Duration, Instant};

pub fn run() -> Result<()> {
    if !std::io::stdin().is_terminal() || !std::io::stdout().is_terminal() {
        bail!("TUI requires an interactive terminal; use `linuxscope snapshot --json` for scripts");
    }
    let initial = collector::snapshot(None)?;
    let mut terminal = ratatui::init();
    let result = event_loop(&mut terminal, initial);
    ratatui::restore();
    result
}

fn event_loop(terminal: &mut DefaultTerminal, mut state: Snapshot) -> Result<()> {
    let mut index = 0usize;
    let mut inspected_pid = None;
    let mut error: Option<String> = None;
    let mut last_refresh = Instant::now();
    let mut scroll = 0u16;
    loop {
        terminal.draw(|frame| {
            let areas = Layout::vertical([
                Constraint::Length(4), Constraint::Min(4), Constraint::Length(4),
            ]).split(frame.area());
            let system = &state.system;
            let header = format!(
                "{} | Linux {} | load {:.2} {:.2} {:.2}\nMemory available {:.0}/{:.0} MiB | {} processes | refresh 2s",
                clean(&system.hostname), clean(&system.kernel),
                system.load_average[0], system.load_average[1], system.load_average[2],
                system.memory_available_bytes as f64 / 1048576.0,
                system.memory_total_bytes as f64 / 1048576.0, state.processes.len());
            frame.render_widget(Paragraph::new(header).block(Block::bordered().title("LinuxScope / live")), areas[0]);
            if let Some(selected) = &state.selected {
                let mut lines = vec![
                    format!("PID {} {} | FDs {} | soft limit {}",
                        selected.process.pid, clean(&selected.process.name), selected.descriptors.len(),
                        selected.fd_soft_limit.as_deref().unwrap_or("unavailable")),
                    "FD    TYPE       DEV:INODE              OFFSET   TARGET".into(),
                ];
                for fd in &selected.descriptors {
                    lines.push(format!("{:<5} {:<10} {}:{}  pos={}  {}",
                        fd.fd, fd.kind, opt(fd.device), opt(fd.inode), opt(fd.position), clean(&fd.target)));
                }
                lines.push(String::new());
                for socket in &selected.sockets {
                    lines.push(format!("FD {} {} {} -> {} {}", socket.fd, socket.protocol,
                        clean(&socket.local), clean(&socket.remote), socket.state));
                }
                lines.push(selected.graph.note.clone());
                lines.extend(selected.warnings.iter().map(|s| format!("WARNING: {}", clean(s))));
                frame.render_widget(Paragraph::new(lines.join("\n")).scroll((scroll, 0))
                    .block(Block::bordered().title("Descriptors / sockets - OFD sharing unknown"))
                    .wrap(Wrap { trim: false }), areas[1]);
            } else {
                let rows = state.processes.iter().map(|p| Row::new(vec![
                    Cell::from(p.pid.to_string()), Cell::from(p.parent_pid.to_string()),
                    Cell::from(clean(&p.name)), Cell::from(p.state.clone()),
                    Cell::from(p.fd_count.map(|n| n.to_string()).unwrap_or("-".into())),
                    Cell::from(format!("{:.1}", p.rss_bytes as f64 / 1048576.0)),
                ]));
                let table = Table::new(rows, [
                    Constraint::Length(8), Constraint::Length(8), Constraint::Min(12),
                    Constraint::Length(7), Constraint::Length(8), Constraint::Length(12),
                ]).header(Row::new(["PID", "PPID", "NAME", "STATE", "FDs", "RSS MiB"])
                    .style(Style::default().add_modifier(Modifier::BOLD)))
                    .row_highlight_style(Style::default().bg(Color::DarkGray))
                    .block(Block::default().borders(Borders::ALL).title("Processes"));
                let mut selection = TableState::default().with_selected(index);
                frame.render_stateful_widget(table, areas[1], &mut selection);
            }
            let message = if let Some(error) = &error {
                format!("Collection error (last successful data retained): {}\nEsc: back | q: quit", clean(error))
            } else {
                let warning = state.warnings.first().map(|w| clean(w)).unwrap_or_default();
                format!("j/k or arrows: select/scroll | Enter: inspect | Esc: back | r: refresh | q: quit\n{} permission/race warnings {}",
                    state.warnings.len(), warning)
            };
            frame.render_widget(Paragraph::new(message).wrap(Wrap { trim: false })
                .block(Block::bordered().title("Controls / data availability")), areas[2]);
        })?;
        if event::poll(Duration::from_millis(100))? {
            let event = event::read()?;
            if let Event::Key(key) = event {
                if key.kind != KeyEventKind::Press {
                    continue;
                }
                match key.code {
                    KeyCode::Char('q') => return Ok(()),
                    KeyCode::Char('c') if key.modifiers.contains(event::KeyModifiers::CONTROL) => {
                        return Ok(());
                    }
                    KeyCode::Down | KeyCode::Char('j') => {
                        if inspected_pid.is_some() {
                            scroll = scroll.saturating_add(1);
                        } else {
                            index = (index + 1).min(state.processes.len().saturating_sub(1));
                        }
                    }
                    KeyCode::Up | KeyCode::Char('k') => {
                        if inspected_pid.is_some() {
                            scroll = scroll.saturating_sub(1);
                        } else {
                            index = index.saturating_sub(1);
                        }
                    }
                    KeyCode::Enter => {
                        if inspected_pid.is_none() {
                            inspected_pid = state.processes.get(index).map(|p| p.pid);
                            scroll = 0;
                            last_refresh = Instant::now() - Duration::from_secs(2);
                        }
                    }
                    KeyCode::Esc => {
                        inspected_pid = None;
                        scroll = 0;
                        last_refresh = Instant::now() - Duration::from_secs(2);
                    }
                    KeyCode::Char('r') => last_refresh = Instant::now() - Duration::from_secs(2),
                    _ => {}
                }
            } else if matches!(event, Event::Resize(_, _)) {
                terminal.autoresize().context("resizing terminal")?;
            }
        }
        if last_refresh.elapsed() >= Duration::from_secs(2) {
            let selected_identity = state.processes.get(index).map(|p| (p.pid, p.start_ticks));
            match collector::snapshot(inspected_pid) {
                Ok(next) => {
                    index = selected_identity
                        .and_then(|id| {
                            next.processes
                                .iter()
                                .position(|p| (p.pid, p.start_ticks) == id)
                        })
                        .unwrap_or(index)
                        .min(next.processes.len().saturating_sub(1));
                    state = next;
                    error = None;
                }
                Err(e) => error = Some(format!("{e:#}")),
            }
            last_refresh = Instant::now();
        }
    }
}

fn opt(value: Option<u64>) -> String {
    value.map(|n| n.to_string()).unwrap_or("-".into())
}

fn clean(text: &str) -> String {
    let mut cleaned = String::new();
    for c in text.chars() {
        if c.is_control() {
            cleaned.extend(c.escape_default());
        } else {
            cleaned.push(c);
        }
    }
    cleaned
}
