<#
.SYNOPSIS
  Lets ANY teammate's computer deploy: it finds the names of what already exists in AWS and saves them to infra/aws-resources.json.

.DESCRIPTION
  The scripts that built our AWS environment (aws-10, 20, 30) each saved names and addresses to infra/aws-resources.json on the computer they
  ran on. That file is not in git (it is local, and holds no secrets). A teammate who did not run those scripts has no such file, so
  aws-40-beanstalk.ps1 would stop with "aws-resources.json has no ...". Run THIS once on your computer and it is rebuilt from AWS itself.

  It only LOOKS at AWS (read-only calls) and writes one local file of names and ARNs (never a password or key). Safe to run any time.

.PARAMETER SiteUrl   The public address of the site (default: https://www.solomonrise-care.org). Saved for later scripts and the site's emails.
.EXAMPLE
  pwsh ./infra/aws-00-find-resources.ps1
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [string]$SiteUrl = 'https://www.solomonrise-care.org', [string]$AppName = 'srca-intex', [string]$EnvName = 'srca-intex-prod', [string]$DbIdentifier = 'srca-db',
      [switch]$Yes)      # accepted so every infra script takes the same switches; this one never asks, because it only looks
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile

Say 'SRCA AWS: finding what already exists' 'White'
$identity = Test-AwsReady
$found = @{ account = $identity.Account; region = $Region; siteUrl = $SiteUrl.TrimEnd('/') }
$missing = @()
function Look([string]$What, [string[]]$AwsArgs) {
  $r = Invoke-Aws -AwsArgs $AwsArgs
  if ($r.ExitCode -ne 0) { $script:missing += "$What (AWS said: $(($r.Text -split "`n")[0]))"; return $null }
  return $r
}

Step 'Looking'
$bucket = "srca-photos-$($identity.Account)-$Region"
if (Look 'the photo bucket' @('s3api', 'head-bucket', '--bucket', $bucket)) { $found.photoBucket = $bucket; Say "  Photo bucket:        $bucket" 'Green' }
if (Look 'the web servers'' instance profile' @('iam', 'get-instance-profile', '--instance-profile-name', 'srca-eb-ec2-profile')) { $found.ec2InstanceProfile = 'srca-eb-ec2-profile'; $found.ec2Role = 'srca-eb-ec2-role'; Say '  Instance profile:    srca-eb-ec2-profile' 'Green' }
if (Look 'the Beanstalk service role' @('iam', 'get-role', '--role-name', 'aws-elasticbeanstalk-service-role')) { $found.ebServiceRole = 'aws-elasticbeanstalk-service-role'; Say '  Beanstalk role:      aws-elasticbeanstalk-service-role' 'Green' }
foreach ($pair in @(@('srca/database/app-role', 'dbAppSecretArn'), @('srca/app/settings', 'appSettingsSecretArn'))) {
  $r = Look "the secret $($pair[0])" @('secretsmanager', 'describe-secret', '--secret-id', $pair[0], '--output', 'json')
  if ($r) { $found[$pair[1]] = ($r.Text | ConvertFrom-Json).ARN; Say "  Secret:              $($pair[0])  (name only; the value is never read)" 'Green' }
}
$db = Look 'the database' @('rds', 'describe-db-instances', '--db-instance-identifier', $DbIdentifier, '--output', 'json')
if ($db) {
  $d = ($db.Text | ConvertFrom-Json).DBInstances | Select-Object -First 1
  $found.dbIdentifier = $DbIdentifier; $found.dbEndpoint = $d.Endpoint.Address
  if ($d.PSObject.Properties['MasterUserSecret'] -and $d.MasterUserSecret) { $found.dbMasterSecretArn = $d.MasterUserSecret.SecretArn }
  Say "  Database:            $($d.Endpoint.Address)" 'Green'
}
$envs = Invoke-Aws -AwsArgs @('elasticbeanstalk', 'describe-environments', '--application-name', $AppName, '--environment-names', $EnvName, '--no-include-deleted', '--output', 'json')
if ($envs.ExitCode -eq 0) {
  $e = @(($envs.Text | ConvertFrom-Json).Environments) | Select-Object -First 1
  if ($e) { $found.ebApplication = $AppName; $found.ebEnvironment = $EnvName; $found.ebUrl = "http://$($e.CNAME)"; Say "  Website environment: $EnvName ($($e.Status), health $($e.Health))" 'Green' }
  else { Say "  Website environment: none yet (aws-40-beanstalk.ps1 will create it)" 'Yellow' }
}

if ($missing.Count) {
  Say ''; Say 'Could not find:' 'Red'; $missing | ForEach-Object { Say "  - $_" 'Red' }
  Fail 'Some parts of the AWS environment are missing, or this sign-in is in a different account or Region. Check "aws sts get-caller-identity" shows the SRCA account. Nothing was saved.'
}
Save-Resources $found
Say ''
Say 'Saved to infra/aws-resources.json (names and addresses only; it is not committed to git). You can now run the deploy script:' 'White'
Say '  pwsh ./infra/aws-40-beanstalk.ps1 -CheckOnly' 'White'
