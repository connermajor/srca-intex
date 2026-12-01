<#
.SYNOPSIS
  Creates (or updates, or removes) the SRCA network in AWS from infra/srca-network.yaml, safely, with one command.

.DESCRIPTION
  Does these steps, and tells you what it is doing at each one:
    1. checks the AWS command line tool is installed and you are signed in
    2. SHOWS YOU which AWS account and Region it is about to use, and asks before changing anything
    3. checks the template is valid
    4. creates the CloudFormation stack (or updates it if it already exists) and waits
    5. prints the new network's IDs, saves them to infra/network-outputs.json, and tells you what to screenshot

  What it does NOT do: it never asks for, prints, or saves your keys or passwords; it only ever touches the ONE stack named below; it
  creates nothing outside that stack. The stack makes a VPC, subnets, route tables, an internet gateway, an S3 endpoint, three security
  groups, and a database subnet group. None of those cost money by themselves (there is no NAT gateway). It makes no database, servers,
  or load balancer.

  Works in Windows PowerShell 5.1 and PowerShell 7 (Windows, Mac, Linux).

.PARAMETER Region
  The AWS Region. Default us-west-2 (Oregon), the same Region as the rest of our setup.
.PARAMETER StackName
  The CloudFormation stack name. Default srca-network.
.PARAMETER AwsProfile
  Optional: a named AWS CLI profile (for example one set up with `aws configure sso`).
.PARAMETER CheckOnly
  Check everything and say what WOULD happen, but change nothing.
.PARAMETER Delete
  Remove the stack (and everything in it). Only for cleaning up. It refuses to run unless you type the stack name to confirm.
.PARAMETER Yes
  Skip the "are you sure" question for a normal deploy. (Delete always asks.)

.EXAMPLE
  .\infra\deploy-network.ps1 -CheckOnly      # look, change nothing (do this first)
.EXAMPLE
  .\infra\deploy-network.ps1                 # deploy; it asks you to confirm the account and Region
.EXAMPLE
  .\infra\deploy-network.ps1 -AwsProfile srca -Yes
#>
[CmdletBinding()]
param(
  [string]$Region = 'us-west-2',
  [string]$StackName = 'srca-network',
  [string]$TemplatePath = (Join-Path $PSScriptRoot 'srca-network.yaml'),
  [string]$AwsProfile,
  [switch]$CheckOnly,
  [switch]$Delete,
  [switch]$Yes
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$env:AWS_PAGER = ''     # never open a pager ('less') that would wait for a keypress inside a script

function Say([string]$Text, [string]$Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }
function Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Fail([string]$Text) { Write-Host ''; Write-Host "STOPPED: $Text" -ForegroundColor Red; exit 1 }

# Runs the AWS command line tool and returns its exit code and text. A failing command does not throw by itself, so we can explain it.
# (PowerShell 5.1 turns anything a program writes to its error stream into an exception, so the setting is relaxed just for this call.)
function Invoke-Aws {
  param([string[]]$AwsArgs, [switch]$Stream)
  $all = @($AwsArgs) + @('--region', $Region)
  if ($AwsProfile) { $all += @('--profile', $AwsProfile) }
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    # In stream mode the tool's output goes straight to the screen ('| Out-Host') so it is not mixed into what this function returns.
    if ($Stream) { & aws @all | Out-Host; $text = '' }
    else { $text = (& aws @all 2>&1 | ForEach-Object { "$_" }) -join "`n" }
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $previous }
  return [pscustomobject]@{ ExitCode = $code; Text = $text }
}

function Confirm-Typed([string]$Prompt, [string]$Expected) {
  $answer = Read-Host $Prompt
  return ($answer.Trim() -eq $Expected)
}

Say 'SRCA network deploy' 'White'
Say 'This script never reads, prints, or saves your AWS keys. It only touches the one CloudFormation stack named below.'

# ---- 1. is the AWS tool there, and are you signed in? ----------------------------------------------------------------------------------------
Step 'Checking the AWS command line tool'
if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
  Fail "The AWS command line tool ('aws') was not found. Install AWS CLI version 2 (https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), open a NEW PowerShell window, and run this again."
}
$version = Invoke-Aws -AwsArgs @('--version')
Say ("Found: " + ($version.Text -split "`n")[0]) 'Green'

Step 'Checking who you are signed in as'
$who = Invoke-Aws -AwsArgs @('sts', 'get-caller-identity', '--output', 'json')
if ($who.ExitCode -ne 0) {
  Fail ("AWS did not accept your sign-in. Set it up first (for example 'aws configure sso' and then 'aws sso login', or 'aws configure'), or pass -AwsProfile NAME.`nAWS said: " + $who.Text)
}
$identity = $who.Text | ConvertFrom-Json
Say ("Account:  " + $identity.Account) 'Green'
Say ("Signed in as: " + $identity.Arn) 'Green'
Say ("Region:   " + $Region) 'Green'
if ($Region -ne 'us-west-2') { Say "NOTE: our plan uses us-west-2. You chose $Region. That is fine only if everyone else on the team uses the same Region." 'Yellow' }

# ---- 2. is the template there and valid? -------------------------------------------------------------------------------------------------------
Step 'Checking the template'
if (-not (Test-Path -LiteralPath $TemplatePath)) { Fail "Template not found: $TemplatePath" }
$template = (Resolve-Path -LiteralPath $TemplatePath).Path
$valid = Invoke-Aws -AwsArgs @('cloudformation', 'validate-template', '--template-body', ("file://" + $template), '--output', 'json')
if ($valid.ExitCode -ne 0) { Fail ("AWS says the template is not valid:`n" + $valid.Text) }
Say 'The template is valid.' 'Green'

# ---- 3. does the stack already exist? ------------------------------------------------------------------------------------------------------------
Step "Looking for an existing stack named '$StackName'"
$existing = Invoke-Aws -AwsArgs @('cloudformation', 'describe-stacks', '--stack-name', $StackName, '--output', 'json')
$status = $null
if ($existing.ExitCode -eq 0) {
  $status = (($existing.Text | ConvertFrom-Json).Stacks | Select-Object -First 1).StackStatus
  Say "Found it. Status: $status" 'Yellow'
} elseif ($existing.Text -match 'does not exist') {
  Say 'None yet. This will be a fresh install.' 'Green'
} else {
  Fail ("Could not look for the stack:`n" + $existing.Text)
}

if ($CheckOnly) {
  Step 'Check only: nothing was changed'
  if ($Delete) { Say "With -Delete it would remove the stack '$StackName'." }
  elseif ($status) { Say "A normal run would update the existing stack (status $status)." }
  else { Say "A normal run would create the stack '$StackName' in account $($identity.Account), Region $Region." }
  exit 0
}

# ---- remove the stack (cleaning up) ----------------------------------------------------------------------------------------------------------------
function Remove-Stack {
  Step "Deleting the stack '$StackName'"
  Say 'Everything the stack created (the VPC, subnets, and security groups) will be removed. If a database, servers, or a load balancer still use this network, AWS will refuse and tell you what to delete first.' 'Yellow'
  $del = Invoke-Aws -AwsArgs @('cloudformation', 'delete-stack', '--stack-name', $StackName)
  if ($del.ExitCode -ne 0) { Fail ("Delete request failed:`n" + $del.Text) }
  Say 'Waiting for AWS to finish (about a minute)...'
  $wait = Invoke-Aws -AwsArgs @('cloudformation', 'wait', 'stack-delete-complete', '--stack-name', $StackName)
  if ($wait.ExitCode -ne 0) { Fail ("The stack did not finish deleting. Open CloudFormation, the stack's Events tab, and read the first DELETE_FAILED line. Usually something else (a database, servers) still uses the network.`n" + $wait.Text) }
  Say 'Deleted.' 'Green'
}

if ($Delete) {
  if (-not $status) { Say "There is no stack named '$StackName' to delete." 'Yellow'; exit 0 }
  Say ''
  Say "You are about to DELETE the stack '$StackName' in account $($identity.Account), Region $Region." 'Red'
  if (-not (Confirm-Typed "Type the stack name ($StackName) to confirm, or anything else to cancel" $StackName)) { Say 'Cancelled. Nothing was changed.'; exit 0 }
  Remove-Stack
  exit 0
}

# A previous attempt that failed and rolled back leaves a stack that cannot be updated. Nothing is left in it, so it is safe to remove first.
if ($status -eq 'ROLLBACK_COMPLETE' -or $status -eq 'CREATE_FAILED') {
  Say "The earlier attempt failed and rolled back (status $status). It must be removed before trying again. Nothing useful is in it." 'Yellow'
  if (-not (Confirm-Typed "Type the stack name ($StackName) to remove the failed stack and retry, or anything else to cancel" $StackName)) { Say 'Cancelled. Nothing was changed.'; exit 0 }
  Remove-Stack
  $status = $null
} elseif ($status -and $status -notmatch '(CREATE|UPDATE)_COMPLETE$') {
  Fail "The stack is in the state '$status'. Wait for it to finish (CloudFormation console, Events tab) or look at what went wrong, then run this again."
}

# ---- 4. confirm, then deploy -----------------------------------------------------------------------------------------------------------------------
Step 'Ready to deploy'
Say "  Account: $($identity.Account)"
Say "  Region:  $Region"
Say "  Stack:   $StackName  ($(if ($status) { 'update' } else { 'create' }))"
Say "  Creates: a VPC, 4 subnets in 2 zones, route tables, an internet gateway, an S3 endpoint, 3 security groups, a database subnet group (no running servers; no hourly cost)."
if (-not $Yes) {
  $go = Read-Host 'Is that the right account and Region? Type y to deploy'
  if ($go.Trim().ToLower() -ne 'y') { Say 'Cancelled. Nothing was changed.'; exit 0 }
}

Step 'Deploying (this takes 1 to 3 minutes)'
$deploy = Invoke-Aws -Stream -AwsArgs @('cloudformation', 'deploy', '--template-file', $template, '--stack-name', $StackName, '--tags', 'Course=IS404', 'Application=SRCA', '--no-fail-on-empty-changeset')
if ($deploy.ExitCode -ne 0) {
  Say ''
  Say 'The deploy failed. The first failure reasons AWS recorded:' 'Red'
  $events = Invoke-Aws -AwsArgs @('cloudformation', 'describe-stack-events', '--stack-name', $StackName, '--query', "StackEvents[?contains(ResourceStatus,'FAILED')].[LogicalResourceId,ResourceStatusReason]", '--output', 'json')
  if ($events.ExitCode -eq 0) { ($events.Text | ConvertFrom-Json) | Select-Object -First 5 | ForEach-Object { Say ("  " + $_[0] + ": " + $_[1]) 'Red' } }
  Fail "Fix the reason above, then run this script again (it will clean up the failed attempt for you)."
}

# ---- 5. show what was made --------------------------------------------------------------------------------------------------------------------------
Step 'Done. What was created'
$described = Invoke-Aws -AwsArgs @('cloudformation', 'describe-stacks', '--stack-name', $StackName, '--output', 'json')
if ($described.ExitCode -ne 0) { Fail ("The stack was created but I could not read it back:`n" + $described.Text) }
$stack = ($described.Text | ConvertFrom-Json).Stacks | Select-Object -First 1
Say "Stack status: $($stack.StackStatus)" 'Green'
$outputs = [ordered]@{}
foreach ($o in $stack.Outputs) { $outputs[$o.OutputKey] = $o.OutputValue; Say ("  {0,-24} {1}" -f $o.OutputKey, $o.OutputValue) }
$file = Join-Path $PSScriptRoot 'network-outputs.json'
([pscustomobject]@{ account = $identity.Account; region = $Region; stack = $StackName; status = $stack.StackStatus; outputs = $outputs } | ConvertTo-Json -Depth 5) | Set-Content -LiteralPath $file -Encoding UTF8
Say "Saved these IDs to $file (it is not committed to git)." 'Gray'

$console = "https://$Region.console.aws.amazon.com/cloudformation/home?region=$Region#/stacks"
Say ''
Say 'What to do next' 'White'
Say "  1. Screenshot for the extra credit: open $console , click '$StackName', choose the Events tab, and capture it showing CREATE_COMPLETE (or UPDATE_COMPLETE)."
Say "  2. Save it as docs/is404/evidence/cloudformation-stack.png"
if ($outputs.Contains('VpcId')) { Say ("  3. In CloudShell, set VPC_ID=`"" + $outputs['VpcId'] + "`" for the two commands in the IS 404 handoff (section 3).") }
Say '  4. Use the security group, subnet, and database-subnet-group names above when you build the database and Elastic Beanstalk (AWS guide, sections 6 and 10).'
