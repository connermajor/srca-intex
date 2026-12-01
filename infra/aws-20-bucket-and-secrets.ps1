<#
.SYNOPSIS
  Step 2 of the AWS build: the private photo bucket and the secrets the app needs. Costs almost nothing (about $1 a month for 3 secrets).

.DESCRIPTION
  Creates, only if missing:
    * an S3 bucket srca-photos-<account>-<region> with ALL public access blocked and encryption on. People's photos are never public.
    * secret srca/database/app-role: the username and a long random password for the database account the website uses.
      You never see this password: it is made here and goes straight to AWS Secrets Manager.
    * secret srca/app/settings: SESSION_SECRET and MFA_ENCRYPTION_KEY (long random keys made here, never shown), and the first
      admin's ADMIN_EMAIL and ADMIN_PASSWORD (YOU choose these; the password is typed hidden and is not shown or saved anywhere else).
  A secret that already exists is NEVER overwritten or changed (changing the encryption key would lock everyone out of two-step sign-in).
  Safe to run again.

.PARAMETER AdminEmail     The first admin's email. Asked for if you leave it out.
.PARAMETER AdminPassword  The first admin's password as a SecureString. Normally leave this out: you are asked, with the typing hidden.
.PARAMETER CheckOnly   Look and say what would happen; change nothing.
.PARAMETER Yes         Skip the "are you sure" question.
.EXAMPLE
  .\infra\aws-20-bucket-and-secrets.ps1 -CheckOnly
  .\infra\aws-20-bucket-and-secrets.ps1
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [string]$AdminEmail, [securestring]$AdminPassword, [switch]$CheckOnly, [switch]$Yes)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile

Say 'SRCA AWS setup, step 2: photo bucket and secrets' 'White'
$identity = Test-AwsReady
$account = $identity.Account
$bucket = "srca-photos-$account-$Region"
$dbSecretName = 'srca/database/app-role'
$appSecretName = 'srca/app/settings'

$hasBucket = ((Invoke-Aws -AwsArgs @('s3api', 'head-bucket', '--bucket', $bucket)).ExitCode -eq 0)
$hasDbSecret = ((Invoke-Aws -AwsArgs @('secretsmanager', 'describe-secret', '--secret-id', $dbSecretName)).ExitCode -eq 0)
$hasAppSecret = ((Invoke-Aws -AwsArgs @('secretsmanager', 'describe-secret', '--secret-id', $appSecretName)).ExitCode -eq 0)
Step 'What exists already'
Say ("  Photo bucket $bucket : " + $(if ($hasBucket) { 'exists (settings will be re-applied)' } else { 'will be created' }))
Say ("  Secret $dbSecretName : " + $(if ($hasDbSecret) { 'exists (left untouched)' } else { 'will be created' }))
Say ("  Secret $appSecretName : " + $(if ($hasAppSecret) { 'exists (left untouched)' } else { 'will be created' }))
if ($CheckOnly) { Step 'Check only: nothing was changed'; exit 0 }

# Ask for the admin details BEFORE changing anything, and only if that secret will be made.
$adminPlain = $null
if (-not $hasAppSecret) {
  if (-not $AdminEmail) { $AdminEmail = (Read-Host 'First admin email (this is their login name)').Trim() }
  if ($AdminEmail -notmatch '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$') { Fail "That does not look like an email address: $AdminEmail" }
  if ($AdminPassword) {
    $p1 = (New-Object System.Net.NetworkCredential('', $AdminPassword)).Password; $p2 = $p1
  } else {
    $one = Read-Host 'First admin password (at least 12 characters; typed hidden, never shown or saved elsewhere)' -AsSecureString
    $two = Read-Host 'Type it again' -AsSecureString
    $p1 = (New-Object System.Net.NetworkCredential('', $one)).Password
    $p2 = (New-Object System.Net.NetworkCredential('', $two)).Password
  }
  if ($p1 -ne $p2) { Fail 'The two passwords did not match. Nothing was changed.' }
  if ($p1.Length -lt 12) { Fail 'Use at least 12 characters. Nothing was changed.' }
  $adminPlain = $p1
}
Confirm-Go -Yes:$Yes -Lines @("Account: $account", "Region:  $Region", 'Creates a private photo bucket (all public access blocked, encrypted) and the secrets above. Secret values are never shown.')

# ---- the photo bucket ----------------------------------------------------------------------------------------------------------------------
Step 'The photo bucket'
if (-not $hasBucket) {
  $args2 = @('s3api', 'create-bucket', '--bucket', $bucket)
  if ($Region -ne 'us-east-1') { $args2 += @('--create-bucket-configuration', "LocationConstraint=$Region") }
  [void](Invoke-AwsOrFail 'Creating the bucket' $args2)
  Say "Created $bucket" 'Green'
}
[void](Invoke-AwsOrFail 'Blocking all public access' @('s3api', 'put-public-access-block', '--bucket', $bucket, '--public-access-block-configuration', 'BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true'))
$enc = New-TempFile '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'
try { [void](Invoke-AwsOrFail 'Turning on encryption' @('s3api', 'put-bucket-encryption', '--bucket', $bucket, '--server-side-encryption-configuration', (ConvertTo-FileUrl $enc))) } finally { Remove-TempFile $enc }
$tag = New-TempFile '{"TagSet":[{"Key":"Course","Value":"IS404"},{"Key":"Application","Value":"SRCA"}]}'
try { [void](Invoke-AwsOrFail 'Tagging the bucket' @('s3api', 'put-bucket-tagging', '--bucket', $bucket, '--tagging', (ConvertTo-FileUrl $tag))) } finally { Remove-TempFile $tag }
Say 'Public access: ALL blocked. Encryption: on.' 'Green'

# ---- the secrets (values are made here and go straight to AWS; they are never printed) ---------------------------------------------------------
function New-Secret([string]$Name, [string]$Description, [string]$Json) {
  $f = New-TempFile $Json
  try {
    $r = Invoke-Aws -AwsArgs (@('secretsmanager', 'create-secret', '--name', $Name, '--description', $Description, '--secret-string', (ConvertTo-FileUrl $f), '--output', 'json', '--tags') + $script:Tags)
    if ($r.ExitCode -ne 0) { Fail "Could not create the secret $Name.`nAWS said: $($r.Text -replace '(?i)(password|key)[^\s]*','[hidden]')" }
    return ($r.Text | ConvertFrom-Json).ARN
  } finally { Remove-TempFile $f }
}
Step 'The secrets'
$dbArn = $null; $appArn = $null
if (-not $hasDbSecret) {
  $dbJson = ([ordered]@{ username = 'srca_app_role'; password = (New-RandomText 40) } | ConvertTo-Json -Compress)
  $dbArn = New-Secret $dbSecretName 'Login for the SRCA website to its database (least-privilege role srca_app_role)' $dbJson
  Say "Created $dbSecretName (a 40-character random password, not shown)." 'Green'
}
if (-not $hasAppSecret) {
  $appJson = ([ordered]@{ SESSION_SECRET = (New-RandomText 64 '0123456789abcdef'); MFA_ENCRYPTION_KEY = (New-RandomText 64 '0123456789abcdef'); ADMIN_EMAIL = $AdminEmail; ADMIN_PASSWORD = $adminPlain } | ConvertTo-Json -Compress)
  $appArn = New-Secret $appSecretName 'SRCA website settings: session key, two-step encryption key, first admin' $appJson
  Say "Created $appSecretName (keys made here and not shown; first admin: $AdminEmail)." 'Green'
}
if (-not $dbArn) { $dbArn = ((Invoke-AwsOrFail 'Reading the database secret' @('secretsmanager', 'describe-secret', '--secret-id', $dbSecretName, '--output', 'json')).Text | ConvertFrom-Json).ARN }
if (-not $appArn) { $appArn = ((Invoke-AwsOrFail 'Reading the app secret' @('secretsmanager', 'describe-secret', '--secret-id', $appSecretName, '--output', 'json')).Text | ConvertFrom-Json).ARN }
$adminPlain = $null; $p1 = $null; $p2 = $null

Save-Resources @{ account = $account; region = $Region; photoBucket = $bucket; dbAppSecretArn = $dbArn; appSettingsSecretArn = $appArn }
Say ''
Say 'Done. Saved the bucket name and the secrets'' ARNs (names only, not values) to infra/aws-resources.json (not committed to git).' 'White'
Say 'Do NOT change the secrets later without reading the runbook: changing MFA_ENCRYPTION_KEY signs everyone out of two-step verification.' 'Yellow'
Say 'Next: .\infra\aws-30-database.ps1 (the database; it takes about 10 minutes and starts costing about $14 to $18 a month).'
