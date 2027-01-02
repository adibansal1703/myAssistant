# Teddy's ears. voice.js starts this. It opens the voice typing of Windows, which types what you say into the chat, and watches
# the microphone until it is off again. "listen" and the number of the chat window on a line: start. "stop": that was enough.
# Every answer is one line of JSON.
#
# There is only one way to open the voice typing: press the Windows key and H. So that is all this does. It never hears or reads
# what you say. Windows sends your voice to Microsoft, who send back the words.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding $false
$orders = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$answers = New-Object IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$answers.AutoFlush = $true
function Send-Answer($answer) { $answers.WriteLine(($answer | ConvertTo-Json -Compress)) }

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class Ears {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte code, uint how, UIntPtr more);

  // Do you still hold the hotkey down? Then the Windows key and H would mean something else.
  // (Shift, Ctrl, Alt, both Windows keys)
  public static bool Holding() {
    foreach (int key in new int[] { 0x10, 0x11, 0x12, 0x5B, 0x5C }) if (GetAsyncKeyState(key) < 0) return true;
    return false;
  }

  // The Windows key down, H down, H up, the Windows key up.
  public static void PressWindowsH() {
    keybd_event(0x5B, 0, 1, UIntPtr.Zero);
    keybd_event(0x48, 0, 0, UIntPtr.Zero);
    keybd_event(0x48, 0, 2, UIntPtr.Zero);
    keybd_event(0x5B, 0, 3, UIntPtr.Zero);
  }

  // Windows keeps a list of the programs that use a microphone. These are the parts of it that lead there. The names with a _ are
  // things Windows has in between, which nobody needs here.
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator {}
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceEnumerator { void EnumAudioEndpoints(int direction, int state, out IDevices devices); }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevices { void GetCount(out int count); void Item(int number, out IDevice device); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice { void Activate(ref Guid what, int where, IntPtr more, [MarshalAs(UnmanagedType.IUnknown)] out object manager); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IManager { void _1(); void _2(); void GetSessionEnumerator(out ISessions sessions); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISessions { void GetCount(out int count); void GetSession(int number, out ISession session); }
  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISession {
    void GetState(out int state);
    void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9(); void _10();
    void GetProcessId(out int program);
  }

  static IDevices Microphones() {
    IDevices devices;
    ((IDeviceEnumerator)new DeviceEnumerator()).EnumAudioEndpoints(1, 1, out devices);      // those that hear, and that work
    return devices;
  }
  public static bool HasMicrophone() {
    int count;
    Microphones().GetCount(out count);
    return count > 0;
  }

  // The programs that are listening right now, by the numbers of their processes.
  public static int[] Listening() {
    var programs = new List<int>();
    var microphones = Microphones();
    int count, uses, state, program;
    microphones.GetCount(out count);
    for (int i = 0; i < count; i++) {
      IDevice microphone; object manager; ISessions sessions; ISession session;
      var what = typeof(IManager).GUID;
      microphones.Item(i, out microphone);
      microphone.Activate(ref what, 23, IntPtr.Zero, out manager);
      ((IManager)manager).GetSessionEnumerator(out sessions);
      sessions.GetCount(out uses);
      for (int j = 0; j < uses; j++) {
        sessions.GetSession(j, out session);
        session.GetState(out state);
        session.GetProcessId(out program);
        if (state == 1) programs.Add(program);
      }
    }
    return programs.ToArray();
  }
}
'@

# Is the chat in front, and are your fingers off the keys?
function Test-Ready($chat) { "$([Ears]::GetForegroundWindow())" -eq $chat -and -not [Ears]::Holding() }

# Why didn't it start? voice.js knows what to say about it.
function Get-Reason {
  $microphone = 'SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone'
  $online = 'HKCU:\Software\Microsoft\Speech_OneCore\Settings\OnlineSpeechPrivacy'
  foreach ($for in 'HKLM:', 'HKCU:') {
    if ((Get-ItemProperty "$for\$microphone" -ErrorAction SilentlyContinue).Value -eq 'Deny') { return 'locked' }
  }
  if ((Get-ItemProperty $online -ErrorAction SilentlyContinue).HasAccepted -ne 1) { return 'online' }
  'silent'
}

# It goes off by itself when the cursor leaves the text field. If it doesn't, for example because the chat got hidden, the same
# keys switch it off. They could also switch it on, so afterwards this looks again.
function Stop-Typing($typing) {
  foreach ($try in 1..4) {
    for ($time = [Diagnostics.Stopwatch]::StartNew(); $time.ElapsedMilliseconds -lt 600; Start-Sleep -Milliseconds 40) {
      if ([Ears]::Listening() -notcontains $typing) { return $true }
    }
    if ($try -lt 4) { [Ears]::PressWindowsH() }
  }
  $false
}

$next = $orders.ReadLineAsync()
while ($null -ne ($order = $next.GetAwaiter().GetResult())) {
  $next = $orders.ReadLineAsync()      # done: you want it to stop, or Teddy is gone
  $what, $chat = $order -split ' '
  if ($what -ne 'listen') { continue }
  try {
    if (-not [Ears]::HasMicrophone()) { Send-Answer @{ problem = 'none' }; continue }

    # The chat may still be on its way to the front. The voice typing would type into any other window too, so never open it there.
    $time = [Diagnostics.Stopwatch]::StartNew()
    while (-not ($ready = Test-Ready $chat) -and -not $next.IsCompleted -and $time.ElapsedMilliseconds -lt 4000) { Start-Sleep -Milliseconds 20 }
    if ($next.IsCompleted) { Send-Answer @{ on = $false }; continue }
    if (-not $ready) { Send-Answer @{ problem = 'front' }; continue }

    # Is the voice typing on already? If you used it in another window, it ends by itself now. If it stays on, you opened it here
    # yourself, and the keys would close it.
    foreach ($look in 1..10) {
      $others = [Ears]::Listening()
      $typing = $others | Where-Object { (Get-Process -Id $_ -ErrorAction SilentlyContinue).ProcessName -eq 'TextInputHost' } |
        Select-Object -First 1
      if (-not $typing) { break }
      Start-Sleep -Milliseconds 50
    }
    if (-not $typing) { [Ears]::PressWindowsH() }
    $time = [Diagnostics.Stopwatch]::StartNew()
    while (-not $typing -and $time.ElapsedMilliseconds -lt $(if ($next.IsCompleted) { 1500 } else { 7000 })) {      # it may be slow
      Start-Sleep -Milliseconds 40
      $typing = [Ears]::Listening() | Where-Object { $others -notcontains $_ } | Select-Object -First 1
    }
    if (-not $typing -and $next.IsCompleted) { Send-Answer @{ on = $false }; continue }
    if (-not $typing) { Send-Answer @{ problem = Get-Reason }; continue }

    Send-Answer @{ on = $true }
    while (-not $next.IsCompleted -and [Ears]::Listening() -contains $typing) { Start-Sleep -Milliseconds 80 }
    Send-Answer $(if (Stop-Typing $typing) { @{ on = $false } } else { @{ problem = 'still on' } })
  } catch { Send-Answer @{ problem = 'silent' } }
}
