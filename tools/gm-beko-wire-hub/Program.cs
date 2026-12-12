using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using IntegrationHub;

namespace GmBekoWireHub
{
    /// <summary>
    /// GaziMenu Beko Token X Connect Wire — IntegrationHub localhost HTTP köprüsü.
    /// Cloud yolu panel PHP üzerinden kalır; bu process yalnız WIRE.
    /// </summary>
    internal static class Program
    {
        private static POSCommunication _comm;
        private static readonly object StateLock = new object();
        private static bool _connected;
        private static string _fiscalId = "";
        private static string _fiscalInfoJson = "";
        private static TaskCompletionSource<SerialResult> _latestSaleWaiter;
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        private sealed class SerialResult
        {
            public int Type;
            public string Value;
        }

        [STAThread]
        private static int Main(string[] args)
        {
            int port = 18787;
            string firma = "TOKEN FINTECH";
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--port" && i + 1 < args.Length)
                {
                    int p;
                    if (int.TryParse(args[i + 1], out p))
                    {
                        port = p;
                    }
                    i++;
                }
                else if (args[i] == "--firma" && i + 1 < args.Length)
                {
                    System.Collections.Generic.List<string> parts = new System.Collections.Generic.List<string>();
                    i++;
                    while (i < args.Length && !args[i].StartsWith("--"))
                    {
                        parts.Add(args[i]);
                        i++;
                    }
                    i--;
                    firma = string.Join(" ", parts.ToArray());
                }
            }

            try
            {
                EnsureNativeDllPath();
                Control.CheckForIllegalCrossThreadCalls = false;
                // HizliSepet TokenDotNet: getInstance("TOKEN FINTECH") + STA WinForms pump
                _comm = POSCommunication.getInstance(firma);
                Thread cbThread = new Thread(SetupCallbacks);
                cbThread.IsBackground = true;
                cbThread.Start();
                Thread httpThread = new Thread(new ThreadStart(delegate { RunHttp(port); }));
                httpThread.IsBackground = true;
                httpThread.Start();
                Console.WriteLine("[gm-beko-wire-hub] firma=" + firma + " port=" + port);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new ApplicationContext());
                return 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[gm-beko-wire-hub] fatal: " + ex);
                return 1;
            }
        }

        private static void EnsureNativeDllPath()
        {
            string dir = AppDomain.CurrentDomain.BaseDirectory;
            try
            {
                string path = Environment.GetEnvironmentVariable("PATH") ?? "";
                Environment.SetEnvironmentVariable("PATH", dir + Path.PathSeparator + path);
            }
            catch
            {
            }
        }

        private static void SetupCallbacks()
        {
            try
            {
                _comm.setDeviceStateCallback(DeviceStateCallback);
                _comm.setSerialInCallback(SerialInCallback);
                Console.WriteLine("[gm-beko-wire-hub] callbacks ready");
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[gm-beko-wire-hub] callback setup failed: " + ex.Message);
            }
        }

        // Template Form1: MarshalAs BStr — x86 IntegrationHub native callback imzası
        private static void DeviceStateCallback(bool isConnected, [MarshalAs(UnmanagedType.BStr)] string id)
        {
            lock (StateLock)
            {
                _connected = isConnected;
                _fiscalId = id ?? "";
            }
            Console.WriteLine("[gm-beko-wire-hub] device connected=" + isConnected + " fiscalId=" + id);
            if (isConnected)
            {
                Task.Run(delegate
                {
                    try
                    {
                        string info = _comm.getFiscalInfo();
                        lock (StateLock)
                        {
                            _fiscalInfoJson = info ?? "";
                        }
                        Console.WriteLine("[gm-beko-wire-hub] fiscal-info ok len=" + (_fiscalInfoJson == null ? 0 : _fiscalInfoJson.Length));
                    }
                    catch (Exception ex)
                    {
                        Console.Error.WriteLine("[gm-beko-wire-hub] getFiscalInfo: " + ex.Message);
                    }
                });
            }
            else
            {
                lock (StateLock)
                {
                    _fiscalInfoJson = "";
                }
            }
        }

        private static void SerialInCallback(int type, [MarshalAs(UnmanagedType.BStr)] string value)
        {
            string payload = value ?? "";
            Console.WriteLine("[gm-beko-wire-hub] serialIn type=" + type + " len=" + payload.Length);
            SerialResult result = new SerialResult { Type = type, Value = payload };

            // Doküman: 1=sepet durumu(300TR), 3=satış bilgisi, 9=satış ekranı kapalı, 10=ödeme cevabı(300TR)
            // status:99 fiş iptali → type 3 JSON içindeki status alanı (serial type değil)
            if (type == 3 || type == 9 || type == 1 || type == 10)
            {
                TaskCompletionSource<SerialResult> waiter = Interlocked.Exchange(ref _latestSaleWaiter, null);
                if (waiter != null)
                {
                    waiter.TrySetResult(result);
                }
            }
        }

        private static void RunHttp(int port)
        {
            string prefix = "http://127.0.0.1:" + port + "/";
            HttpListener listener = new HttpListener();
            listener.Prefixes.Add(prefix);
            listener.Start();
            Console.WriteLine("[gm-beko-wire-hub] listening " + prefix);

            while (true)
            {
                HttpListenerContext ctx = listener.GetContext();
                ThreadPool.QueueUserWorkItem(delegate { HandleRequest(ctx); });
            }
        }

        private static void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                HttpListenerRequest req = ctx.Request;
                string path = (req.Url.AbsolutePath ?? "/").TrimEnd('/').ToLowerInvariant();
                if (path == "") path = "/";

                if (req.HttpMethod == "GET" && (path == "/" || path == "/health"))
                {
                    bool connected;
                    string fiscalId;
                    string fiscalInfo;
                    lock (StateLock)
                    {
                        connected = _connected;
                        fiscalId = _fiscalId;
                        fiscalInfo = _fiscalInfoJson;
                    }
                    int deviceIndex = -1;
                    try
                    {
                        if (connected && _comm != null)
                        {
                            deviceIndex = _comm.getActiveDeviceIndex();
                        }
                    }
                    catch
                    {
                        deviceIndex = -1;
                    }
                    WriteJson(ctx, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "brand", "beko" },
                        { "mode", "wire" },
                        { "connected", connected },
                        { "fiscal_id", fiscalId },
                        { "fiscal_ready", !string.IsNullOrEmpty(fiscalInfo) },
                        // 0 = X30 TR, 1 = 300 TR (doküman)
                        { "device_index", deviceIndex },
                        { "device_model", deviceIndex == 1 ? "300TR" : (deviceIndex == 0 ? "X30TR" : "") },
                        { "hint", connected ? "" : "X30TR: TokenX Connect (Kablolu) ekranda, ADB kapali, kablo sol Type-C. Cihaz WPD/ADB gorunmemeli." },
                    });
                    return;
                }

                if (req.HttpMethod == "GET" && path == "/fiscal-info")
                {
                    string info;
                    bool connected;
                    lock (StateLock)
                    {
                        info = _fiscalInfoJson;
                        connected = _connected;
                    }
                    if (string.IsNullOrEmpty(info) && connected)
                    {
                        try
                        {
                            info = _comm.getFiscalInfo() ?? "";
                            lock (StateLock) { _fiscalInfoJson = info; }
                        }
                        catch (Exception ex)
                        {
                            WriteJson(ctx, 500, new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
                            return;
                        }
                    }
                    WriteJson(ctx, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "connected", connected },
                        { "fiscal_info", info ?? "" },
                    });
                    return;
                }

                if (req.HttpMethod == "POST" && path == "/sendbasket")
                {
                    HandleSendBasket(ctx);
                    return;
                }

                // tokenbeko handleCancelReceipt: sendPayment({"isVoid": true}) — 300TR fis iptali
                if (req.HttpMethod == "POST" && (path == "/void" || path == "/sendpayment"))
                {
                    HandleVoidOrPayment(ctx, path == "/void");
                    return;
                }

                WriteJson(ctx, 404, new Dictionary<string, object> { { "ok", false }, { "error", "not_found" } });
            }
            catch (Exception ex)
            {
                try
                {
                    WriteJson(ctx, 500, new Dictionary<string, object> { { "ok", false }, { "error", ex.Message } });
                }
                catch
                {
                }
            }
        }

        private static string ReadRequestBodyUtf8(HttpListenerRequest req)
        {
            // Content-Type charset yoksa HttpListener ISO-8859-1 sanabiliyor → Türkçe bozuluyor.
            // Node/ajan her zaman UTF-8 gönderir; gövdeyi bayt olarak UTF-8 çöz.
            using (MemoryStream ms = new MemoryStream())
            {
                req.InputStream.CopyTo(ms);
                byte[] buf = ms.ToArray();
                if (buf.Length >= 3 && buf[0] == 0xEF && buf[1] == 0xBB && buf[2] == 0xBF)
                {
                    return Encoding.UTF8.GetString(buf, 3, buf.Length - 3);
                }
                return Encoding.UTF8.GetString(buf);
            }
        }

        private static void HandleSendBasket(HttpListenerContext ctx)
        {
            string body = ReadRequestBodyUtf8(ctx.Request);
            if (string.IsNullOrWhiteSpace(body))
            {
                WriteJson(ctx, 400, new Dictionary<string, object> { { "ok", false }, { "error", "bos_sepet" } });
                return;
            }

            // Ham UTF-8 govdeyi IntegrationHub'a ver (yeniden serialize kart tipini bozabiliyor)
            // body zaten ReadRequestBodyUtf8 ile dogru Unicode.

            bool connected;
            string fiscalSnap;
            lock (StateLock)
            {
                connected = _connected;
                fiscalSnap = _fiscalInfoJson;
            }
            if (!connected)
            {
                WriteJson(ctx, 503, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "cihaz_bagli_degil" },
                    { "message", "Beko/Token X Connect Wire cihazi bagli degil" },
                });
                return;
            }
            // Doküman: Fiscal bilgileri alınmadan satış işlemlerine başlamayın.
            if (string.IsNullOrWhiteSpace(fiscalSnap))
            {
                try
                {
                    fiscalSnap = _comm.getFiscalInfo() ?? "";
                    lock (StateLock) { _fiscalInfoJson = fiscalSnap; }
                }
                catch (Exception exFiscal)
                {
                    WriteJson(ctx, 503, new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "error", "fiscal_yok" },
                        { "message", "getFiscalInfo basarisiz: " + exFiscal.Message },
                    });
                    return;
                }
                if (string.IsNullOrWhiteSpace(fiscalSnap))
                {
                    WriteJson(ctx, 503, new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "error", "fiscal_yok" },
                        { "message", "Fiscal bilgiler hazir degil. Cihaz baglantisini bekleyin." },
                    });
                    return;
                }
            }

            int timeoutMs = 120000;
            string q = ctx.Request.QueryString["timeout_ms"];
            int t;
            if (!string.IsNullOrEmpty(q) && int.TryParse(q, out t) && t >= 5000)
            {
                timeoutMs = Math.Min(t, 300000);
            }

            TaskCompletionSource<SerialResult> tcs = new TaskCompletionSource<SerialResult>();
            Interlocked.Exchange(ref _latestSaleWaiter, tcs);

            int basketStatus;
            try
            {
                basketStatus = _comm.sendBasket(body);
            }
            catch (Exception ex)
            {
                Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs);
                WriteJson(ctx, 500, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "sendBasket" },
                    { "message", ex.Message },
                });
                return;
            }

            if (basketStatus != 1)
            {
                Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs);
                WriteJson(ctx, 502, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "sendBasket_red" },
                    { "basketStatus", basketStatus },
                    { "message", "sendBasket basarisiz (0). Token X Connect (Wired) acik mi?" },
                });
                return;
            }

            if (!tcs.Task.Wait(timeoutMs))
            {
                Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs);
                WriteJson(ctx, 504, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "timeout" },
                    { "basketStatus", basketStatus },
                    { "message", "Cihazdan odeme yaniti gelmedi (timeout)" },
                });
                return;
            }

            SerialResult serial = tcs.Task.Result;
            if (serial.Type == 9)
            {
                WriteJson(ctx, 502, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "satis_ekrani_kapali" },
                    { "basketStatus", basketStatus },
                    { "serial_type", 9 },
                    { "serial_value", serial.Value },
                    { "message", "Cihazda satis ekrani acik degil (serial type 9). Ana menuye donup tekrar deneyin." },
                });
                return;
            }

            // type 10 = 300TR ödeme cevabı (başarı/iptal/başarısız) → hemen sonuç
            // type 1  = ara sepet durumu VEYA düz metin hata (KDV) VEYA bazen final JSON
            if (serial.Type == 1 || serial.Type == 10)
            {
                string v1 = (serial.Value ?? "").Trim();
                bool looksJson = v1.StartsWith("{") || v1.StartsWith("[");
                bool looksError =
                    !looksJson &&
                    v1.Length > 0 &&
                    (v1.IndexOf("KDV", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("sekt", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("hata", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("yapilamaz", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("yapılamaz", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("error", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("red", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("iptal", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("başarısız", StringComparison.OrdinalIgnoreCase) >= 0 ||
                     v1.IndexOf("basarisiz", StringComparison.OrdinalIgnoreCase) >= 0);
                if (looksError || (!looksJson && v1.Length > 8))
                {
                    WriteJson(ctx, 502, new Dictionary<string, object>
                    {
                        { "ok", false },
                        { "error", "pos_red" },
                        { "basketStatus", basketStatus },
                        { "serial_type", serial.Type },
                        { "serial_value", serial.Value },
                        { "message", v1 },
                    });
                    return;
                }

                // type 10 JSON veya type 1 içinde status alanı = final (0/-1/99)
                // POS'tan iptal: {"message":"Ödeme başarısız","status":-1} — ikinci paket bekleme!
                bool hasSaleStatus = false;
                if (looksJson)
                {
                    try
                    {
                        object rawProbe = Json.DeserializeObject(v1);
                        Dictionary<string, object> dictProbe = rawProbe as Dictionary<string, object>;
                        if (dictProbe != null && dictProbe.ContainsKey("status"))
                        {
                            hasSaleStatus = true;
                        }
                    }
                    catch
                    {
                    }
                }
                if (serial.Type == 10 || hasSaleStatus)
                {
                    // final sonucu aşağıda paymentOk ile yaz
                }
                else
                {
                    TaskCompletionSource<SerialResult> tcs2 = new TaskCompletionSource<SerialResult>();
                    Interlocked.Exchange(ref _latestSaleWaiter, tcs2);
                    if (tcs2.Task.Wait(Math.Min(timeoutMs, 90000)))
                    {
                        serial = tcs2.Task.Result;
                        if (serial.Type == 9)
                        {
                            WriteJson(ctx, 502, new Dictionary<string, object>
                            {
                                { "ok", false },
                                { "error", "satis_ekrani_kapali" },
                                { "serial_type", 9 },
                                { "message", "Cihazda satis ekrani acik degil (serial type 9)." },
                            });
                            return;
                        }
                        string v2 = (serial.Value ?? "").Trim();
                        if ((serial.Type == 1 || serial.Type == 10) && v2.Length > 8 && !v2.StartsWith("{"))
                        {
                            WriteJson(ctx, 502, new Dictionary<string, object>
                            {
                                { "ok", false },
                                { "error", "pos_red" },
                                { "serial_type", serial.Type },
                                { "message", v2 },
                            });
                            return;
                        }
                    }
                    else
                    {
                        Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs2);
                        WriteJson(ctx, 504, new Dictionary<string, object>
                        {
                            { "ok", false },
                            { "error", "timeout" },
                            { "message", "Cihaz sepet sonrasi yanit vermedi (type 1 sonrasi timeout)" },
                        });
                        return;
                    }
                }
            }

            bool paymentOk = true;
            int saleStatus = 0;
            string posMessage = "";
            try
            {
                object raw = Json.DeserializeObject(serial.Value);
                Dictionary<string, object> dict = raw as Dictionary<string, object>;
                if (dict != null && dict.ContainsKey("status"))
                {
                    saleStatus = Convert.ToInt32(dict["status"]);
                    // Doküman: 0 başarılı, -1 başarısız, 99 fiş iptal
                    paymentOk = saleStatus == 0;
                }
                if (dict != null && dict.ContainsKey("message") && dict["message"] != null)
                {
                    posMessage = Convert.ToString(dict["message"]) ?? "";
                }
            }
            catch
            {
            }

            string failMsg =
                !string.IsNullOrWhiteSpace(posMessage)
                    ? posMessage
                    : (saleStatus == 99 ? "Fis iptal" : "Odeme basarisiz");
            WriteJson(ctx, paymentOk ? 200 : 502, new Dictionary<string, object>
            {
                { "ok", paymentOk },
                { "brand", "beko" },
                { "mode", "wire" },
                { "basketStatus", basketStatus },
                { "serial_type", serial.Type },
                { "sale_status", saleStatus },
                { "receipt", serial.Value },
                { "message", paymentOk ? "Odeme basarili" : failMsg },
            });
        }

        /// <summary>
        /// Fis iptali (void) veya ham sendPayment.
        /// Ornek: communication.sendPayment("{\"isVoid\": true}");
        /// </summary>
        private static void HandleVoidOrPayment(HttpListenerContext ctx, bool forceVoid)
        {
            string body = ReadRequestBodyUtf8(ctx.Request);
            if (forceVoid || string.IsNullOrWhiteSpace(body))
            {
                body = "{\"isVoid\":true}";
            }

            bool connected;
            lock (StateLock) { connected = _connected; }
            if (!connected)
            {
                WriteJson(ctx, 503, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "cihaz_bagli_degil" },
                    { "message", "Beko/Token X Connect Wire cihazi bagli degil" },
                });
                return;
            }

            int timeoutMs = 60000;
            string q = ctx.Request.QueryString["timeout_ms"];
            int t;
            if (!string.IsNullOrEmpty(q) && int.TryParse(q, out t) && t >= 3000)
            {
                timeoutMs = Math.Min(t, 180000);
            }

            // type 99 = fis iptal, type 3 = satis sonucu, type 9 = hata
            TaskCompletionSource<SerialResult> tcs = new TaskCompletionSource<SerialResult>();
            Interlocked.Exchange(ref _latestSaleWaiter, tcs);

            int payStatus;
            try
            {
                payStatus = _comm.sendPayment(body);
            }
            catch (Exception ex)
            {
                Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs);
                WriteJson(ctx, 500, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "sendPayment" },
                    { "message", ex.Message },
                });
                return;
            }

            if (payStatus != 1)
            {
                Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs);
                WriteJson(ctx, 502, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "sendPayment_red" },
                    { "paymentStatus", payStatus },
                    { "message", "sendPayment basarisiz (0). Son fis acik mi / 300TR mi?" },
                });
                return;
            }

            // Void bazen serial beklemeden de tamamlanabilir — kisa bekle, yoksa status=1 yeterli
            if (!tcs.Task.Wait(timeoutMs))
            {
                Interlocked.CompareExchange(ref _latestSaleWaiter, null, tcs);
                WriteJson(ctx, 200, new Dictionary<string, object>
                {
                    { "ok", true },
                    { "brand", "beko" },
                    { "mode", "wire" },
                    { "void", true },
                    { "paymentStatus", payStatus },
                    { "message", "Fis iptali gonderildi (serial timeout; cihaz kabul etti)" },
                });
                return;
            }

            SerialResult serial = tcs.Task.Result;
            if (serial.Type == 9)
            {
                WriteJson(ctx, 502, new Dictionary<string, object>
                {
                    { "ok", false },
                    { "error", "void_red" },
                    { "serial_type", 9 },
                    { "serial_value", serial.Value },
                    { "message", "POS fis iptalini reddetti" },
                });
                return;
            }

            WriteJson(ctx, 200, new Dictionary<string, object>
            {
                { "ok", true },
                { "brand", "beko" },
                { "mode", "wire" },
                { "void", true },
                { "paymentStatus", payStatus },
                { "serial_type", serial.Type },
                { "serial_value", serial.Value },
                { "message", "Fis iptali tamam" },
            });
        }

        private static void WriteJson(HttpListenerContext ctx, int code, object obj)
        {
            string json = Json.Serialize(obj);
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            ctx.Response.StatusCode = code;
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.ContentLength64 = bytes.Length;
            ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
            ctx.Response.OutputStream.Close();
        }
    }
}
