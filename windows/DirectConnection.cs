using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Threading.Tasks;

namespace PulseTrack
{
    // Activated only by the user's explicit choice on the connection error screen.
    // The destination is fixed. WebView2 still handles all TLS, certificates and HTTP.
    internal sealed class DirectConnection : IDisposable
    {
        private const string Host = "pulse-track.ru";
        private readonly TcpListener listener = new TcpListener(IPAddress.Loopback, 0);
        private readonly HashSet<TcpClient> active = new HashSet<TcpClient>();
        private readonly IPAddress destination;
        private readonly IPAddress local;
        private readonly int index;
        private bool disposed;
        internal readonly string BrowserArguments;

        private DirectConnection(IPAddress target, IPAddress source, int adapter)
        {
            destination = target;
            local = source;
            index = adapter;
            listener.ExclusiveAddressUse = true;
            listener.Start(12);
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            BrowserArguments = "--host-resolver-rules=\"MAP " + Host + " 127.0.0.1:" + port + "\"";
            Accept();
        }

        internal static DirectConnection Create()
        {
            var target = Dns.GetHostAddresses(Host).First(a => a.AddressFamily == AddressFamily.InterNetwork &&
                !IPAddress.IsLoopback(a) && !Private(a) && a.GetAddressBytes()[0] < 224);
            foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (adapter.OperationalStatus != OperationalStatus.Up ||
                    (adapter.NetworkInterfaceType != NetworkInterfaceType.Ethernet &&
                     adapter.NetworkInterfaceType != NetworkInterfaceType.Wireless80211)) continue;
                var properties = adapter.GetIPProperties();
                if (!properties.GatewayAddresses.Any(g => Private(g.Address))) continue;
                var source = properties.UnicastAddresses.FirstOrDefault(u => Private(u.Address));
                if (source != null)
                    return new DirectConnection(target, source.Address, properties.GetIPv4Properties().Index);
            }
            throw new IOException("No LAN adapter");
        }

        private static bool Private(IPAddress ip)
        {
            if (ip.AddressFamily != AddressFamily.InterNetwork) return false;
            var b = ip.GetAddressBytes();
            return b[0] == 10 || (b[0] == 192 && b[1] == 168) ||
                (b[0] == 172 && b[1] >= 16 && b[1] <= 31);
        }

        private async void Accept()
        {
            try
            {
                while (true)
                {
                    var browser = await listener.AcceptTcpClientAsync().ConfigureAwait(false);
                    lock (active)
                    {
                        if (disposed || active.Count >= 32) { browser.Close(); continue; }
                        active.Add(browser);
                    }
                    Forward(browser);
                }
            }
            catch (ObjectDisposedException) { }
            catch (SocketException) { Dispose(); }
            catch (InvalidOperationException) { Dispose(); }
        }

        private async void Forward(TcpClient browser)
        {
            using (browser)
            using (var site = new TcpClient(AddressFamily.InterNetwork))
            {
                try
                {
                    lock (active)
                    {
                        if (disposed) return;
                        active.Add(site);
                    }
                    // IP_UNICAST_IF applies to this TCP socket only (Windows expects network byte order).
                    site.Client.SetSocketOption(SocketOptionLevel.IP, (SocketOptionName)31, IPAddress.HostToNetworkOrder(index));
                    site.Client.Bind(new IPEndPoint(local, 0));
                    await site.ConnectAsync(destination, 443).ConfigureAwait(false);
                    var a = browser.GetStream();
                    var b = site.GetStream();
                    var send = Copy(a, b);
                    var receive = Copy(b, a);
                    await Task.WhenAny(send, receive).ConfigureAwait(false);
                }
                catch (SocketException) { }
                catch (InvalidOperationException) { }
                catch (IOException) { }
                finally
                {
                    lock (active) { active.Remove(browser); active.Remove(site); }
                }
            }
        }

        private static async Task Copy(NetworkStream source, NetworkStream target)
        {
            try { await source.CopyToAsync(target, 32768).ConfigureAwait(false); }
            catch (IOException) { }
            catch (ObjectDisposedException) { }
        }

        public void Dispose()
        {
            lock (active)
            {
                if (disposed) return;
                disposed = true;
                listener.Stop();
                foreach (var connection in active) connection.Close();
            }
        }
    }
}
