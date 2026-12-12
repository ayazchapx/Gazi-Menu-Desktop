using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace GaziMenu
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
            }
            catch
            {
                /* ignore */
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new UpdateForm());
        }
    }

    internal sealed class UpdateForm : Form
    {
        private const string SetupUrl = "https://gazimenu.com.tr/setupyeni/GaziMenu-Setup-latest.exe";
        private readonly Label _status;
        private readonly ProgressBar _bar;
        private string _savedExe = "";

        public UpdateForm()
        {
            Text = "Gazi Menü Güncelleme";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(420, 148);
            BackColor = Color.FromArgb(7, 13, 24);
            ForeColor = Color.White;
            TopMost = true;

            var title = new Label
            {
                AutoSize = false,
                Text = "Gazi Menü güncelleniyor",
                Font = new Font("Segoe UI", 14, FontStyle.Bold),
                ForeColor = Color.White,
                Location = new Point(18, 16),
                Size = new Size(384, 28),
            };
            _status = new Label
            {
                AutoSize = false,
                Text = "Hazırlanıyor…",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(18, 50),
                Size = new Size(384, 36),
            };
            _bar = new ProgressBar
            {
                Location = new Point(18, 96),
                Size = new Size(384, 18),
                Style = ProgressBarStyle.Marquee,
                MarqueeAnimationSpeed = 30,
            };
            Controls.Add(title);
            Controls.Add(_status);
            Controls.Add(_bar);
            Load += OnLoad;
        }

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        private void OnLoad(object sender, EventArgs e)
        {
            try
            {
                ShowWindow(Handle, 5);
                SetForegroundWindow(Handle);
                Visible = true;
                WindowState = FormWindowState.Normal;
                Activate();
            }
            catch
            {
                /* ignore */
            }
            var t = new Thread(RunUpdate);
            t.IsBackground = true;
            t.Start();
        }

        private void Ui(Action a)
        {
            if (IsDisposed) return;
            if (InvokeRequired) BeginInvoke(a);
            else a();
        }

        private void SetStatus(string text, int percent)
        {
            Ui(() =>
            {
                _status.Text = text;
                if (percent < 0)
                {
                    _bar.Style = ProgressBarStyle.Marquee;
                }
                else
                {
                    _bar.Style = ProgressBarStyle.Continuous;
                    _bar.Value = Math.Max(0, Math.Min(100, percent));
                }
            });
        }

        private void RunUpdate()
        {
            try
            {
                _savedExe = FindRunningGaziMenu();
                SetStatus("Program kapanması bekleniyor…", -1);
                WaitForGaziMenuExit(90000);

                var tmpDir = Path.Combine(Path.GetTempPath(), "gazimenu-update");
                Directory.CreateDirectory(tmpDir);
                var setupPath = Path.Combine(tmpDir, "GaziMenu-Setup-latest.exe");

                SetStatus("Kurulum indiriliyor…", 0);
                DownloadSetup(setupPath);

                SetStatus("Windows izin penceresini onaylayın (Evet).", 92);
                var code = RunElevatedSilent(setupPath);
                if (code == -999)
                {
                    SetStatus("İzin verilmedi. Eski program yeniden açılıyor.", 100);
                    Relaunch();
                    Thread.Sleep(1800);
                    Ui(Close);
                    return;
                }

                SetStatus("Kurulum bitti. Program açılıyor…", 100);
                Thread.Sleep(2500);
                if (!IsGaziMenuRunning()) Relaunch();
                Thread.Sleep(800);
                Ui(Close);
            }
            catch (Exception ex)
            {
                try
                {
                    File.AppendAllText(
                        Path.Combine(Path.GetTempPath(), "gazimenu-update.log"),
                        DateTime.Now.ToString("o") + " " + ex + Environment.NewLine
                    );
                }
                catch
                {
                    /* ignore */
                }
                SetStatus("Güncelleme alınamadı. Program yeniden açılıyor.", 100);
                Relaunch();
                Thread.Sleep(2200);
                Ui(Close);
            }
        }

        private static string FindRunningGaziMenu()
        {
            foreach (var p in Process.GetProcessesByName("GaziMenu"))
            {
                try
                {
                    var path = p.MainModule.FileName;
                    if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
                }
                catch
                {
                    /* ignore */
                }
            }
            return "";
        }

        private static bool IsGaziMenuRunning()
        {
            try
            {
                return Process.GetProcessesByName("GaziMenu").Length > 0;
            }
            catch
            {
                return false;
            }
        }

        private static void WaitForGaziMenuExit(int timeoutMs)
        {
            var until = DateTime.UtcNow.AddMilliseconds(timeoutMs);
            while (DateTime.UtcNow < until)
            {
                if (!IsGaziMenuRunning()) return;
                Thread.Sleep(400);
            }
        }

        private void DownloadSetup(string dest)
        {
            using (var wc = new WebClient())
            {
                wc.Headers["User-Agent"] = "GaziMenu-Guncelle/1.0";
                var done = new ManualResetEvent(false);
                Exception err = null;
                wc.DownloadProgressChanged += (s, e) =>
                {
                    var mb = e.BytesReceived / 1048576.0;
                    var tmb = e.TotalBytesToReceive > 0 ? e.TotalBytesToReceive / 1048576.0 : 0;
                    var pct = e.TotalBytesToReceive > 0 ? e.ProgressPercentage : -1;
                    if (tmb > 0)
                        SetStatus(string.Format("İndiriliyor… {0:0.0} / {1:0.0} MB", mb, tmb), Math.Min(88, pct));
                    else
                        SetStatus(string.Format("İndiriliyor… {0:0.0} MB", mb), -1);
                };
                wc.DownloadFileCompleted += (s, e) =>
                {
                    if (e.Error != null) err = e.Error;
                    else if (e.Cancelled) err = new Exception("indirme iptal");
                    done.Set();
                };
                wc.DownloadFileAsync(new Uri(SetupUrl), dest);
                done.WaitOne();
                if (err != null) throw err;
            }
            if (!File.Exists(dest) || new FileInfo(dest).Length < 1024 * 1024)
                throw new Exception("kurulum dosyasi eksik");
        }

        private static int RunElevatedSilent(string setupPath)
        {
            var psi = new ProcessStartInfo
            {
                FileName = setupPath,
                Arguments = "/S --updated",
                UseShellExecute = true,
                Verb = "runas",
                WindowStyle = ProcessWindowStyle.Hidden,
            };
            try
            {
                var p = Process.Start(psi);
                if (p == null) return -1;
                p.WaitForExit();
                return p.ExitCode;
            }
            catch (Win32Exception)
            {
                return -999;
            }
        }

        private void Relaunch()
        {
            var candidates = new[]
            {
                _savedExe,
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Gazi Menü", "GaziMenu.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "GaziMenu", "GaziMenu.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Gazi Menü", "GaziMenu.exe"),
            };
            foreach (var c in candidates)
            {
                if (string.IsNullOrEmpty(c) || !File.Exists(c)) continue;
                try
                {
                    Process.Start(new ProcessStartInfo { FileName = c, UseShellExecute = true });
                    return;
                }
                catch
                {
                    /* try next */
                }
            }
        }
    }
}
