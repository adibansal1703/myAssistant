# Teddy's ears. voice.js starts this. "listen" on a line: it listens for one sentence and gives it back as text. "enough" on a
# line: you are done talking. Every answer is one line of JSON.
#
# Windows does the real work, with "Online speech recognition": your voice goes to Microsoft, who send back the words. The
# microphone is only on between "listen" and the answer. Nothing is saved.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding $false
$orders = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$answers = New-Object IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$answers.AutoFlush = $true
function Send-Answer($answer) { $answers.WriteLine(($answer | ConvertTo-Json -Compress)) }
function Send-Problem($problem) {
  $first = $problem.Exception.GetBaseException()
  Send-Answer @{ problem = '0x{0:X8}' -f $first.HResult; words = $first.Message.Trim() }
}

try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [void][Windows.Media.SpeechRecognition.SpeechRecognizer, Windows.Media.SpeechRecognition, ContentType = WindowsRuntime]
  [void][Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $asTask = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and
    $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' } | Select-Object -First 1
  function Get-Task($work, $result) { $asTask.MakeGenericMethod($result).Invoke($null, @($work)) }

  # Your own language if Windows can write that down, or else the one Windows uses for speech.
  $can = [Windows.Media.SpeechRecognition.SpeechRecognizer]::SupportedTopicLanguages
  $language = $env:TEDDY_LANGUAGES -split ',' | ForEach-Object { $wanted = $_; $can | Where-Object LanguageTag -eq $wanted } | Select-Object -First 1
  if (-not $language) { $language = [Windows.Media.SpeechRecognition.SpeechRecognizer]::SystemSpeechLanguage }

  $ear = New-Object Windows.Media.SpeechRecognition.SpeechRecognizer $language      # this takes Windows a few seconds, but only once
  $ear.Timeouts.InitialSilenceTimeout = [TimeSpan]::FromSeconds(8)
  $ear.Timeouts.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.2)
  $ready = (Get-Task $ear.CompileConstraintsAsync() ([Windows.Media.SpeechRecognition.SpeechRecognitionCompilationResult])).GetAwaiter().GetResult()
  if ("$($ready.Status)" -ne 'Success') { throw "$($ready.Status)" }
} catch { Send-Problem $_; exit 1 }

$next = $orders.ReadLineAsync()
while ($null -ne ($order = $next.GetAwaiter().GetResult())) {
  $next = $orders.ReadLineAsync()
  if ($order -ne 'listen') { continue }
  try {
    $hearing = Get-Task $ear.RecognizeAsync() ([Windows.Media.SpeechRecognition.SpeechRecognitionResult])
    Send-Answer @{ listening = $true }
    if ([Threading.Tasks.Task]::WaitAny($hearing, $next) -eq 1) { [void]$ear.StopRecognitionAsync() }      # it still gives what it heard so far
    $heard = $hearing.GetAwaiter().GetResult()
    Send-Answer @{ status = "$($heard.Status)"; text = "$($heard.Text)" }
  } catch { Send-Problem $_ }
}
