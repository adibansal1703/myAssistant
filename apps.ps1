# Teddy's hands in other apps. apps.js starts this, sends one job per line, and gets one line back for each. All in JSON.
#
# It uses what Windows offers to people who can't use a mouse or a screen (UI Automation). So it finds buttons and fields by
# their name and never has to guess where to click. A job is only looked at as data. No part of it is ever run as a command.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, UIAutomationClientsideProviders, System.Windows.Forms
$utf8 = New-Object Text.UTF8Encoding $false
$jobs = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$answers = New-Object IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$answers.AutoFlush = $true

$Element = [Windows.Automation.AutomationElement]
$Control = [Windows.Automation.ControlType]
$Value = [Windows.Automation.ValuePattern]
$Toggle = [Windows.Automation.TogglePattern]
$Choice = [Windows.Automation.SelectionItemPattern]
$Page = [Windows.Automation.TextPattern]

# Classic apps can't tell what they show. Windows has a part that knows them, but it doesn't get loaded when PowerShell asks. So
# this does it by hand. Without it, he can still work in newer apps.
try {
  $Element.Assembly.GetType('MS.Internal.Automation.ProxyManager').GetField('_defaultProxiesNeeded', 'NonPublic, Static').SetValue($null, $false)
  $classic = [AppDomain]::CurrentDomain.GetAssemblies() | Where-Object { $_.GetName().Name -eq 'UIAutomationClientsideProviders' }
  [Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly($classic.GetName())
} catch {}

$KINDS = @{ Button = 'button'; SplitButton = 'button'; CheckBox = 'check box'; ComboBox = 'dropdown'; DataItem = 'list item'; Document = 'field'
  Edit = 'field'; Hyperlink = 'link'; ListItem = 'list item'; MenuItem = 'menu item'; RadioButton = 'choice'; Slider = 'slider'; TabItem = 'tab'
  Text = 'text'; TreeItem = 'list item' }
$MOST = 300                   # things he gets to see at once
$things = @()                 # what he saw last. Their numbers start at 1
$chosen = @()                 # what was chosen there, such as the chat that is open
$look = 0                     # goes up with every look, so old numbers can't get mixed up with new ones
$paying = '(?!)'              # the names of buttons for paying

# Asks for everything about a thing at once. Asking one by one is far too slow in a big window.
$atOnce = New-Object Windows.Automation.CacheRequest
$atOnce.TreeScope = 'Element'
foreach ($about in $Element::NameProperty, $Element::ControlTypeProperty, $Element::AutomationIdProperty, $Element::IsPasswordProperty,
  $Element::IsEnabledProperty, $Element::IsOffscreenProperty, $Value::ValueProperty, $Value::IsReadOnlyProperty, $Toggle::ToggleStateProperty, $Choice::IsSelectedProperty) { $atOnce.Add($about) }
$ofKind = [Windows.Automation.Condition[]]@($KINDS.Keys | ForEach-Object { New-Object Windows.Automation.PropertyCondition $Element::ControlTypeProperty, $Control::$_ })
$anywhere = New-Object Windows.Automation.OrCondition $ofKind
$onScreen = New-Object Windows.Automation.AndCondition (New-Object Windows.Automation.PropertyCondition $Element::IsOffscreenProperty, $false), $anywhere

function Get-Short($text, $most) {
  $text = "$text" -replace '\s+', ' '
  $text = $text.Trim()
  if ($text.Length -gt $most) { $text.Substring(0, $most) + '...' } else { $text }
}
function Get-Letters($text) { "$text" -replace '[^\p{L}\p{M}]' }
function Get-Label($about) { Get-Short $(if ("$($about.Name)".Trim()) { $about.Name } else { $about.AutomationId }) 120 }

function Get-Window($handle) {
  $window = $Element::FromHandle([IntPtr][long]$handle)
  if ($window.Current.ProcessId -eq $env:TEDDY_PID) { throw 'That is Teddy himself.' }      # or he could press your Yes
  $window
}

function Show-Window($window) {
  $is = $null
  if ($window.TryGetCurrentPattern([Windows.Automation.WindowPattern]::Pattern, [ref]$is) -and $is.Current.WindowVisualState -eq 'Minimized') {
    $is.SetWindowVisualState('Normal')
    Start-Sleep -Milliseconds 400
  }
}

function Get-Windows {
  $isWindow = New-Object Windows.Automation.PropertyCondition $Element::ControlTypeProperty, $Control::Window
  $found = foreach ($window in $Element::RootElement.FindAll('Children', $isWindow)) {
    try {
      $about = $window.Current
      if (-not $about.Name -or $about.ProcessId -eq $env:TEDDY_PID) { continue }
      $process = Get-Process -Id $about.ProcessId
      $name = try { $process.MainModule.FileVersionInfo.FileDescription } catch {}
      if (-not $name -or $process.ProcessName -eq 'ApplicationFrameHost') { $name = $about.Name }      # apps from the Store share that one
      @{ handle = $about.NativeWindowHandle; title = (Get-Short $about.Name 120); app = (Get-Short $name 60); program = $process.ProcessName }
    } catch {}      # it closed just now
  }
  @{ windows = @($found) }
}

function Find-All($window, $where) {
  $tries = if ($window.Current.ClassName -like 'Chrome*') { 1..4 } else { 1 }      # those only start to tell what they show when somebody asks
  foreach ($try in $tries) {
    $asking = $atOnce.Activate()
    try { $all = $window.FindAll('Descendants', $where) } finally { $asking.Dispose() }
    if ($all.Count -gt 25) { break }
    if ($try -lt @($tries).Count) { Start-Sleep -Milliseconds 400 }
  }
  $all
}

function Get-Things($job) {
  $window = Get-Window $job.window
  Show-Window $window
  $script:look++
  foreach ($where in $onScreen, $anywhere) {
    $script:things = @()
    $script:chosen = @()
    $last = ''
    $list = foreach ($thing in (Find-All $window $where)) {
      if ($script:things.Count -ge $MOST) { break }
      $about = $thing.Cached
      $is = $thing.GetCachedPropertyValue($Choice::IsSelectedProperty, $true)      # true or false if you can choose it, or else something odd
      if ($is -eq $true -and $script:chosen.Count -lt 10) { $script:chosen += $thing }
      if ($job.find -and "$($about.Name) $($about.AutomationId)".IndexOf($job.find, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
      $kind = $KINDS[($about.ControlType.ProgrammaticName -replace '^ControlType\.')]
      $name = Get-Label $about
      if ($kind -eq 'text' -and (-not $name -or $name -eq $last)) { continue }      # a button often has its name in it a second time
      $last = $name
      $fact = @{ number = $script:things.Count + 1; kind = $kind; name = $name }
      if (-not $about.IsEnabled) { $fact.off = $true }
      if ($about.IsOffscreen) { $fact.away = $true }
      if ($about.IsPassword) { $fact.secret = $true }
      elseif ($kind -in 'field', 'dropdown') {
        $in = $thing.GetCachedPropertyValue($Value::ValueProperty, $true)
        $fixed = $thing.GetCachedPropertyValue($Value::IsReadOnlyProperty, $true) -eq $true
        $can = $null
        if ($in -isnot [string] -and $thing.TryGetCurrentPattern($Page::Pattern, [ref]$can)) {      # a whole page of text, such as in Notepad
          $in = $can.DocumentRange.GetText(600)
          $fixed = $can.DocumentRange.GetAttributeValue($Page::IsReadOnlyAttribute) -eq $true
        }
        if ($in) { $fact.value = Get-Short $in 600 }
        if ($fixed -and $kind -eq 'field') { $fact.kind = 'text' }
      }
      $state = $thing.GetCachedPropertyValue($Toggle::ToggleStateProperty, $true)
      if ($state -is [Windows.Automation.ToggleState]) { $fact.on = $state -eq 'On' }
      if ($is -is [bool]) { $fact.choose = $true; if ($is) { $fact.on = $true } }
      $script:things += $thing
      $fact
    }
    if (-not $job.find -or $script:things.Count) { break }      # or else it may be where you would have to scroll to
  }
  @{ look = $script:look; title = (Get-Short $window.Current.Name 120); things = @($list); more = $script:things.Count -ge $MOST
    chosen = @($script:chosen | ForEach-Object { Get-Short (Get-Label $_.Cached) 40 } | Where-Object { $_ } | Select-Object -First 3) }
}

# Keys go to whatever has the cursor. This makes sure that it is in the window you said yes to, and in the right field there.
function Get-Cursor($window, $thing) {
  $cursor = $Element::FocusedElement
  $up = [Windows.Automation.TreeWalker]::RawViewWalker
  $right = -not $thing
  $top = $null
  for ($at = $cursor; $at -and $at -ne $Element::RootElement -and $top -ne $window; $at = $up.GetParent($at)) {
    if ($thing -and $at -eq $thing) { $right = $true }
    $top = $at
  }
  # A menu that hangs loose is still a part of the app. Another window isn't, not even one of the same app.
  if ($top -ne $window -and (-not $top -or $top.Current.ProcessId -ne $window.Current.ProcessId -or $top.Current.ControlType -eq $Control::Window)) {
    throw 'another window came in front of it'
  }
  if (-not $right) { throw 'the cursor can not go there' }
  $cursor
}

function Set-Front($window, $thing) {
  Show-Window $window
  try { $(if ($thing) { $thing } else { $window }).SetFocus() } catch { [void](New-Object -ComObject WScript.Shell).AppActivate($window.Current.ProcessId) }
  Start-Sleep -Milliseconds 200
}

function Send-Keys($window, $thing, $keys) {
  $cursor = (Get-Cursor $window $thing).Current
  if ($cursor.IsPassword) { throw 'that is a password field' }
  if ($keys -match 'ENTER| ' -and (Get-Label $cursor) -match $script:paying) { throw 'that is a button for paying' }
  [Windows.Forms.SendKeys]::SendWait($keys)
}

function Get-Written($thing) {
  $can = $null
  if ($thing.TryGetCurrentPattern($Value::Pattern, [ref]$can) -and $can.Current.Value) { return $can.Current.Value }
  if ($thing.TryGetCurrentPattern($Page::Pattern, [ref]$can)) { return $can.DocumentRange.GetText(-1) }
  ''
}
# Is the text in the field now? Every app shows spaces, new lines and emojis in its own way, so those don't count.
function Get-Core($text) { "$text" -replace '[^\p{L}\p{M}\p{N}]' }
function Test-Written($thing, $before, $text) {
  $now = Get-Written $thing
  $now -cne $before -and (Get-Core $now).Contains((Get-Core $text))
}

# Pastes a text in a field, and then gives you your own clipboard back. Its history doesn't get to see this.
function Send-Text($window, $thing, $text) {
  $yours = New-Object Windows.Forms.DataObject
  $there = [Windows.Forms.Clipboard]::GetDataObject()
  if ($there) { foreach ($format in $there.GetFormats($false)) { try { $yours.SetData($format, $there.GetData($format)) } catch {} } }
  $mine = New-Object Windows.Forms.DataObject
  $mine.SetText($text)
  foreach ($format in 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard', 'ExcludeClipboardContentFromMonitorProcessing') { $mine.SetData($format, (New-Object IO.MemoryStream (, [byte[]](0, 0, 0, 0)))) }
  [Windows.Forms.Clipboard]::SetDataObject($mine, $true, 5, 60)
  $before = Get-Written $thing
  $underway = $false
  try {
    Send-Keys $window $thing '^v'
    $underway = $true
    $patience = [Diagnostics.Stopwatch]::StartNew()
    while (-not (Test-Written $thing $before $text)) {
      if ($patience.Elapsed.TotalSeconds -gt 6) { throw 'you can not see that text there. Maybe it did not arrive. It is on the clipboard now, so they can paste it with Ctrl+V' }
      Start-Sleep -Milliseconds 100
    }
    $underway = $false
  } finally {
    # A slow app only looks at the clipboard later. If yours were back by then, it would paste that, and it may be private.
    if (-not $underway) {
      if ($yours.GetFormats().Count) { [Windows.Forms.Clipboard]::SetDataObject($yours, $true, 5, 60) } else { [Windows.Forms.Clipboard]::Clear() }
    }
  }
}

function Invoke-Press($window, $thing) {
  $can = $null
  if ($thing.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$can)) { $can.Invoke() }
  elseif ($thing.TryGetCurrentPattern($Toggle::Pattern, [ref]$can)) { $can.Toggle() }
  elseif ($thing.TryGetCurrentPattern($Choice::Pattern, [ref]$can)) { $can.Select() }
  elseif ($thing.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$can)) {
    if ($can.Current.ExpandCollapseState -eq 'Expanded') { $can.Collapse() } else { $can.Expand() }
  } else {
    Set-Front $window $thing
    Send-Keys $window $thing '{ENTER}'
  }
}

# Only shows something else, such as another tab. This is what he may do without a yes, so it never presses anything.
function Invoke-Choose($thing) {
  $can = $thing.GetCurrentPattern($Choice::Pattern)
  $can.Select()
  Start-Sleep -Milliseconds 150
  if (-not $can.Current.IsSelected) { throw 'it can not be chosen like that. Use keys, such as down and enter' }
}

function Invoke-Write($window, $thing, $text, $replace) {
  $text = $text -replace '\r?\n', "`r`n"
  $before = Get-Written $thing
  if ($replace -and $before -ceq $text) { return }
  $can = $null
  # Web pages don't notice it when a text is just put in, so those get it the way you would do it.
  if ($thing.Current.FrameworkId -ne 'Chrome' -and $thing.TryGetCurrentPattern($Value::Pattern, [ref]$can) -and -not $can.Current.IsReadOnly) {
    try { $can.SetValue($(if ($replace) { $text } else { $can.Current.Value + $text })) } catch {}
    if (Test-Written $thing $before $text) { return }
    if ((Get-Written $thing) -cne $before) { throw 'the field does not take that text as it is' }
  }
  Set-Front $window $thing
  if ($replace -and $thing.Current.FrameworkId -ne 'Chrome' -and $thing.TryGetCurrentPattern($Page::Pattern, [ref]$can)) { $can.DocumentRange.Select() }
  else { Send-Keys $window $thing $(if ($replace) { '^a' } else { '^{END}' }) }
  Send-Text $window $thing $text
  if ($replace -and (Get-Core (Get-Written $thing)) -cne (Get-Core $text)) { throw 'what was there before is still there too' }
}

function Invoke-Steps($job) {
  $window = Get-Window $job.window
  $script:paying = $job.paying
  $done = 0
  try {
    # You said yes to what was there when he looked, and that may be a while ago.
    if ($job.look -ne $script:look -or (Get-Letters (Get-Short $window.Current.Name 120)) -cne (Get-Letters $job.title)) { throw 'it has changed since you looked' }
    foreach ($thing in $script:chosen) {
      if ($thing.GetCurrentPropertyValue($Choice::IsSelectedProperty) -ne $true) { throw 'something else is chosen there now' }
    }
    foreach ($step in $job.steps) {
      $thing = $null
      if ($step.on) {
        $thing = $script:things[$step.on - 1]
        $about = $thing.Current
        if ((Get-Label $about) -cne $step.name) { throw 'it has changed since you looked' }
        if ($about.IsPassword) { throw 'that is a password field' }
        if (-not $about.IsEnabled) { throw 'it is switched off right now' }
      }
      if ($step.do -eq 'choose') { Invoke-Choose $thing }
      elseif ($step.do -eq 'press') { Invoke-Press $window $thing }
      elseif ($step.do -eq 'keys') { Set-Front $window $thing; Send-Keys $window $thing $step.keys }
      else { Invoke-Write $window $thing $step.text ($step.do -eq 'replace') }
      $done++
      Start-Sleep -Milliseconds 350      # the app needs a moment
    }
    @{ done = $done }
  } catch { @{ done = $done; stuck = $_.Exception.GetBaseException().Message } }
}

function Set-Window($job) {
  $window = Get-Window $job.window
  $can = $window.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
  if ($job.how -eq 'close') {
    $can.Close()
    foreach ($wait in 1..12) {
      Start-Sleep -Milliseconds 150
      try { if (-not $window.Current.Name) { break } } catch { break }
      if ($wait -eq 12) { return @{ still = $true } }      # it asks whether to save something, for example
    }
  }
  elseif ($job.how -eq 'show') { Show-Window $window; try { $window.SetFocus() } catch { [void](New-Object -ComObject WScript.Shell).AppActivate($window.Current.ProcessId) } }
  else { $can.SetWindowVisualState($(if ($job.how -eq 'minimize') { 'Minimized' } else { 'Maximized' })) }
  @{ done = 1 }
}

# The keys for sound and music that some keyboards have. Each press of louder or quieter is 2%.
function Send-MediaKey($key, $times = 1) { if ($times -gt 0) { (New-Object -ComObject WScript.Shell).SendKeys((New-Object string ([char]$key), $times)) } }

function Set-Computer($job) {
  if ($job.what -eq 'mute') { Send-MediaKey 173 }
  if ($job.what -eq 'next') { Send-MediaKey 176 }
  if ($job.what -eq 'previous') { Send-MediaKey 177 }
  if ($job.what -eq 'play_pause') { Send-MediaKey 179 }
  if ($job.what -eq 'show_desktop') { (New-Object -ComObject Shell.Application).MinimizeAll() }
  if ($job.what -eq 'lock') { & "$env:SystemRoot\System32\rundll32.exe" 'user32.dll,LockWorkStation' }
  if ($job.what -eq 'volume') {
    if ($null -ne $job.level) { Send-MediaKey 174 50; Send-MediaKey 175 ([math]::Round($job.level / 2)) }
    elseif ($job.by -lt 0) { Send-MediaKey 174 ([math]::Round(-$job.by / 2)) } else { Send-MediaKey 175 ([math]::Round($job.by / 2)) }
  }
  if ($job.what -eq 'brightness') {
    $now = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1
    if (-not $now) { throw 'The brightness of this screen can only be changed on the screen itself.' }
    $level = if ($null -ne $job.level) { $job.level } else { $now.CurrentBrightness + $job.by }
    $level = [math]::Max(0, [math]::Min(100, $level))
    Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1 |
      Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]0; Brightness = [byte]$level } | Out-Null
    return @{ level = $level }
  }
  @{ done = 1 }
}

while ($null -ne ($line = $jobs.ReadLine())) {
  try {
    $job = $line | ConvertFrom-Json
    $answer = switch ($job.do) {
      'windows' { Get-Windows }
      'look' { Get-Things $job }
      'steps' { Invoke-Steps $job }
      'window' { Set-Window $job }
      'control' { Set-Computer $job }
    }
  } catch { $answer = @{ problem = $_.Exception.GetBaseException().Message } }
  $answers.WriteLine(($answer | ConvertTo-Json -Compress -Depth 5))
}
