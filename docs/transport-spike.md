# Transport spike results

The first Loom Atlas spike tested the real path:

```text
plugin server on the desktop Pi
  → amp Radius Machine connection
  → HTTP originating on amp
  → Loom at 127.0.0.1:8788 on amp
```

All operations were read-only GET requests. No notes, blocks, or edges were created or changed.

## Verified

- **Health:** returned `{"ok":true,"service":"loom"}` through amp's Radius Machine connection.
- **Blocks:** returned real block summaries through the same connection.
- **Neighborhood:** a depth-2 request returned the focal block plus 3 incoming edges, 1 outgoing edge, 49 second-hop
  blocks, and 54 second-hop edges.
- **SSE:** `/api/events` returned `text/event-stream` headers and an actual 32-byte stream chunk within a three-second
  probe. The Machine fetch does not simply buffer the whole stream before resolving.
- **Plugin checks:** formatting, TypeScript, Biome, `pi-roam plugin check`, and seven client tests pass.

## What this means

The proposed one-Pi architecture works for the initial Focus view and for filtered block reads. SSE is viable through
the Radius Machine connection, so a companion service is not needed just for transport.

The temporary `loom-atlas-spike` command is owner-only scaffolding over Pi's private local socket. It is not a public
HTTP endpoint. The next implementation step is to replace it with a configured Loom connection kind and Atlas views.
Those methods must check the caller's access to the selected Machine before using the server's trusted Machine
connection.

## Remaining data limitation

Loom's block search currently caps results at 200 and has no offset. That is enough for an initial spike and for
selected neighborhoods, but not a robust whole-graph snapshot as the graph grows. Whole-graph Atlas views will need
carefully composed filtered queries, a separate read-only projection, or eventually a small Loom API addition. The
transport spike did not require any Loom or heebiejeebie changes.
