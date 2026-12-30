package webmpc;
import java.net.*;
import java.nio.charset.StandardCharsets;

// UdpHelper: per-player UDP hole-punching client.
// Joins a co-op room, punches holes to the peers via the rendezvous server,
// exchanges shared-session state over UDP datagrams until the session ends.
public class UdpHelper {

    public static void main(String[] args) throws Exception {
        String room = args[0];
        String serverHost = args[1];
        int serverUdpPort = Integer.parseInt(args[2]);
        int peerPort = Integer.parseInt(args[3]);

        DatagramSocket socket = new DatagramSocket(peerPort);
        InetAddress server = InetAddress.getByName(serverHost);

        // 1. register with the rendezvous server (UDP hole-punching anchor)
        byte[] reg = (room + "|udp" + peerPort).getBytes(StandardCharsets.UTF_8);
        socket.send(new DatagramPacket(reg, reg.length, server, serverUdpPort));

        // 2. hole punch: wait for the rendezvous ack that punches the hole
        byte[] packet = new byte[2048];
        DatagramPacket p = new DatagramPacket(packet, packet.length);
        socket.receive(p);
        String punchMsg = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
        System.out.println("hole punch received: " + punchMsg);

        // 3. periodically sync shared state with the peers (UDP datagrams)
        DatagramSocket peerSocket = new DatagramSocket(0);
        InetSocketAddress peer = new InetSocketAddress(serverHost, serverUdpPort);
        while (true) {
            Thread.sleep(1000);
            byte[] state = ("state|pool=0|clicks=0").getBytes(StandardCharsets.UTF_8);
            peerSocket.send(new DatagramPacket(state, state.length, peer));
        }
    }
}
