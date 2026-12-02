<#
.SYNOPSIS
  A spending alarm: AWS emails you as the bill climbs toward your limit. Costs nothing (the first two budgets in an account are free). Run it FIRST.

.DESCRIPTION
  Creates one AWS budget, 'srca-project-cap', for the whole account: $100 a month by default (set -Limit to your own number).
  It emails you when the ACTUAL spend passes $25, $50, $75 and $90 of that limit (for the default of $100; the steps scale with -Limit).

  It counts spend BEFORE credits (the budget's credits setting is switched off on purpose). That matters if your account has free AWS credits:
  the bill you actually pay can read $0 while credits cover it, and a budget that counted after credits would never fire. With credits excluded,
  the alarm tracks real usage, which is what a credit balance is spent on.

  Honest limits: AWS updates cost figures about every 8 to 24 hours, so an alarm is an early warning, not a hard stop. It cannot shut anything down.
  Check Billing > Bills now and then, and run  aws-30-database.ps1 -Delete  and  aws-40-beanstalk.ps1 -Delete  when the project is over.

.PARAMETER Email       Where the alerts go. Asked for if you leave it out. AWS sends a confirmation message the first time.
.PARAMETER Limit       The monthly amount in US dollars. Default 100.
.PARAMETER CheckOnly   Look and say what would happen; change nothing.
.PARAMETER Delete      Remove the budget. Asks you to type its name.
.PARAMETER Yes         Skip the "are you sure" question for creating.
.EXAMPLE
  pwsh ./infra/aws-05-budget.ps1 -CheckOnly
  pwsh ./infra/aws-05-budget.ps1 -Email you@example.com
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [string]$Email, [ValidateRange(5, 100000)][int]$Limit = 100,
      [switch]$CheckOnly, [switch]$Delete, [switch]$Yes)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile
$budgetName = 'srca-project-cap'

Say 'SRCA AWS setup: the spending alarm' 'White'
$identity = Test-AwsReady
$account = $identity.Account

Step "Looking for a budget named '$budgetName'"
$found = Invoke-Aws -AwsArgs @('budgets', 'describe-budget', '--account-id', $account, '--budget-name', $budgetName, '--output', 'json')
$existing = $null
if ($found.ExitCode -eq 0) { $existing = ($found.Text | ConvertFrom-Json).Budget; Say "Found it: $($existing.BudgetLimit.Amount) $($existing.BudgetLimit.Unit) a month." 'Yellow' }
elseif ($found.Text -match 'NotFoundException') { Say 'None yet.' 'Green' }
else { Fail "Could not look for the budget.`nAWS said: $($found.Text)" }

# ---- deleting ----------------------------------------------------------------------------------------------------------------------------------
if ($Delete) {
  if (-not $existing) { Say "There is no budget named '$budgetName'." 'Yellow'; exit 0 }
  if ($CheckOnly) { Step 'Check only: nothing was changed'; exit 0 }
  if (-not (Confirm-Typed "Type the budget name ($budgetName) to confirm, or anything else to cancel" $budgetName)) { Say 'Cancelled. Nothing was changed.'; exit 0 }
  [void](Invoke-AwsOrFail 'Deleting the budget' @('budgets', 'delete-budget', '--account-id', $account, '--budget-name', $budgetName))
  Say 'Deleted.' 'Green'; exit 0
}

# ---- already there -----------------------------------------------------------------------------------------------------------------------------
if ($existing) {
  $credit = if ($existing.PSObject.Properties['CostTypes'] -and $existing.CostTypes) { $existing.CostTypes.IncludeCredit } else { $null }
  Say "  Counts credits: $credit (should be False, so the alarm tracks real usage)" ($(if ($credit -eq $false) { 'Green' } else { 'Yellow' }))
  Say 'Nothing to do. To change the amount or the email, run it with -Delete first, then again.' 'White'
  exit 0
}

# ---- creating ---------------------------------------------------------------------------------------------------------------------------------
if (-not $Email) { $Email = (Read-Host 'Email address for the alerts').Trim() }
if ($Email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { Fail "'$Email' does not look like an email address. Nothing was changed." }
$steps = @(0.25, 0.5, 0.75, 0.9) | ForEach-Object { [math]::Round($Limit * $_, 2) }
if ($CheckOnly) { Step 'Check only: nothing was changed'; Say "A normal run would email $Email when actual spend passes: $(($steps | ForEach-Object { '$' + $_ }) -join ', ') (of a $Limit dollar monthly budget)."; exit 0 }
Confirm-Go -Yes:$Yes -Lines @("Account: $account", "Creates the budget '$budgetName': `$$Limit a month, counted BEFORE credits.", "Emails $Email at: $(($steps | ForEach-Object { '$' + $_ }) -join ', ').", 'Free (the first two budgets per account cost nothing).')

$budget = [ordered]@{
  BudgetName = $budgetName; BudgetType = 'COST'; TimeUnit = 'MONTHLY'; BudgetLimit = [ordered]@{ Amount = "$Limit"; Unit = 'USD' }
  CostTypes = [ordered]@{ IncludeTax = $true; IncludeSubscription = $true; UseBlended = $false; IncludeRefund = $false; IncludeCredit = $false
    IncludeUpfront = $true; IncludeRecurring = $true; IncludeOtherSubscription = $true; IncludeSupport = $true; IncludeDiscount = $true; UseAmortized = $false }
}
$notifications = @($steps | ForEach-Object {
  [ordered]@{ Notification = [ordered]@{ NotificationType = 'ACTUAL'; ComparisonOperator = 'GREATER_THAN'; Threshold = $_; ThresholdType = 'ABSOLUTE_VALUE' }
              Subscribers = @([ordered]@{ SubscriptionType = 'EMAIL'; Address = $Email }) } })
$budgetFile = New-TempFile (ConvertTo-Json -InputObject $budget -Depth 6)
$notifyFile = New-TempFile (ConvertTo-Json -InputObject @($notifications) -Depth 6)
try {
  [void](Invoke-AwsOrFail 'Creating the budget' @('budgets', 'create-budget', '--account-id', $account, '--budget', (ConvertTo-FileUrl $budgetFile), '--notifications-with-subscribers', (ConvertTo-FileUrl $notifyFile)))
} finally { Remove-TempFile $budgetFile; Remove-TempFile $notifyFile }

Step 'Reading it back'
$back = (Invoke-AwsOrFail 'Reading the budget back' @('budgets', 'describe-budget', '--account-id', $account, '--budget-name', $budgetName, '--output', 'json')).Text | ConvertFrom-Json
Say ("  Limit: " + $back.Budget.BudgetLimit.Amount + ' ' + $back.Budget.BudgetLimit.Unit + ' a month') 'Green'
Say ("  Counts credits: " + $back.Budget.CostTypes.IncludeCredit + ' (False = tracks real usage)') 'Green'
Say ''
Say "Done. AWS will email $Email at $(($steps | ForEach-Object { '$' + $_ }) -join ', '). Look for a message from AWS asking you to confirm, and confirm it." 'White'
Say 'Figures update about once a day, so this is an early warning, not a brake. When the project ends, delete the web servers and the database.' 'Yellow'
