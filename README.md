# WebMPC — Co-op 2D Idle Clicker Engine

A co-op, 2D idle-clicker engine with peer-to-peer UDP hole punching across two players.

## Architecture

- `client/` — vanilla HTML/JS/canvas (no custom libraries): main menu (singleplayer /
  multiplayer), singleplayer local save via localStorage, multiplayer host/join
  (join requires IP and port).
- `server/` — Java (JDK only, Maven build):
  - `webmpc.Main` — HTTP server on `0.0.0.0` serving the client + `/api` (click, idle,
    state, register, punch) and a UDP rendezvous socket anchoring hole punching.
  - `webmpc.UdpHelper` — per-player UDP helper: joins a room, punches holes to peers
    (UDP datagram + ack), and exchanges `state` datagrams.

## Main menu

1. **Singleplayer** — starts a single-player save (stored locally in localStorage,
   no server required, canvas-rendered).
2. **Multiplayer** — choose **Host** (runs on this machine, server must be running)
   or **Join** (enter the host's IP and port — the server at that address is contacted).

## Co-op state flow (multiplayer)

1. Host runs the server — it serves the client and `/api` endpoints on the host machine
   (bind `0.0.0.0` for internet reachability).
2. Each player opens the page (host serves it; joiners point at the host's IP:port).
3. Clicking → POST `/api/click` → server adds +1 to the shared co-op pool.
4. Buying generators → POST `/api/idle` → 1.5/sec idle contribution.
5. `UdpHelper` → hole-punches to peers over UDP (rendezvous-anchored datagram + ack),
   exchanges `state|pool=...|clicks=...` datagrams.
6. Browser polls `/api/state?roomId=...` every second and renders pool/clicks/generators.

## Running

Server (host), public host/port:
```
cd server && mvn package
java -jar target/webmpc-server-1.0.0.jar -Dwebmpc.port=8080 -Dwebmpc.udp=12345
```
Client: open `http://<host-ip>:<port>/` (the server serves the page).
UDP helper (per player):
```
java -cp server/target/classes webmpc.UdpHelper co-op-room <host-ip> <serverUdpPort> <peerUdpPort>
```

## Internet deployment

- Host the server on a publicly reachable machine (VPS / cloud VM) and open the port
  (TCP for HTTP, UDP for the rendezvous). The HTTP server binds `0.0.0.0`.
- Joiners enter the host's public IP and port in the join form; the browser then
  talks to that address. No local server is needed on the joiner's machine — only
  the host's server serves the page and the shared state.
- UDP hole punching across the internet uses a rendezvous server visible to both
  peers (the host's server): both send their `<room>|udp<port>` datagram to the
  rendezvous anchor, receive the ack, and exchange state datagrams. Hole punching
  is the NAT-traversal pattern; on a LAN it works directly.

## Notes

- No custom libraries: pure JDK + vanilla JS + canvas 2D.
- Singleplayer needs **no server** — everything is local (localStorage save).
- Multiplayer needs the **host's server running** — both host and joiners contact it;
  the co-op pool is shared server-side and synced via UDP datagrams between peers.
