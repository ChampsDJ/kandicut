// Stands in for the real app in test/launcher.test.js: a window, off the screen, after a while.
using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

static class SplashApp {
  static int Number(string name) { int n; int.TryParse(Environment.GetEnvironmentVariable(name), out n); return n; }

  [STAThread]
  static int Main() {
    string log = Environment.GetEnvironmentVariable("KANDI_SPLASH_LOG");
    File.AppendAllText(log + ".app", "app " + Environment.GetEnvironmentVariable("KANDI_SPLASH") + "\n");
    Thread.Sleep(Number("APP_WAIT"));
    if (Number("APP_EXIT") > 0) return Number("APP_EXIT");
    Form f = new Form();
    f.Text = "app";
    f.FormBorderStyle = FormBorderStyle.FixedToolWindow; // not on the taskbar, but a main window like the real one
    f.StartPosition = FormStartPosition.Manual;
    f.Location = new Point(-9000, -9000);
    f.Shown += delegate { File.AppendAllText(log + ".app", "window\n"); };
    System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
    // Without APP_LIFE it stays until the test says so: a busy computer can take long.
    int life = Number("APP_LIFE");
    t.Interval = life > 0 ? life : 50;
    t.Tick += delegate { if (life > 0 || File.Exists(log + ".close")) f.Close(); };
    t.Start();
    Application.Run(f);
    File.AppendAllText(log + ".app", "closed\n");
    return 0;
  }
}
