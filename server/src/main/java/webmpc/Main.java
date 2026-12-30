package webmpc;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

// webmpc: co-op 2D idle clicker engine.
// HTTP signaling + client serving; UDP hole punching between co-op peers.
public class Main {

    static int PORT = Integer.parseInt(System.getProperty("webmpc.port", "8080"));
    static int UDP_PORT = Integer.parseInt(System.getProperty("webmpc.udp", "12345"));
    static Path clientDir = Paths.get("client");

    static class Session {
        public String roomId;
        public double pool = 0.0;
        public int clicks = 0;
        public int generators = 1;
        public Map<String, Integer> players = new HashMap<>();
        Session(String roomId) { this.roomId = roomId; }
    }

    static Map<String, Session> sessions = new ConcurrentHashMap<>();
    static Map<String, InetSocketAddress> peerUdp = new ConcurrentHashMap<>();
    static DatagramSocket udp = null;

    public static void main(String[] args) throws IOException {
        udp = new DatagramSocket(UDP_PORT);
        DatagramSocket udpRef = udp;
        byte[] packet = new byte[2048];
        Thread udpThread = new Thread(() -> {
            try {
                while (true) {
                    DatagramPacket p = new DatagramPacket(packet, packet.length);
                    udpRef.receive(p);
                    handleUdp(p);
                }
            } catch (Exception e) { }
        });
        udpThread.setDaemon(true);
        udpThread.start();

        HttpServer http = HttpServer.create(new InetSocketAddress("0.0.0.0", PORT), 0);
        http.createContext("/", new FileHandler());
        http.createContext("/api/click", new ClickHandler());
        http.createContext("/api/idle", new IdleHandler());
        http.createContext("/api/state", new StateHandler());
        http.createContext("/api/register", new RegisterHandler());
        http.createContext("/api/punch", new PunchHandler());
        http.start();
        System.out.println("webmpc server: http 0.0.0.0:" + PORT + ", udp " + UDP_PORT);
    }

    static void handleUdp(DatagramPacket p) throws IOException {
        String msg = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
        System.out.println("UDP from " + p.getAddress().getHostAddress() + " : " + msg);
        byte[] ackData = ("ack:" + msg).getBytes(StandardCharsets.UTF_8);
        DatagramPacket ack = new DatagramPacket(ackData, ackData.length, p.getAddress(), p.getPort());
        udp.send(ack);
    }

    static class FileHandler implements HttpHandler {
        public void handle(HttpExchange e) throws IOException {
            if (e.getRequestMethod().equals("OPTIONS")) {
                e.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
                e.getResponseHeaders().add("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
                e.getResponseHeaders().add("Access-Control-Max-Age", "3600");
                e.sendResponseHeaders(204, -1);
                e.getResponseBody().close();
                return;
            }
            String path = e.getRequestURI().getPath();
            if (path.equals("/")) path = "/index.html";
            if (path.startsWith("/api/")) { e.sendResponseHeaders(404, 0); e.getResponseBody().close(); return; }
            Path file = clientDir.resolve(path.substring(1));
            if (!file.toFile().exists() || !file.toFile().isFile()) {
                e.sendResponseHeaders(404, 0);
                e.getResponseBody().close();
                return;
            }
            String ext = path.contains(".html") ? "text/html" : path.contains(".js") ? "application/javascript" : path.contains(".css") ? "text/css" : "text/plain";
            byte[] bytes = Files.readAllBytes(file);
            e.getResponseHeaders().add("Content-Type", ext);
            e.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
            e.sendResponseHeaders(200, bytes.length);
            e.getResponseBody().write(bytes);
            e.getResponseBody().close();
        }
    }

    static class ClickHandler implements HttpHandler {
        public void handle(HttpExchange e) throws IOException {
            if (e.getRequestMethod().equals("POST")) {
                Session s = getSession(str(query(e), "roomId"));
                s.clicks++;
                s.pool += 1.0;
                respond(e, "{\"pool\":" + s.pool + ",\"clicks\":" + s.clicks + "}");
            } else { e.sendResponseHeaders(405, 0); e.getResponseBody().close(); }
        }
    }

    static class IdleHandler implements HttpHandler {
        public void handle(HttpExchange e) throws IOException {
            if (e.getRequestMethod().equals("POST")) {
                Session s = getSession(str(query(e), "roomId"));
                s.pool += 1.5 * s.generators;
                respond(e, "{\"pool\":" + s.pool + "}");
            } else { e.sendResponseHeaders(405, 0); e.getResponseBody().close(); }
        }
    }

    static class StateHandler implements HttpHandler {
        public void handle(HttpExchange e) throws IOException {
            Session s = getSession(str(query(e), "roomId"));
            String json = "{\"pool\":" + s.pool + ","
                    + "\"clicks\":" + s.clicks + ","
                    + "\"generators\":" + s.generators + ","
                    + "\"players\":" + playersJSON(s.players) + "}";
            respond(e, json);
        }
    }

    static class RegisterHandler implements HttpHandler {
        public void handle(HttpExchange e) throws IOException {
            if (e.getRequestMethod().equals("POST")) {
                String room = str(query(e), "roomId");
                int udpPort = Integer.parseInt(str(query(e), "udpPort"));
                Session s = getSession(room);
                s.players.put("helper-" + udpPort, 1);
                peerUdp.put(room + ":" + udpPort, new InetSocketAddress(UDP_PORT));
                respond(e, "{\"room\":\"" + room + "\",\"udp\":" + UDP_PORT + "}");
            } else { e.sendResponseHeaders(405, 0); e.getResponseBody().close(); }
        }
    }

    static class PunchHandler implements HttpHandler {
        public void handle(HttpExchange e) throws IOException {
            String room = str(query(e), "roomId");
            List<String> peers = new ArrayList<>();
            for (Map.Entry<String, InetSocketAddress> entry : peerUdp.entrySet()) {
                if (entry.getKey().startsWith(room + ":")) peers.add(entry.getKey());
            }
            respond(e, "{\"room\":\"" + room + "\",\"peers\":[" + join(peers) + "]}");
        }
    }

    static Map<String, String> query(HttpExchange e) {
        Map<String, String> q = new HashMap<>();
        String str = e.getRequestURI().toString();
        String queryStr = e.getRequestURI().getQuery() != null ? e.getRequestURI().getQuery() : "";
        String body = "";
        String method = e.getRequestMethod();
        if (method.equals("POST")) {
            try {
                Long len = e.getRequestHeaders().getFirst("Content-Length") != null ? Long.valueOf(e.getRequestHeaders().getFirst("Content-Length")) : 0L;
                if (len > 0) body = new String(e.getRequestBody().readAllBytes());
            } catch (Exception ignored) {}
        }
        String parts = (!queryStr.isEmpty() ? queryStr : body);
        for (String part : parts.split("&")) {
            if (part.isEmpty()) continue;
            String[] kv = part.split("=");
            if (kv.length == 2) q.put(kv[0], kv[1]);
        }
        return q;
    }

    static String str(Map<String, String> q, String k) { return q.getOrDefault(k, "default"); }

    static Session getSession(String room) {
        return sessions.computeIfAbsent(room, r -> new Session(r));
    }

    static String playersJSON(Map<String, Integer> map) {
        StringBuilder s = new StringBuilder("{");
        for (Map.Entry<String, Integer> e : map.entrySet()) {
            if (s.length() > 1) s.append(",");
            s.append("\"" + e.getKey() + "\":" + e.getValue());
        }
        s.append("}");
        return s.toString();
    }

    static String join(List<String> items) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < items.size(); i++) {
            if (i > 0) s.append(",");
            s.append("\"" + items.get(i) + "\"");
        }
        return s.toString();
    }

    static void respond(HttpExchange e, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        e.getResponseHeaders().add("Content-Type", "application/json");
        e.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
        e.getResponseHeaders().add("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
        e.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type,Authorization");
        e.sendResponseHeaders(200, bytes.length);
        e.getResponseBody().write(bytes);
        e.getResponseBody().close();
    }
}
