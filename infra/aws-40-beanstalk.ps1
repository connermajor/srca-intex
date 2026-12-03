<#
.SYNOPSIS
  Step 4 of the AWS build: the web servers (Elastic Beanstalk) behind a load balancer. It STARTS COSTING MONEY: about $35 to $45 a month.

.DESCRIPTION
  Uploads the website (dist/srca-intex-<version>.zip, made by `npm run bundle`) and starts it as an Elastic Beanstalk environment:
    * Node.js 22 on Amazon Linux 2023, TWO servers kept in two different zones (multi-AZ), behind an Application Load Balancer
    * the servers use the roles from step 1 and the security group from step 0; the database accepts connections only from that group
    * the database login and the site's keys are NOT written here: they are environment properties that point at Secrets Manager
      (srca/database/app-role and srca/app/settings), and Beanstalk fetches the values itself when a server starts
    * health check at /health/live, "enhanced" health reporting, servers must use the newer metadata service (IMDSv2)
  Running it again later deploys a new zip to the same environment (and refreshes its environment properties).
  The load balancer needs permission to reach the servers. The servers' security group starts with no inbound rules, so after the environment
  exists this script adds ONE rule: port 80 from the load balancer's own security group, and nothing else.
  It does NOT set up HTTPS or your own domain yet (that needs the domain decision). Until then the site is reachable over plain http on
  Beanstalk's default address: fine for testing, not for the final handoff.

.PARAMETER CheckOnly   Look and say what would happen; change nothing.
.PARAMETER Delete      Shut the environment down (stops the servers and the load balancer). Asks you to type the environment name.
.PARAMETER BundlePath  The zip to deploy. Default: the newest dist/srca-intex-*.zip.
.PARAMETER SiteUrl     The site's public address, passed to the site as SITE_URL (used in its emails). Default: https://www.solomonrise-care.org
.PARAMETER TriageModelId  The Amazon Bedrock model (or inference profile) id the AI inquiry helper uses, passed to the site as TRIAGE_MODEL_ID. Leave it out and the helper uses its plain keyword rules; a deploy without it never removes a value set earlier. See docs/ai/ai-services.md.
.PARAMETER AnthropicApi  Turn on the AI inquiry helper through the Anthropic API: the site gets ANTHROPIC_API_KEY from the ANTHROPIC_API_KEY field
               of the srca/app/settings secret (add that field in Secrets Manager FIRST, or the servers cannot start). Leave it out and nothing changes.
.PARAMETER EmailFrom       Turns real email ON: the From address, for example "SR&C <no-reply@solomonrise-care.org>" (the domain must be verified in Amazon SES; run aws-50-ses.ps1 first). Without it a NEW environment sends nothing (messages are written to the server log) and a RUNNING one keeps whatever it had.
.PARAMETER EmailReplyTo     Where replies to our automatic emails go (a mailbox a person reads).
.PARAMETER NotifyEmail      Who is told when a new inquiry arrives; several addresses separated by commas. Without it, every admin is told.
.PARAMETER Yes         Skip the "are you sure" question for creating.
.EXAMPLE
  npm run bundle
  pwsh ./infra/aws-40-beanstalk.ps1 -CheckOnly
  pwsh ./infra/aws-40-beanstalk.ps1
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [string]$AppName = 'srca-intex', [string]$EnvName = 'srca-intex-prod',
      [string]$InstanceType = 't3.micro', [string]$BundlePath, [string]$SiteUrl = 'https://www.solomonrise-care.org', [string]$TriageModelId, [string]$EmailFrom, [string]$EmailReplyTo, [string]$NotifyEmail, [switch]$AnthropicApi, [int]$PollSeconds = 20, [int]$MaxWaitMinutes = 30,
      [switch]$CheckOnly, [switch]$Delete, [switch]$Yes)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile

Say 'SRCA AWS setup, step 4: the web servers' 'White'
$identity = Test-AwsReady

Step "Looking for an environment named '$EnvName'"
$envQuery = Invoke-AwsOrFail 'Looking for the environment' @('elasticbeanstalk', 'describe-environments', '--application-name', $AppName, '--environment-names', $EnvName, '--no-include-deleted', '--output', 'json')
$existingEnv = @(($envQuery.Text | ConvertFrom-Json).Environments) | Where-Object { $_.Status -ne 'Terminated' } | Select-Object -First 1
if ($existingEnv) { Say "Found it. Status: $($existingEnv.Status), health: $($existingEnv.Health)" 'Yellow' } else { Say 'None yet.' 'Green' }

# Waits until the environment reaches the wanted status. Our own loop: the built-in waiter gives up after about 7 minutes, too short for a first start.
function Wait-Environment([string]$Wanted) {
  $deadline = (Get-Date).AddMinutes($MaxWaitMinutes)
  while ($true) {
    $r = Invoke-AwsOrFail 'Checking the environment' @('elasticbeanstalk', 'describe-environments', '--application-name', $AppName, '--environment-names', $EnvName, '--include-deleted', '--output', 'json')
    $e = @(($r.Text | ConvertFrom-Json).Environments) | Sort-Object { $_.DateCreated } | Select-Object -Last 1
    if ($e -and $e.Status -eq $Wanted) { return $e }
    if ($e -and $Wanted -eq 'Ready' -and $e.Status -eq 'Terminated') { Fail 'The environment was shut down while starting. Open Elastic Beanstalk > Environments > Events in the console to see why, then run this again.' }
    if ((Get-Date) -gt $deadline) { Fail "Still not '$Wanted' after $MaxWaitMinutes minutes. Look at Elastic Beanstalk > Environments > Events in the console." }
    if ($e) { Say ("  ...status: $($e.Status), health: $($e.Health)") }
    if ($PollSeconds -gt 0) { Start-Sleep -Seconds $PollSeconds }
  }
}

# ---- deleting --------------------------------------------------------------------------------------------------------------------------------
if ($Delete) {
  if (-not $existingEnv) { Say "There is no environment named '$EnvName' to delete." 'Yellow'; exit 0 }
  Say ''; Say "You are about to SHUT DOWN the website environment '$EnvName' in account $($identity.Account), Region $Region." 'Red'
  Say 'The servers and the load balancer are removed (the cost stops). The database, the secrets and the photo bucket are NOT touched.' 'Yellow'
  if ($CheckOnly) { Step 'Check only: nothing was changed'; exit 0 }
  if (-not (Confirm-Typed "Type the environment name ($EnvName) to confirm, or anything else to cancel" $EnvName)) { Say 'Cancelled. Nothing was changed.'; exit 0 }
  [void](Invoke-AwsOrFail 'Shutting the environment down' @('elasticbeanstalk', 'terminate-environment', '--environment-name', $EnvName))
  Say 'Shutting down (about 5 minutes)...'
  [void](Wait-Environment 'Terminated')
  Say 'Done.' 'Green'; exit 0
}

# ---- what we need from the earlier steps -------------------------------------------------------------------------------------------------------
Step 'Reading what the earlier steps made'
$res = Read-Resources
foreach ($k in @('photoBucket', 'ec2InstanceProfile', 'ebServiceRole', 'dbAppSecretArn', 'appSettingsSecretArn', 'dbEndpoint')) {
  if (-not $res.PSObject.Properties[$k] -or -not $res.$k) { Fail "infra/aws-resources.json has no '$k'. The earlier steps (aws-10, aws-20, aws-30) must finish first on this computer." }
}
Say ("  Instance profile: " + $res.ec2InstanceProfile); Say ("  Database:         " + $res.dbEndpoint)
$net = Get-NetworkOutputs
foreach ($k in @('VpcId', 'PublicSubnetIds', 'AppSecurityGroupId')) { if (-not $net.ContainsKey($k)) { Fail "The network stack has no output named $k. Re-deploy it with deploy-network.ps1." } }
Say ("  Network: " + $net['VpcId'] + ', servers in subnets ' + $net['PublicSubnetIds'])

Step 'Choosing the platform'
$stacks = Invoke-AwsOrFail 'Listing the Beanstalk platforms' @('elasticbeanstalk', 'list-available-solution-stacks', '--query', 'SolutionStacks', '--output', 'json')
$platform = @($stacks.Text | ConvertFrom-Json) | Where-Object { $_ -match '^64bit Amazon Linux 2023 .* running Node\.js 22$' } | Select-Object -First 1
if (-not $platform) { Fail 'AWS lists no "Node.js 22 on Amazon Linux 2023" platform in this Region. Tell the team; do not pick another by hand.' }
Say ("  " + $platform) 'Green'

Step 'Finding the zip to deploy'
if (-not $BundlePath) {
  $distDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../dist'))
  $zip = if (Test-Path -LiteralPath $distDir) { Get-ChildItem -LiteralPath $distDir -Filter 'srca-intex-*.zip' | Sort-Object LastWriteTime | Select-Object -Last 1 } else { $null }
  if (-not $zip) { Fail 'There is no dist/srca-intex-*.zip yet. Run  npm run bundle  first, then run this again.' }
  $BundlePath = $zip.FullName
}
if (-not (Test-Path -LiteralPath $BundlePath)) { Fail "The file $BundlePath does not exist." }
$zipName = [System.IO.Path]::GetFileName($BundlePath)
Say ("  " + $zipName + ' (' + [math]::Round((Get-Item -LiteralPath $BundlePath).Length / 1KB) + ' KB)') 'Green'

# The settings. Plain ones first, then the ones that point at Secrets Manager (an ARN, with ":KEY" to pick one field of the secret).
$plain = [ordered]@{
  NODE_ENV = 'production'; DATABASE_HOST = $res.dbEndpoint; DATABASE_PORT = '5432'; DATABASE_NAME = 'srca'; DATABASE_TLS_MODE = 'verify-full'
  DATABASE_INIT = 'off'; MFA_REQUIRED = 'true'; AWS_REGION = $Region; PHOTO_BUCKET = $res.photoBucket; SITE_URL = $SiteUrl.TrimEnd('/')
}
# Email. Only an explicit -EmailFrom turns real email on. A NEW environment starts on 'console' (nothing is sent). A RUNNING one is left alone unless asked: a deploy
# without these flags must never switch real email back off.
$mailAddress = '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$'
if ($EmailFrom) {
  if ($EmailFrom -notmatch '^(?:[^\r\n<>]{1,100} )?<[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+>$' -and $EmailFrom -notmatch $mailAddress) { Fail "-EmailFrom '$EmailFrom' is not a valid address. Use  you@example.org  or  `"SR&C <no-reply@example.org>`"." }
  $plain['EMAIL_TRANSPORT'] = 'ses'; $plain['EMAIL_FROM'] = $EmailFrom.Trim()
} elseif (-not $existingEnv) { $plain['EMAIL_TRANSPORT'] = 'console' }
if ($EmailReplyTo) { if ($EmailReplyTo -notmatch $mailAddress) { Fail "-EmailReplyTo '$EmailReplyTo' is not a valid address." }; $plain['EMAIL_REPLY_TO'] = $EmailReplyTo.Trim() }
if ($NotifyEmail) {
  foreach ($a in ($NotifyEmail -split ',')) { if ($a.Trim() -notmatch $mailAddress) { Fail "-NotifyEmail has '$($a.Trim())', which is not a valid address." } }
  $plain['INQUIRY_NOTIFY_EMAIL'] = (($NotifyEmail -split ',' | ForEach-Object { $_.Trim() }) -join ',')
}
# Only when asked: with no value, the AI helper stays off (keyword rules). Omitting it on a later deploy leaves an earlier value alone.
if ($TriageModelId) { $plain['TRIAGE_MODEL_ID'] = $TriageModelId.Trim() }
$secretRefs = [ordered]@{
  DATABASE_USER = "$($res.dbAppSecretArn):username"; DATABASE_PASSWORD = "$($res.dbAppSecretArn):password"
  SESSION_SECRET = "$($res.appSettingsSecretArn):SESSION_SECRET"; MFA_ENCRYPTION_KEY = "$($res.appSettingsSecretArn):MFA_ENCRYPTION_KEY"
  ADMIN_EMAIL = "$($res.appSettingsSecretArn):ADMIN_EMAIL"; ADMIN_PASSWORD = "$($res.appSettingsSecretArn):ADMIN_PASSWORD"
}
# Only when asked: the Anthropic API key, read by Beanstalk from the same secret as the site's other keys (never written here).
if ($AnthropicApi) { $secretRefs['ANTHROPIC_API_KEY'] = "$($res.appSettingsSecretArn):ANTHROPIC_API_KEY" }
function Opt([string]$Namespace, [string]$Name, [string]$Value) { return [ordered]@{ Namespace = $Namespace; OptionName = $Name; Value = $Value } }
$options = @(
  (Opt 'aws:elasticbeanstalk:environment' 'EnvironmentType' 'LoadBalanced'),
  (Opt 'aws:elasticbeanstalk:environment' 'LoadBalancerType' 'application'),
  (Opt 'aws:elasticbeanstalk:environment' 'ServiceRole' $res.ebServiceRole),
  (Opt 'aws:autoscaling:launchconfiguration' 'IamInstanceProfile' $res.ec2InstanceProfile),
  (Opt 'aws:autoscaling:launchconfiguration' 'SecurityGroups' $net['AppSecurityGroupId']),
  (Opt 'aws:autoscaling:launchconfiguration' 'DisableIMDSv1' 'true'),
  (Opt 'aws:ec2:instances' 'InstanceTypes' $InstanceType),
  (Opt 'aws:autoscaling:asg' 'MinSize' '2'),
  (Opt 'aws:autoscaling:asg' 'MaxSize' '2'),
  (Opt 'aws:ec2:vpc' 'VPCId' $net['VpcId']),
  (Opt 'aws:ec2:vpc' 'Subnets' $net['PublicSubnetIds']),
  (Opt 'aws:ec2:vpc' 'ELBSubnets' $net['PublicSubnetIds']),
  (Opt 'aws:ec2:vpc' 'ELBScheme' 'public'),
  (Opt 'aws:ec2:vpc' 'AssociatePublicIpAddress' 'true'),
  (Opt 'aws:elasticbeanstalk:environment:process:default' 'HealthCheckPath' '/health/live'),
  (Opt 'aws:elasticbeanstalk:healthreporting:system' 'SystemType' 'enhanced'),
  # New versions go on ONE server at a time, so the other keeps serving while the first is replaced (with two servers, that is half the site at a time).
  (Opt 'aws:elasticbeanstalk:command' 'DeploymentPolicy' 'Rolling'),
  (Opt 'aws:elasticbeanstalk:command' 'BatchSizeType' 'Fixed'),
  (Opt 'aws:elasticbeanstalk:command' 'BatchSize' '1'),
  # Send the servers' logs to CloudWatch and keep them 7 days (the handoff document says so).
  (Opt 'aws:elasticbeanstalk:cloudwatch:logs' 'StreamLogs' 'true'),
  (Opt 'aws:elasticbeanstalk:cloudwatch:logs' 'RetentionInDays' '7')
)
foreach ($k in $plain.Keys) { $options += (Opt 'aws:elasticbeanstalk:application:environment' $k ([string]$plain[$k])) }
foreach ($k in $secretRefs.Keys) { $options += (Opt 'aws:elasticbeanstalk:application:environmentsecrets' $k ([string]$secretRefs[$k])) }

Step 'The plan'
Say "  Application '$AppName', environment '$EnvName', 2 x $InstanceType in two zones, behind an Application Load Balancer"
Say ('  Properties from Secrets Manager (names only): ' + ($secretRefs.Keys -join ', '))
if ($existingEnv) { Say '  The environment exists, so this will deploy the new zip to it (no new servers).' 'Yellow' }
if ($CheckOnly) { Step 'Check only: nothing was changed'; Say "A normal run would start '$EnvName' in account $($identity.Account), Region $Region."; exit 0 }
Confirm-Go -Yes:$Yes -Lines @("Account: $($identity.Account)", "Region:  $Region", "Starts (or updates) the website environment '$EnvName'.",
  'COST: about $35 to $45 a month while it runs (2 small servers + the load balancer, about $1.30 a day). -Delete stops it.', 'It takes about 5 to 10 minutes.')

# ---- upload, register the version, start --------------------------------------------------------------------------------------------------------
Step 'Uploading the zip'
$bucket = (Invoke-AwsOrFail 'Finding Beanstalk''s own storage bucket' @('elasticbeanstalk', 'create-storage-location', '--query', 'S3Bucket', '--output', 'text')).Text.Trim()
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$key = "$AppName/$stamp-$zipName"
[void](Invoke-AwsOrFail 'Uploading the zip' @('s3', 'cp', $BundlePath, "s3://$bucket/$key", '--only-show-errors'))
Say ("  s3://$bucket/$key") 'Green'

Step 'Registering the application and this version'
$apps = Invoke-AwsOrFail 'Looking for the application' @('elasticbeanstalk', 'describe-applications', '--application-names', $AppName, '--output', 'json')
if (@(($apps.Text | ConvertFrom-Json).Applications).Count -eq 0) {
  [void](Invoke-AwsOrFail 'Creating the application' (@('elasticbeanstalk', 'create-application', '--application-name', $AppName, '--description', 'SRCA INTEX website (BYU IS 404)', '--tags') + $script:Tags))
  Say "  Created application '$AppName'." 'Green'
} else { Say "  Application '$AppName' already exists." 'Gray' }
$version = "$((Get-Content -LiteralPath (Join-Path $PSScriptRoot '../package.json') -Raw | ConvertFrom-Json).version)-$stamp"
[void](Invoke-AwsOrFail 'Registering the version' @('elasticbeanstalk', 'create-application-version', '--application-name', $AppName, '--version-label', $version, '--source-bundle', "S3Bucket=$bucket,S3Key=$key"))
Say "  Version $version" 'Green'

if ($existingEnv) {
  Step 'Deploying to the existing environment'
  # Also send the environment PROPERTIES (plain and Secrets Manager ones), the deployment policy and the log streaming, so a setting added in a newer
  # version of this script reaches the running environment. Only those: the network and server settings are fixed at creation and are left alone on a running site.
  $propFile = New-TempFile (ConvertTo-Json -InputObject @($options | Where-Object { $_.Namespace -like 'aws:elasticbeanstalk:application:*' -or $_.Namespace -eq 'aws:elasticbeanstalk:command' -or $_.Namespace -eq 'aws:elasticbeanstalk:cloudwatch:logs' }) -Depth 5)
  try {
    [void](Invoke-AwsOrFail 'Deploying' @('elasticbeanstalk', 'update-environment', '--application-name', $AppName, '--environment-name', $EnvName,
      '--version-label', $version, '--option-settings', (ConvertTo-FileUrl $propFile)))
  } finally { Remove-TempFile $propFile }
} else {
  Step 'Starting the environment'
  $optFile = New-TempFile (ConvertTo-Json -InputObject @($options) -Depth 5)     # holds names and Secrets Manager ARNs only; no secret values
  try {
    [void](Invoke-AwsOrFail 'Starting the environment' (@('elasticbeanstalk', 'create-environment', '--application-name', $AppName, '--environment-name', $EnvName,
      '--solution-stack-name', $platform, '--version-label', $version, '--option-settings', (ConvertTo-FileUrl $optFile), '--tags') + $script:Tags))
  } finally { Remove-TempFile $optFile }
}
Say 'Requested. Waiting for AWS (about 5 to 10 minutes). You can leave this window open.' 'Cyan'
$envNow = Wait-Environment 'Ready'

# ---- let the load balancer reach the servers ---------------------------------------------------------------------------------------------------------
Step 'Letting the load balancer reach the servers (port 80, from the load balancer only)'
$resources = Invoke-AwsOrFail 'Finding the load balancer' @('elasticbeanstalk', 'describe-environment-resources', '--environment-name', $EnvName, '--output', 'json')
$lbName = @(($resources.Text | ConvertFrom-Json).EnvironmentResources.LoadBalancers) | Select-Object -First 1 -ExpandProperty Name
if (-not $lbName) { Fail 'Beanstalk reports no load balancer for this environment. Look at the environment Events in the console.' }
$lbSgs = (Invoke-AwsOrFail 'Reading the load balancer''s security group' @('elbv2', 'describe-load-balancers', '--load-balancer-arns', $lbName, '--query', 'LoadBalancers[0].SecurityGroups', '--output', 'json')).Text | ConvertFrom-Json
foreach ($sg in @($lbSgs)) {
  $r = Invoke-Aws -AwsArgs @('ec2', 'authorize-security-group-ingress', '--group-id', $net['AppSecurityGroupId'], '--protocol', 'tcp', '--port', '80', '--source-group', $sg)
  if ($r.ExitCode -eq 0) { Say "  Added: servers accept port 80 from $sg" 'Green' }
  elseif ($r.Text -match 'InvalidPermission\.Duplicate') { Say "  Already allowed: port 80 from $sg" 'Gray' }
  else { Fail "Could not add the rule.`nAWS said: $($r.Text)" }
}

# ---- is it healthy? ----------------------------------------------------------------------------------------------------------------------------------
Step 'Checking the website is healthy'
$deadline = (Get-Date).AddMinutes(8); $health = ''
while ($true) {
  $e = @((Invoke-AwsOrFail 'Reading health' @('elasticbeanstalk', 'describe-environments', '--application-name', $AppName, '--environment-names', $EnvName, '--output', 'json')).Text | ConvertFrom-Json | Select-Object -ExpandProperty Environments) | Select-Object -First 1
  $health = $e.Health
  if ($health -eq 'Green' -or (Get-Date) -gt $deadline) { break }
  Say "  ...health: $health"; if ($PollSeconds -gt 0) { Start-Sleep -Seconds $PollSeconds }
}
$url = "http://$($e.CNAME)"
Save-Resources @{ ebApplication = $AppName; ebEnvironment = $EnvName; ebUrl = $url; ebLoadBalancer = $lbName }
Say ''
if ($health -eq 'Green') { Say "Health: Green. The website is up:  $url" 'Green' }
else { Say "Health: $health (not Green yet). Give it a few more minutes, then look at Elastic Beanstalk > $EnvName > Health and Events. Address: $url" 'Yellow' }
Say 'Saved the names and address (no secrets) to infra/aws-resources.json.' 'White'
Say 'Next: open the address above and sign in with the admin email you chose in step 2. Then DNS and HTTPS (needs the domain).' 'White'
