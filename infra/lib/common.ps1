# infra/lib/common.ps1: helpers shared by the infra/aws-*.ps1 scripts. It is "dot-sourced" (loaded) by each script, so the helpers run in that script's scope.
# Works in Windows PowerShell 5.1 and PowerShell 7.
#
# Rules every script built on this file follows:
#   * It shows the AWS account and Region and asks before it changes anything (Confirm-Go).
#   * It never prints a password or key. Secret values are made inside PowerShell, handed to AWS through a temporary file that is
#     deleted straight afterwards, and are never written to the screen, the log, or a file that stays on disk.
#   * Every creating script is safe to run twice: it looks first and skips what already exists.

function Say([string]$Text, [string]$Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }
function Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Fail([string]$Text) { Write-Host ''; Write-Host "STOPPED: $Text" -ForegroundColor Red; exit 1 }

function Initialize-Aws([string]$Region, [string]$AwsProfile) {
  $script:Region = $Region
  $script:AwsProfile = $AwsProfile
  $env:AWS_PAGER = ''     # never open a pager that waits for a keypress inside a script
}

# Runs the AWS command line tool; returns ExitCode and Text. Does not throw on failure, so callers can explain it.
# (Windows PowerShell 5.1 turns anything a program writes to its error stream into an exception, so that setting is relaxed for the call.)
function Invoke-Aws {
  param([string[]]$AwsArgs, [switch]$Stream)
  $all = @($AwsArgs) + @('--region', $script:Region)
  if ($script:AwsProfile) { $all += @('--profile', $script:AwsProfile) }
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($Stream) { & aws @all | Out-Host; $text = '' }
    else { $text = (& aws @all 2>&1 | ForEach-Object { "$_" }) -join "`n" }
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $previous }
  return [pscustomobject]@{ ExitCode = $code; Text = $text }
}

# Same as Invoke-Aws but stops with an explanation if the command fails.
function Invoke-AwsOrFail {
  param([string]$What, [string[]]$AwsArgs)
  $r = Invoke-Aws -AwsArgs $AwsArgs
  if ($r.ExitCode -ne 0) { Fail ("$What failed.`nAWS said: " + $r.Text) }
  return $r
}

# Is the tool installed, and who are you signed in as? Shows the account and Region, and returns the identity.
function Test-AwsReady {
  Step 'Checking the AWS command line tool'
  if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
    Fail "The AWS command line tool ('aws') was not found. Install AWS CLI version 2 (https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), open a NEW PowerShell window, and run this again."
  }
  $v = Invoke-Aws -AwsArgs @('--version')
  Say ('Found: ' + ($v.Text -split "`n")[0]) 'Green'
  Step 'Checking who you are signed in as'
  $who = Invoke-Aws -AwsArgs @('sts', 'get-caller-identity', '--output', 'json')
  if ($who.ExitCode -ne 0) { Fail ("AWS did not accept your sign-in. Set it up first (for example 'aws configure sso' then 'aws sso login'), or pass -AwsProfile NAME.`nAWS said: " + $who.Text) }
  $identity = $who.Text | ConvertFrom-Json
  Say ('Account:      ' + $identity.Account) 'Green'
  Say ('Signed in as: ' + $identity.Arn) 'Green'
  Say ('Region:       ' + $script:Region) 'Green'
  if ($script:Region -ne 'us-west-2') { Say "NOTE: our plan uses us-west-2. You chose $($script:Region); that is only right if the whole team uses it." 'Yellow' }
  return $identity
}

# Shows what is about to happen and waits for a y. -Yes skips it.
function Confirm-Go([string[]]$Lines, [switch]$Yes) {
  Step 'Ready to make these changes'
  foreach ($l in $Lines) { Say "  $l" }
  if ($Yes) { return }
  $go = Read-Host 'Is that the right account and Region, and are you happy with the above? Type y to continue'
  if ($go.Trim().ToLower() -ne 'y') { Say 'Cancelled. Nothing was changed.'; exit 0 }
}

function Confirm-Typed([string]$Prompt, [string]$Expected) { return ((Read-Host $Prompt).Trim() -eq $Expected) }

# Random text from a cryptographic generator, with no bias between characters. Used for passwords and keys; never printed.
function New-RandomText([int]$Length, [string]$Alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789') {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $limit = 256 - (256 % $Alphabet.Length)
  $buffer = New-Object byte[] 1
  $sb = New-Object System.Text.StringBuilder
  try {
    while ($sb.Length -lt $Length) {
      $rng.GetBytes($buffer)
      if ($buffer[0] -lt $limit) { [void]$sb.Append($Alphabet[$buffer[0] % $Alphabet.Length]) }
    }
  } finally { $rng.Dispose() }
  return $sb.ToString()
}

# Writes JSON (or any text) to a temporary file and returns its path. The caller deletes it with Remove-TempFile in a finally block.
function New-TempFile([string]$Content, [string]$Extension = '.json') {
  $path = Join-Path ([System.IO.Path]::GetTempPath()) ('srca-' + [guid]::NewGuid().ToString('N') + $Extension)
  [System.IO.File]::WriteAllText($path, $Content, (New-Object System.Text.UTF8Encoding($false)))
  if ($PSVersionTable.PSVersion.Major -ge 6 -and -not $IsWindows) { & chmod 600 $path 2>$null }
  return $path
}
function Remove-TempFile([string]$Path) {
  if ($Path -and (Test-Path -LiteralPath $Path)) {
    try { [System.IO.File]::WriteAllText($Path, ('0' * 64)) } catch { }     # overwrite first, then delete
    Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  }
}
function ConvertTo-FileUrl([string]$Path) { return 'file://' + $Path }

# A small record of resource NAMES and ARNs (never secrets) so later scripts can find what earlier ones made. Not committed to git.
function Get-ResourcesPath { return (Join-Path $PSScriptRoot '../aws-resources.json') }
function Read-Resources {
  $p = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../aws-resources.json'))
  if (Test-Path -LiteralPath $p) { return (Get-Content -LiteralPath $p -Raw | ConvertFrom-Json) }
  return ([pscustomobject]@{})
}
function Save-Resources([hashtable]$Values) {
  $p = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../aws-resources.json'))
  $existing = Read-Resources
  $merged = [ordered]@{}
  foreach ($prop in $existing.PSObject.Properties) { $merged[$prop.Name] = $prop.Value }
  foreach ($k in $Values.Keys) { $merged[$k] = $Values[$k] }
  ([pscustomobject]$merged | ConvertTo-Json -Depth 5) | Set-Content -LiteralPath $p -Encoding UTF8
}

# The outputs of the network stack (srca-network): VPC, subnets, security groups. Reads them live from CloudFormation.
function Get-NetworkOutputs([string]$StackName = 'srca-network') {
  $r = Invoke-Aws -AwsArgs @('cloudformation', 'describe-stacks', '--stack-name', $StackName, '--output', 'json')
  if ($r.ExitCode -ne 0) { Fail "Could not find the network stack '$StackName'. Run .\infra\deploy-network.ps1 first.`nAWS said: $($r.Text)" }
  $stack = ($r.Text | ConvertFrom-Json).Stacks | Select-Object -First 1
  if ($stack.StackStatus -notmatch '(CREATE|UPDATE)_COMPLETE$') { Fail "The network stack is in the state '$($stack.StackStatus)'. Fix that first (see deploy-network.ps1)." }
  $o = @{}
  foreach ($out in $stack.Outputs) { $o[$out.OutputKey] = $out.OutputValue }
  return $o
}

$script:Tags = @('Key=Course,Value=IS404', 'Key=Application,Value=SRCA')
