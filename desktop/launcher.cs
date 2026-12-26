// KandiCUT.exe on Windows: shows the splash screen, then starts the app itself (KandiCUT-app.exe, which is Electron).
// Electron is 250 MB, and from a hard disk Windows needs many seconds before any of its code runs. This is tiny, so
// something is on the screen right after the click. It's built by scripts/desktop-package.mjs with the C# compiler
// every Windows has (C# 5: nothing newer), and doesn't need anything installed.
// KANDI_SPLASH_LOG (a file) is for test/launcher.test.js: the splash stays off the screen, and what happens is written down.
// Old versions update by running KandiCUT.exe with ELECTRON_RUN_AS_NODE: then it only passes everything on.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

static class Launcher {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);

  static readonly string Folder = AppDomain.CurrentDomain.BaseDirectory;
  static readonly string App = Find("KandiCUT-app.exe");
  static volatile int progress; // how much of the big files was read, in percent

  /** Next to this program, or in app/ (server/layout.js). */
  static string Find(string name) {
    string inside = Path.Combine(Folder, "app", name);
    return File.Exists(inside) ? inside : Path.Combine(Folder, name);
  }

  /** Only for the tests. */
  public static void Log(string what) {
    string file = Environment.GetEnvironmentVariable("KANDI_SPLASH_LOG");
    if (!string.IsNullOrEmpty(file)) lock (Folder) File.AppendAllText(file, what + "\n");
  }

  public static bool Has(string name) { return !string.IsNullOrEmpty(Environment.GetEnvironmentVariable(name)); }

  [STAThread]
  static int Main() {
    bool quiet = Has("ELECTRON_RUN_AS_NODE") || Has("KANDI_HIDDEN");
    try {
      if (quiet) return RunQuietly();
      SetProcessDPIAware();
      SetCurrentProcessExplicitAppUserModelID("ChampsDJ.KandiCUT"); // the same button on the taskbar as the app's window
      if (!Has("KANDI_UPDATED") && IsOpen()) { StartApp(false); return 0; } // that window comes to the front
      return RunWithSplash();
    } catch (Exception err) {
      Log("failed " + err.Message);
      if (quiet || Has("KANDI_SPLASH_LOG")) Console.Error.WriteLine(err.Message); // a test never opens a window on somebody's screen
      else MessageBox.Show(err.Message, "KandiCUT Couldn't Start", MessageBoxButtons.OK, MessageBoxIcon.Error);
      return 1;
    }
  }

  /** Everything after our own name, exactly as it was written. */
  static string Arguments() {
    return Regex.Replace(Environment.CommandLine, "^\\s*(\"[^\"]*\"|\\S+)\\s*", "");
  }

  static Process StartApp(bool piped) {
    ProcessStartInfo info = new ProcessStartInfo(App, Arguments());
    info.UseShellExecute = false;
    info.RedirectStandardOutput = info.RedirectStandardError = piped;
    info.EnvironmentVariables["KANDI_SPLASH"] = "1"; // the app needs no small window of its own
    Process app = Process.Start(info);
    AllowSetForegroundWindow(app.Id);
    return app;
  }

  /** For a script, an update or a test: no window, and what it says and how it ends is passed on. */
  static int RunQuietly() {
    using (Process app = StartApp(true)) {
      Thread[] pumps = { Pump(app.StandardOutput.BaseStream, Console.OpenStandardOutput()), Pump(app.StandardError.BaseStream, Console.OpenStandardError()) };
      app.WaitForExit();
      foreach (Thread t in pumps) t.Join(500);
      return app.ExitCode;
    }
  }

  static Thread Pump(Stream from, Stream to) {
    Thread t = new Thread(delegate() {
      byte[] piece = new byte[8192];
      try { for (int n; (n = from.Read(piece, 0, piece.Length)) > 0; to.Flush()) to.Write(piece, 0, n); } catch (IOException) { }
    });
    t.IsBackground = true;
    t.Start();
    return t;
  }

  static bool IsOpen() {
    foreach (Process p in Process.GetProcessesByName("KandiCUT-app")) using (p) {
      try { if (p.MainWindowHandle != IntPtr.Zero && string.Equals(p.MainModule.FileName, App, StringComparison.OrdinalIgnoreCase)) return true; } catch (Exception) { } // just closing, or somebody else's
    }
    return false;
  }

  /** Whether the app has its window, or closed already. It can close at any moment, also between two questions. */
  static bool IsThere(Process app) {
    try {
      app.Refresh();
      return app.MainWindowHandle != IntPtr.Zero || app.HasExited;
    } catch (InvalidOperationException) { return true; } // "Process has exited"
  }

  static int RunWithSplash() {
    Process app = null;
    Exception failed = null;
    using (Splash splash = new Splash(delegate { return progress; })) {
      Thread work = new Thread(delegate() {
        try {
          ReadBigFiles();
          progress = 100;
          app = StartApp(false);
          Log("started");
          // Its window, or its message that something's wrong. The splash never stays longer than two minutes.
          for (int i = 0; i < 1200 && !IsThere(app); i++) Thread.Sleep(100);
        } catch (Exception err) { failed = err; }
        Log("done");
        splash.Done();
      });
      work.IsBackground = true;
      splash.Shown += delegate { work.Start(); };
      Application.Run(splash);
    }
    if (failed != null) throw failed;
    if (app == null) return 0; // Windows is shutting down
    // desktop/swap.mjs watches this program to see whether the new version works.
    if (Has("KANDI_UPDATED")) app.WaitForExit();
    return app.HasExited ? app.ExitCode : 0;
  }

  /** A hard disk reads big files quickly in one go, and very slowly in pieces, which is how a program starts. The same as desktop/warm.mjs. */
  static void ReadBigFiles() {
    try {
      byte[] piece = new byte[4 << 20];
      using (FileStream f = Open(App)) {
        Stopwatch time = Stopwatch.StartNew();
        for (int i = 1; i <= 12; i++) { f.Position = f.Length * i / 13; f.Read(piece, 0, 65536); }
        if (time.ElapsedMilliseconds < 40 && !Has("KANDI_SPLASH_SLOW")) return; // an SSD, or in memory already
      }
      List<string> files = new List<string>();
      files.Add(App);
      foreach (string f in Directory.GetFiles(Path.GetDirectoryName(App)))
        if (Regex.IsMatch(f, "\\.(dll|pak|dat|bin)$", RegexOptions.IgnoreCase) && !Regex.IsMatch(Path.GetFileName(f), "dxcompiler|dxil|swiftshader|vulkan|200_percent", RegexOptions.IgnoreCase)) files.Add(f);
      long all = 1, done = 0;
      foreach (string f in files) all += new FileInfo(f).Length;
      foreach (string name in files)
        using (FileStream f = Open(name))
          for (int n; (n = f.Read(piece, 0, piece.Length)) > 0;) { done += n; progress = (int)(100 * done / all); }
      foreach (string f in files) Log("read " + Path.GetFileName(f));
    } catch (IOException) { } catch (UnauthorizedAccessException) { } // then it just starts the slow way
  }

  static FileStream Open(string file) { return new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 4096); }
}

/** The logo, a string of beads that fills up, and what's going on. */
class Splash : Form {
  static readonly string[] Beads = { "#ff3b8d", "#ff6a3d", "#ffb52e", "#ffe94a", "#7df25a", "#22e6a8", "#2fd8ff", "#4b8bff", "#8f5bff", "#d94bff" };
  readonly Func<int> progress;
  readonly Stopwatch time = Stopwatch.StartNew();
  readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
  readonly Bitmap logo;
  readonly float scale;
  Color ink = Color.FromArgb(0xf5, 0xf6, 0xf8);
  bool done;

  public Splash(Func<int> progress) {
    this.progress = progress;
    BackColor = Color.FromArgb(0x20, 0x22, 0x27);
    ReadColors();
    using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f;
    AutoScaleMode = AutoScaleMode.None;
    FormBorderStyle = FormBorderStyle.None;
    StartPosition = FormStartPosition.CenterScreen;
    ClientSize = new Size(S(520), S(250));
    if (Launcher.Has("KANDI_SPLASH_LOG")) { StartPosition = FormStartPosition.Manual; Location = new Point(-9000, -9000); ShowInTaskbar = false; }
    Text = "KandiCUT";
    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    DoubleBuffered = true;
    logo = new Bitmap(S(400), S(400) * 118 / 1063);
    using (Stream s = GetType().Assembly.GetManifestResourceStream("logo.png"))
    using (Image big = Image.FromStream(s))
    using (Graphics g = Graphics.FromImage(logo)) {
      logo.SetResolution(g.DpiX, g.DpiY);
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.DrawImage(big, new Rectangle(0, 0, logo.Width, logo.Height));
    }
    timer.Interval = 40;
    timer.Tick += delegate { Invalidate(); };
    timer.Start();
  }

  int S(float v) { return (int)Math.Round(v * scale); }

  /** The colors of the theme, which the app wrote down the last time (desktop/main.mjs). */
  void ReadColors() {
    try {
      string data = Environment.GetEnvironmentVariable("KANDI_DATA_DIR");
      if (string.IsNullOrEmpty(data)) data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "kandicut");
      Match m = Regex.Match(File.ReadAllText(Path.Combine(data, "window", "splash.txt")), "^(#[0-9a-fA-F]{6}) (#[0-9a-fA-F]{6})$");
      if (m.Success) { BackColor = ColorTranslator.FromHtml(m.Groups[1].Value); ink = ColorTranslator.FromHtml(m.Groups[2].Value); }
    } catch (Exception) { } // the first start
  }

  protected override bool ShowWithoutActivation { get { return Launcher.Has("KANDI_SPLASH_LOG"); } }

  protected override void OnShown(EventArgs e) {
    if (Launcher.Has("KANDI_SPLASH_LOG")) {
      using (Bitmap picture = new Bitmap(ClientSize.Width, ClientSize.Height)) {
        DrawToBitmap(picture, ClientRectangle);
        picture.Save(Environment.GetEnvironmentVariable("KANDI_SPLASH_LOG") + ".png");
      }
      Launcher.Log("shown " + ColorTranslator.ToHtml(BackColor));
    }
    base.OnShown(e);
  }

  public void Done() {
    done = true;
    try { BeginInvoke((Action)Close); } catch (InvalidOperationException) { } // closed already
  }

  // Alt+F4 would only take the splash away, not stop the start.
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (!done && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    base.OnFormClosing(e);
  }

  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics;
    g.SmoothingMode = SmoothingMode.AntiAlias;
    using (Pen edge = new Pen(Color.FromArgb(60, ink))) g.DrawRectangle(edge, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
    g.DrawImageUnscaled(logo, (ClientSize.Width - logo.Width) / 2, S(48));

    float w = S(18), h = S(28), step = S(30), left = (ClientSize.Width - 9 * step - w) / 2f, top = S(134);
    double now = time.Elapsed.TotalSeconds;
    using (Pen line = new Pen(Color.FromArgb(110, ink), S(2))) g.DrawLine(line, left - S(16), top + h / 2, left + 9 * step + w + S(16), top + h / 2);
    int read = progress();
    for (int i = 0; i < 10; i++) {
      // A light runs along the string all the time, and the beads that are read stay lit.
      double away = Math.Abs((now * 7) % 14 - 2 - i);
      double lit = Math.Max(Math.Max(0, 1 - away / 2.5), read >= (i + 1) * 10 ? 0.6 : 0);
      Color c = Mix(BackColor, ColorTranslator.FromHtml(Beads[i]), 0.28 + 0.72 * lit);
      RectangleF r = new RectangleF(left + i * step, top, w, h);
      using (GraphicsPath p = Round(r, S(6)))
      using (LinearGradientBrush b = new LinearGradientBrush(RectangleF.Inflate(r, 1, 1), Mix(c, Color.White, 0.35), Mix(c, Color.Black, 0.25), 90f)) g.FillPath(b, p);
    }

    string text = now < 8 ? "Loading KandiCUT. Hang on…" : "Still loading. The first start can take a little longer…";
    using (Font font = new Font("Segoe UI", S(15), FontStyle.Bold, GraphicsUnit.Pixel))
      TextRenderer.DrawText(g, text, font, new Rectangle(0, S(184), ClientSize.Width, S(30)), ink, BackColor, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
  }

  static Color Mix(Color a, Color b, double t) { return Color.FromArgb((int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t)); }

  static GraphicsPath Round(RectangleF r, float c) {
    GraphicsPath p = new GraphicsPath();
    p.AddArc(r.X, r.Y, 2 * c, 2 * c, 180, 90);
    p.AddArc(r.Right - 2 * c, r.Y, 2 * c, 2 * c, 270, 90);
    p.AddArc(r.Right - 2 * c, r.Bottom - 2 * c, 2 * c, 2 * c, 0, 90);
    p.AddArc(r.X, r.Bottom - 2 * c, 2 * c, 2 * c, 90, 90);
    p.CloseFigure();
    return p;
  }
}
