<#
.SYNOPSIS
  Step 3 of the AWS build: the PostgreSQL database (Amazon RDS). It STARTS COSTING MONEY: about $14 to $18 a month while it exists.

.DESCRIPTION
  Creates one small database, srca-db, in the private subnets of the network from step 0 (deploy-network.ps1):
    * PostgreSQL, db.t4g.micro, 20 GB, encrypted, NOT reachable from the internet, daily backups kept 7 days, a single instance
    * the admin password is generated and kept by AWS in Secrets Manager (we never see or handle it)
    * only the two security groups from the network stack can connect (the website, and an administrator's shell)
  Takes about 10 minutes. This script waits and then prints the address. The tables and the website's restricted account are created in the
  NEXT step, from a shell inside the network (infra/cloudshell-db-setup.sh).

.PARAMETER CheckOnly         Look and say what would happen; change nothing.
.PARAMETER Delete            Delete the database. Asks you to type the name. Takes a final snapshot first unless -NoFinalSnapshot.
.PARAMETER NoFinalSnapshot   With -Delete: do not keep a last backup (only if there is nothing worth keeping).
.PARAMETER Yes               Skip the "are you sure" question for creating.
.EXAMPLE
  .\infra\aws-30-database.ps1 -CheckOnly
  .\infra\aws-30-database.ps1
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [string]$DbIdentifier = 'srca-db', [string]$InstanceClass = 'db.t4g.micro', [int]$StorageGb = 20,
      [switch]$CheckOnly, [switch]$Delete, [switch]$NoFinalSnapshot, [switch]$Yes)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile

Say 'SRCA AWS setup, step 3: the database' 'White'
$identity = Test-AwsReady

Step "Looking for a database named '$DbIdentifier'"
$existing = Invoke-Aws -AwsArgs @('rds', 'describe-db-instances', '--db-instance-identifier', $DbIdentifier, '--output', 'json')
$db = $null
if ($existing.ExitCode -eq 0) { $db = ($existing.Text | ConvertFrom-Json).DBInstances | Select-Object -First 1; Say "Found it. Status: $($db.DBInstanceStatus)" 'Yellow' }
elseif ($existing.Text -match 'DBInstanceNotFound') { Say 'None yet.' 'Green' }
else { Fail "Could not look for the database.`nAWS said: $($existing.Text)" }

# ---- deleting --------------------------------------------------------------------------------------------------------------------------------
if ($Delete) {
  if (-not $db) { Say "There is no database named '$DbIdentifier' to delete." 'Yellow'; exit 0 }
  Say ''; Say "You are about to DELETE the database '$DbIdentifier' in account $($identity.Account), Region $Region. Its data will be gone." 'Red'
  if ($NoFinalSnapshot) { Say 'No final snapshot will be kept.' 'Red' } else { Say 'A final snapshot will be kept (it costs a little each month until you delete it).' 'Yellow' }
  if ($CheckOnly) { Step 'Check only: nothing was changed'; exit 0 }
  if (-not (Confirm-Typed "Type the database name ($DbIdentifier) to confirm, or anything else to cancel" $DbIdentifier)) { Say 'Cancelled. Nothing was changed.'; exit 0 }
  $delArgs = @('rds', 'delete-db-instance', '--db-instance-identifier', $DbIdentifier, '--delete-automated-backups')
  if ($NoFinalSnapshot) { $delArgs += '--skip-final-snapshot' } else { $delArgs += @('--no-skip-final-snapshot', '--final-db-snapshot-identifier', ("$DbIdentifier-final-" + (Get-Date -Format 'yyyyMMdd-HHmm'))) }
  [void](Invoke-AwsOrFail 'Deleting the database' $delArgs)
  Say 'Deleting (about 5 minutes)...'
  [void](Invoke-AwsOrFail 'Waiting for the delete' @('rds', 'wait', 'db-instance-deleted', '--db-instance-identifier', $DbIdentifier))
  Say 'Deleted.' 'Green'; exit 0
}

# ---- already there: just show it -----------------------------------------------------------------------------------------------------------
function Show-Database($d) {
  Say ("  Identifier: " + $d.DBInstanceIdentifier); Say ("  Status:     " + $d.DBInstanceStatus); Say ("  Engine:     " + $d.Engine + ' ' + $d.EngineVersion)
  Say ("  Class:      " + $d.DBInstanceClass); Say ("  Zone:       " + $d.AvailabilityZone); Say ("  Public:     " + $d.PubliclyAccessible)
  if ($d.PSObject.Properties['Endpoint'] -and $d.Endpoint) { Say ("  Address:    " + $d.Endpoint.Address) }
}
if ($db) {
  if ($db.DBInstanceStatus -ne 'available') { Say "It is not ready yet (status: $($db.DBInstanceStatus)). Waiting..." 'Yellow'; [void](Invoke-AwsOrFail 'Waiting for the database' @('rds', 'wait', 'db-instance-available', '--db-instance-identifier', $DbIdentifier)) }
  $db = ((Invoke-AwsOrFail 'Reading the database' @('rds', 'describe-db-instances', '--db-instance-identifier', $DbIdentifier, '--output', 'json')).Text | ConvertFrom-Json).DBInstances | Select-Object -First 1
  Step 'The database already exists'; Show-Database $db
} else {
  # ---- creating ---------------------------------------------------------------------------------------------------------------------------------
  Step 'Reading the network from the CloudFormation stack'
  $net = Get-NetworkOutputs
  foreach ($k in @('DbSecurityGroupId', 'DbSubnetGroupName')) { if (-not $net.ContainsKey($k)) { Fail "The network stack has no output named $k. Re-deploy it with .\infra\deploy-network.ps1." } }
  Say ("  Database subnet group: " + $net['DbSubnetGroupName']); Say ("  Database security group: " + $net['DbSecurityGroupId'])
  $ver = Invoke-AwsOrFail 'Finding the default PostgreSQL version' @('rds', 'describe-db-engine-versions', '--engine', 'postgres', '--default-only', '--query', 'DBEngineVersions[0].EngineVersion', '--output', 'text')
  $engineVersion = $ver.Text.Trim()
  if ($engineVersion -notmatch '^\d+(\.\d+)*$') { Fail "Unexpected PostgreSQL version answer: $engineVersion" }
  if ($CheckOnly) { Step 'Check only: nothing was changed'; Say "A normal run would create '$DbIdentifier' (PostgreSQL $engineVersion, $InstanceClass, ${StorageGb} GB)."; exit 0 }
  Confirm-Go -Yes:$Yes -Lines @("Account: $($identity.Account)", "Region:  $Region", "Creates the database '$DbIdentifier': PostgreSQL $engineVersion, $InstanceClass, $StorageGb GB, private, encrypted, backups 7 days.", 'COST: about $14 to $18 a month while it exists (a final-snapshot or a delete later stops it).', 'It takes about 10 minutes.')
  $create = @('rds', 'create-db-instance', '--db-instance-identifier', $DbIdentifier, '--engine', 'postgres', '--engine-version', $engineVersion,
    '--db-instance-class', $InstanceClass, '--allocated-storage', "$StorageGb", '--storage-type', 'gp3', '--storage-encrypted',
    '--master-username', 'srcaadmin', '--manage-master-user-password', '--db-name', 'srca',
    '--db-subnet-group-name', $net['DbSubnetGroupName'], '--vpc-security-group-ids', $net['DbSecurityGroupId'], '--no-publicly-accessible',
    '--no-multi-az', '--backup-retention-period', '7', '--copy-tags-to-snapshot', '--tags') + $script:Tags
  [void](Invoke-AwsOrFail 'Creating the database' $create)
  Say 'Requested. Waiting for AWS to finish (about 10 minutes). You can leave this window open.' 'Cyan'
  [void](Invoke-AwsOrFail 'Waiting for the database' @('rds', 'wait', 'db-instance-available', '--db-instance-identifier', $DbIdentifier))
  $db = ((Invoke-AwsOrFail 'Reading the database' @('rds', 'describe-db-instances', '--db-instance-identifier', $DbIdentifier, '--output', 'json')).Text | ConvertFrom-Json).DBInstances | Select-Object -First 1
  Step 'The database is ready'; Show-Database $db
}
$masterArn = $null
if ($db.PSObject.Properties['MasterUserSecret'] -and $db.MasterUserSecret) { $masterArn = $db.MasterUserSecret.SecretArn }
Save-Resources @{ dbIdentifier = $DbIdentifier; dbEndpoint = $db.Endpoint.Address; dbMasterSecretArn = $masterArn }
Say ''
Say 'Saved the database address and its admin-secret ARN (not the password) to infra/aws-resources.json.' 'White'
Say 'Next: create the tables and the website''s restricted database account from a shell INSIDE the network:' 'White'
Say '  1. npm run db:bundle         (makes dist/srca-db-setup.sql)'
Say '  2. Open CloudShell > create a VPC environment (VPC srca-vpc, a PRIVATE subnet, security group srca-db-admin-sg) and upload dist/srca-db-setup.sql and infra/cloudshell-db-setup.sh'
Say '  3. In CloudShell: bash cloudshell-db-setup.sh'
