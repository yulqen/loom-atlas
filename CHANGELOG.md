## [Unreleased]

### Changed

- The Loom port is configurable through `LEMON_LOOM_PORT` in the server's environment (default 8788); the host stays
  loopback on the selected Machine. Test fixtures bind an ephemeral port, so the suite runs beside a real Loom.

## [0.1.0]

### Added

- Atlas things with permission-checked Pi Roam Machine connections.
- Block search and a responsive Focus neighborhood view with typed edges and click-to-recenter navigation.
- Agent tools for Atlas creation, health, search, neighborhoods, and Machine configuration.
- Locale-formatted Created, Updated, and Last touched timestamps on block cards.
- Draggable and resizable graph cards with keyboard alternatives, bounded geometry, and edges that follow them.
- Verified desktop Pi to amp Radius Machine transport, including Loom SSE streaming.
