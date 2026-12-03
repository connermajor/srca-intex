<#
.SYNOPSIS
  Step 1 of the AWS build: the permissions (IAM roles) the web servers and Elastic Beanstalk need. Free; creates no servers.

.DESCRIPTION
  Creates, only if missing:
    * srca-eb-ec2-role + instance profile srca-eb-ec2-profile: what the WEB SERVERS may do. It may read ONLY the secrets whose name starts
      with "srca/", read and write ONLY the photos/ folder of our photo bucket, and send email from our verified SES identity. Plus the two
      standard AWS policies Beanstalk web servers need (WebTier, and Session Manager so you can open a shell in the browser with no SSH port).
    * aws-elasticbeanstalk-service-role: what the Beanstalk SERVICE may do on our behalf (you may already have it from the labs; it is left alone).
  Nothing here costs money. Safe to run again: it updates the policy and skips what exists.

.PARAMETER CheckOnly  Look and say what would happen; change nothing.
.PARAMETER Yes        Skip the "are you sure" question.
.EXAMPLE
  .\infra\aws-10-iam.ps1 -CheckOnly
  .\infra\aws-10-iam.ps1
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [switch]$CheckOnly, [switch]$Yes)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile

$ec2Role = 'srca-eb-ec2-role'; $profileName = 'srca-eb-ec2-profile'; $serviceRole = 'aws-elasticbeanstalk-service-role'
Say 'SRCA AWS setup, step 1: permissions (IAM)' 'White'
$identity = Test-AwsReady
$account = $identity.Account
$bucket = "srca-photos-$account-$Region"

function Test-Exists([string[]]$Args2) { return ((Invoke-Aws -AwsArgs $Args2).ExitCode -eq 0) }
$hasEc2Role = Test-Exists @('iam', 'get-role', '--role-name', $ec2Role)
$hasProfile = Test-Exists @('iam', 'get-instance-profile', '--instance-profile-name', $profileName)
$hasServiceRole = Test-Exists @('iam', 'get-role', '--role-name', $serviceRole)
Step 'What exists already'
Say ("  $ec2Role : " + $(if ($hasEc2Role) { 'exists (its policy will be refreshed)' } else { 'will be created' }))
Say ("  $profileName : " + $(if ($hasProfile) { 'exists' } else { 'will be created' }))
Say ("  $serviceRole : " + $(if ($hasServiceRole) { 'exists (left as it is)' } else { 'will be created' }))
if ($CheckOnly) { Step 'Check only: nothing was changed'; exit 0 }
Confirm-Go -Yes:$Yes -Lines @("Account: $account", "Region:  $Region", "Creates or refreshes roles for the web servers and for Elastic Beanstalk (no cost).")

$ec2Trust = '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
$svcTrust = '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"elasticbeanstalk.amazonaws.com"},"Action":"sts:AssumeRole","Condition":{"StringEquals":{"sts:ExternalId":"elasticbeanstalk"}}}]}'
# What the web servers may do, and nothing else. No wildcard on "Resource" except the "srca/" secret names and our own bucket's photos/ folder.
$appPolicy = [ordered]@{ Version = '2012-10-17'; Statement = @(
  [ordered]@{ Sid = 'ReadSrcaSecrets'; Effect = 'Allow'; Action = 'secretsmanager:GetSecretValue'; Resource = "arn:aws:secretsmanager:${Region}:${account}:secret:srca/*" },
  [ordered]@{ Sid = 'SrcaPhotos'; Effect = 'Allow'; Action = @('s3:PutObject', 's3:GetObject', 's3:DeleteObject'); Resource = "arn:aws:s3:::$bucket/photos/*" },
  [ordered]@{ Sid = 'SendSrcaEmail'; Effect = 'Allow'; Action = @('ses:SendEmail', 'ses:SendRawEmail'); Resource = "arn:aws:ses:${Region}:${account}:identity/*" },
  # The AI inquiry helper (src/lib/triage.js) calls Amazon Bedrock. Only Anthropic models, only to run them: no model management, no other vendors.
  # The Region is a wildcard in the model ARN because a cross-Region inference profile may serve the call from a neighboring Region.
  [ordered]@{ Sid = 'TriageModel'; Effect = 'Allow'; Action = @('bedrock:InvokeModel'); Resource = @('arn:aws:bedrock:*::foundation-model/anthropic.*', "arn:aws:bedrock:${Region}:${account}:inference-profile/*") }
) } | ConvertTo-Json -Depth 6 -Compress

function New-RoleIfMissing([string]$Name, [string]$Trust, [string]$Description) {
  $f = New-TempFile $Trust
  try {
    $r = Invoke-Aws -AwsArgs (@('iam', 'create-role', '--role-name', $Name, '--assume-role-policy-document', (ConvertTo-FileUrl $f), '--description', $Description, '--tags') + $script:Tags)
    if ($r.ExitCode -ne 0) { Fail "Could not create the role $Name.`nAWS said: $($r.Text)" }
  } finally { Remove-TempFile $f }
}

Step 'The web servers'
if (-not $hasEc2Role) { New-RoleIfMissing $ec2Role $ec2Trust 'SRCA web servers (Elastic Beanstalk instances)'; Say "Created $ec2Role" 'Green' }
foreach ($arn in @('arn:aws:iam::aws:policy/AWSElasticBeanstalkWebTier', 'arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore')) {
  [void](Invoke-AwsOrFail "Attaching $arn" @('iam', 'attach-role-policy', '--role-name', $ec2Role, '--policy-arn', $arn))
}
$pf = New-TempFile $appPolicy
try { [void](Invoke-AwsOrFail 'Setting the server permissions' @('iam', 'put-role-policy', '--role-name', $ec2Role, '--policy-name', 'SrcaAppAccess', '--policy-document', (ConvertTo-FileUrl $pf))) } finally { Remove-TempFile $pf }
Say "Permissions set: read secrets named srca/*, use photos/ in $bucket, send email from a verified SES identity, run Anthropic models on Amazon Bedrock (AI inquiry helper)." 'Green'
if (-not $hasProfile) {
  [void](Invoke-AwsOrFail 'Creating the instance profile' @('iam', 'create-instance-profile', '--instance-profile-name', $profileName))
  [void](Invoke-AwsOrFail 'Putting the role in the instance profile' @('iam', 'add-role-to-instance-profile', '--instance-profile-name', $profileName, '--role-name', $ec2Role))
  Say "Created $profileName" 'Green'
}

Step 'Elastic Beanstalk service role'
if (-not $hasServiceRole) {
  New-RoleIfMissing $serviceRole $svcTrust 'Lets Elastic Beanstalk manage SRCA environments'
  foreach ($arn in @('arn:aws:iam::aws:policy/service-role/AWSElasticBeanstalkEnhancedHealth', 'arn:aws:iam::aws:policy/AWSElasticBeanstalkManagedUpdatesCustomerRolePolicy')) {
    [void](Invoke-AwsOrFail "Attaching $arn" @('iam', 'attach-role-policy', '--role-name', $serviceRole, '--policy-arn', $arn))
  }
  Say "Created $serviceRole" 'Green'
} else { Say "$serviceRole already exists; left as it is." 'Green' }

Save-Resources @{ account = $account; region = $Region; photoBucket = $bucket; ec2InstanceProfile = $profileName; ec2Role = $ec2Role; ebServiceRole = $serviceRole }
Say ''
Say 'Done. IAM changes can take a minute to spread; if the next step complains about a role, wait a minute and run it again.' 'White'
Say 'Next: .\infra\aws-20-bucket-and-secrets.ps1 (the private photo bucket and the secrets).'
