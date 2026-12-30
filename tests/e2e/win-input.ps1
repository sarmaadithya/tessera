# Real mouse and keyboard input for Windows tests: reads one command per line, answers "ok".
# click x y | dbl x y | right x y | move x y | drag x1 y1 x2 y2 | type text | key ctrl+shift+s | front | windows
$src = @"
using System; using System.Text; using System.Threading; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class In {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, int d, UIntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern short VkKeyScan(char c);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint t);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static void Move(int x, int y) { SetCursorPos(x, y); mouse_event(1, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(30); }
  public static void Btn(uint f) { mouse_event(f, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(30); }
  public static void Click(int x, int y, int n) { Move(x, y); for (int i = 0; i < n; i++) { Btn(2); Btn(4); } }
  public static void Right(int x, int y) { Move(x, y); Btn(8); Btn(16); }
  public static void Drag(int a, int b, int c, int d) { Move(a, b); Btn(2); for (int i = 1; i <= 12; i++) { SetCursorPos(a + (c - a) * i / 12, b + (d - b) * i / 12); mouse_event(1, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(20); } Btn(4); }
  static void K(byte v, bool up) { bool ext = (v >= 33 && v <= 46); keybd_event(v, (byte)MapVirtualKey(v, 0), (uint)((up ? 2 : 0) | (ext ? 1 : 0)), UIntPtr.Zero); Thread.Sleep(8); }
  public static void Type(string t) { foreach (char c in t) { short s = VkKeyScan(c); byte v = (byte)(s & 255); int m = s >> 8; if ((m & 1) != 0) K(16, false); if ((m & 2) != 0) K(17, false); if ((m & 4) != 0) K(18, false); K(v, false); K(v, true); if ((m & 4) != 0) K(18, true); if ((m & 2) != 0) K(17, true); if ((m & 1) != 0) K(16, true); } }
  static Dictionary<string, byte> N = new Dictionary<string, byte> { {"ctrl",17},{"shift",16},{"alt",18},{"enter",13},{"esc",27},{"tab",9},{"back",8},{"del",46},{"up",38},{"down",40},{"left",37},{"right",39},{"home",36},{"end",35},{"space",32},{"f4",115},{"plus",187},{"minus",189} };
  public static void Key(string k) { var v = new List<byte>(); foreach (var p in k.Split('+')) v.Add(N.ContainsKey(p) ? N[p] : (byte)(VkKeyScan(p[0]) & 255)); foreach (var b in v) K(b, false); v.Reverse(); foreach (var b in v) K(b, true); }
  public static string Front() { var s = new StringBuilder(300); GetWindowText(GetForegroundWindow(), s, 300); return s.ToString(); }
}
"@
Add-Type -TypeDefinition $src
[In]::SetProcessDPIAware() | Out-Null
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $c, $rest = $line -split ' ', 2; $a = @(); if ($rest -and $c -notin 'type', 'key') { $a = $rest -split ' ' | ForEach-Object { [int]$_ } }
  $r = 'ok'
  switch ($c) { 'click' { [In]::Click($a[0], $a[1], 1) } 'dbl' { [In]::Click($a[0], $a[1], 2) } 'right' { [In]::Right($a[0], $a[1]) } 'move' { [In]::Move($a[0], $a[1]) } 'drag' { [In]::Drag($a[0], $a[1], $a[2], $a[3]) } 'type' { [In]::Type($rest) } 'key' { [In]::Key($rest) } 'front' { $r = 'ok ' + [In]::Front() } }
  [Console]::Out.WriteLine($r)
}
