<#
.SYNOPSIS
  Email from our own domain: sets up Amazon SES for solomonrise-care.org with DKIM, a custom MAIL FROM (so SPF lines up), and a DMARC record, and lists
  the DNS records to add at the domain's registrar. Safe to run again at any time.

.DESCRIPTION
  The brief asks for auto-replies and notifications "sent from SRCA's domain with SPF, DKIM, and DMARC set up so they don't land in spam". This script does the
  AWS side. The DNS side (typing the records in at Squarespace) is yours: docs/is404/email-setup-guide.md walks through it screen by screen.

  What it does, in order (each step is skipped if it is already done):
    1. Looks for an SES "identity" for the domain. If there is none, creates one with Easy DKIM (AWS signs every message; you publish 3 CNAME records).
    2. Sets a custom MAIL FROM domain (mail.<domain>) so the envelope sender is ours too. SPF then passes AND lines up with the From address, which DMARC needs.
    3. Writes every DNS record you must add to infra/email-dns-records.json and infra/email-dns-records.txt (names and values only, nothing secret).
    4. Prints where verification stands (DKIM, MAIL FROM, sending) and whether the account is still in the SES "sandbox".
  Optional extras:
    -RequestProduction  asks AWS to take the account out of the sandbox (sandbox mode can only send to addresses you have verified). AWS answers in about a day.
    -TestTo <address>   sends ONE plain test message from no-reply@<domain> (only once the domain is verified; in the sandbox the address must be verified too).

  Honest limits: AWS decides whether to grant production access; the DNS records can take minutes to hours to be seen; nothing here can set the DNS for you.

.PARAMETER Domain             The domain mail comes from. Default solomonrise-care.org.
.PARAMETER MailFromSubdomain  The label for the envelope-sender domain. Default 'mail' (so mail.solomonrise-care.org).
.PARAMETER DmarcReportEmail   Where DMARC summary reports go (optional but recommended; a mailbox a person reads).
.PARAMETER DmarcPolicy        none (watch only, the safe start), quarantine, or reject. Default none: raise it to quarantine once a test message passes.
.PARAMETER RequestProduction  Ask AWS for production access (leave the sandbox). Asks you to confirm.
.PARAMETER TestTo             Send one test message to this address.
.PARAMETER CheckOnly          Look and say what would happen; change nothing.
.PARAMETER Yes                Skip the "are you sure" questions.
.EXAMPLE
  pwsh ./infra/aws-50-ses.ps1 -CheckOnly
  pwsh ./infra/aws-50-ses.ps1 -DmarcReportEmail you@example.com
  pwsh ./infra/aws-50-ses.ps1 -RequestProduction
  pwsh ./infra/aws-50-ses.ps1 -TestTo you@example.com
#>
[CmdletBinding()]
param([string]$Region = 'us-west-2', [string]$AwsProfile, [string]$Domain = 'solomonrise-care.org', [string]$MailFromSubdomain = 'mail', [string]$DmarcReportEmail,
      [ValidateSet('none', 'quarantine', 'reject')][string]$DmarcPolicy = 'none', [switch]$RequestProduction, [string]$TestTo, [switch]$CheckOnly, [switch]$Yes)
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/common.ps1')
Initialize-Aws -Region $Region -AwsProfile $AwsProfile

$Domain = $Domain.Trim().ToLowerInvariant()
if ($Domain -notmatch '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$') { Fail "'$Domain' does not look like a domain name (for example solomonrise-care.org)." }
if ($MailFromSubdomain -notmatch '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$') { Fail "'$MailFromSubdomain' is not a valid single label (for example mail)." }
if ($DmarcReportEmail -and $DmarcReportEmail -notmatch '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$') { Fail "'$DmarcReportEmail' is not a valid email address." }
if ($TestTo -and $TestTo -notmatch '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$') { Fail "'$TestTo' is not a valid email address." }
$mailFrom = "$MailFromSubdomain.$Domain"
$fromAddress = "SR&C <no-reply@$Domain>"

Say 'SRCA AWS setup: email from our own domain (Amazon SES)' 'White'
[void](Test-AwsReady)

# ---- where things stand --------------------------------------------------------------------------------------------------------------------------
function Get-Identity {
  $r = Invoke-Aws -AwsArgs @('sesv2', 'get-email-identity', '--email-identity', $Domain, '--output', 'json')
  if ($r.ExitCode -eq 0) { return ($r.Text | ConvertFrom-Json) }
  if ($r.Text -match 'NotFoundException') { return $null }
  Fail "Could not look up the SES identity for $Domain.`nAWS said: $($r.Text)"
}
function Get-Prop($Object, [string]$Name, $Default = $null) { if ($Object -and $Object.PSObject.Properties[$Name]) { return $Object.$Name } return $Default }

Step "Looking for an SES identity for $Domain"
$found = Get-Identity
if ($found) { Say "Found it (verified for sending: $(Get-Prop $found 'VerifiedForSendingStatus' $false))." 'Yellow' } else { Say 'None yet.' 'Green' }

$account = Invoke-AwsOrFail 'Reading the SES account status' @('sesv2', 'get-account', '--output', 'json')
$acct = $account.Text | ConvertFrom-Json
$production = [bool](Get-Prop $acct 'ProductionAccessEnabled' $false)
Say ("  Account mode: " + $(if ($production) { 'PRODUCTION (can send to anyone)' } else { 'SANDBOX (can only send to addresses you have verified)' })) ($(if ($production) { 'Green' } else { 'Yellow' }))

if ($CheckOnly) { Step 'Check only: nothing was changed'; exit 0 }

# ---- create the identity, set the MAIL FROM domain -----------------------------------------------------------------------------------------------
if (-not $found) {
  Confirm-Go -Yes:$Yes -Lines @("Domain:  $Domain", "Region:  $Region", "Creates an SES identity with DKIM signing and a custom MAIL FROM domain ($mailFrom). No cost; email is about 10 cents per 1,000 messages.")
  [void](Invoke-AwsOrFail 'Creating the SES identity (with DKIM)' @('sesv2', 'create-email-identity', '--email-identity', $Domain, '--dkim-signing-attributes', 'NextSigningKeyLength=RSA_2048_BIT'))
  Say '  Created.' 'Green'
  $found = Get-Identity
}
$currentMailFrom = Get-Prop (Get-Prop $found 'MailFromAttributes') 'MailFromDomain'
if ($currentMailFrom -ne $mailFrom) {
  [void](Invoke-AwsOrFail "Setting the MAIL FROM domain to $mailFrom" @('sesv2', 'put-email-identity-mail-from-attributes', '--email-identity', $Domain, '--mail-from-domain', $mailFrom, '--behavior-on-mx-failure', 'USE_DEFAULT_VALUE'))
  Say "  MAIL FROM domain: $mailFrom" 'Green'
  $found = Get-Identity
} else { Say "  MAIL FROM domain already $mailFrom." 'Gray' }

# ---- the DNS records to add at the registrar -------------------------------------------------------------------------------------------------------
Step 'The DNS records to add where the domain is managed (Squarespace)'
$tokens = @((Get-Prop (Get-Prop $found 'DkimAttributes') 'Tokens' @()))
if ($tokens.Count -eq 0) { Fail 'SES did not return DKIM tokens for this identity. Open Amazon SES > Identities in the console and look at it there.' }
$dmarc = "v=DMARC1; p=$DmarcPolicy; fo=1" + $(if ($DmarcReportEmail) { "; rua=mailto:$DmarcReportEmail" } else { '' })
$records = @()
foreach ($t in $tokens) { $records += [ordered]@{ purpose = 'DKIM (AWS signs our mail)'; type = 'CNAME'; host = "$t._domainkey"; name = "$t._domainkey.$Domain"; value = "$t.dkim.amazonses.com" } }
$records += [ordered]@{ purpose = 'MAIL FROM (where bounces go)'; type = 'MX'; host = $MailFromSubdomain; name = $mailFrom; value = "10 feedback-smtp.$Region.amazonses.com" }
$records += [ordered]@{ purpose = 'SPF for the MAIL FROM domain'; type = 'TXT'; host = $MailFromSubdomain; name = $mailFrom; value = 'v=spf1 include:amazonses.com ~all' }
$records += [ordered]@{ purpose = "DMARC (policy: $DmarcPolicy)"; type = 'TXT'; host = '_dmarc'; name = "_dmarc.$Domain"; value = $dmarc }
$jsonPath = Join-Path $PSScriptRoot 'email-dns-records.json'; $txtPath = Join-Path $PSScriptRoot 'email-dns-records.txt'
[System.IO.File]::WriteAllText($jsonPath, (ConvertTo-Json -InputObject @{ domain = $Domain; region = $Region; records = $records } -Depth 5))
$lines = @("DNS records for email from $Domain (add each one at your domain's DNS settings; Squarespace wants the HOST column).", '')
foreach ($r in $records) { $lines += "$($r.type.PadRight(6)) HOST: $($r.host.PadRight(60)) VALUE: $($r.value)    [$($r.purpose)]" }
[System.IO.File]::WriteAllText($txtPath, (($lines -join "`n") + "`n"))
foreach ($r in $records) { Say ("  {0,-6} host {1}" -f $r.type, $r.host) 'White'; Say ("         value {0}" -f $r.value) 'Gray' }
Say "`n  Saved to infra/email-dns-records.txt and .json (names and values only, no secrets). Check them with: node scripts/check-email-dns.js" 'Cyan'
if (-not $DmarcReportEmail) { Say '  No -DmarcReportEmail given, so the DMARC record has no report address. Add one if a person will read the reports.' 'Yellow' }

# ---- where verification stands -------------------------------------------------------------------------------------------------------------------------
Step 'Verification status (it changes on its own once the DNS records are visible; run this script again to refresh)'
$dkim = Get-Prop $found 'DkimAttributes'; $mf = Get-Prop $found 'MailFromAttributes'
Say ("  DKIM:         {0}" -f (Get-Prop $dkim 'Status' 'unknown'))
Say ("  MAIL FROM:    {0}" -f (Get-Prop $mf 'MailFromDomainStatus' 'unknown'))
$verified = [bool](Get-Prop $found 'VerifiedForSendingStatus' $false)
Say ("  Can send:     {0}" -f $(if ($verified) { 'yes' } else { 'not yet (waiting for the DNS records)' })) ($(if ($verified) { 'Green' } else { 'Yellow' }))

# ---- leave the sandbox ----------------------------------------------------------------------------------------------------------------------------------
if ($RequestProduction) {
  Step 'Asking AWS to take the account out of the sandbox'
  if ($production) { Say '  Already in production mode. Nothing to ask.' 'Green' }
  else {
    Confirm-Go -Yes:$Yes -Lines @('Sends a production-access request to AWS Support for Amazon SES in this Region.', 'It says: transactional email only, to people who wrote to us through our own contact form, plus a few staff notifications. Low volume.')
    $useCase = "SR&C (Solomon Rise and Care Association) is a non-profit in the Solomon Islands. This is a university team project (BYU INTEX) building its website. We send only transactional email: an automatic reply to a person who filled in our own contact form and ticked consent, and a notification to our own staff when one arrives. Staff also edit and send individual replies by hand. No marketing, no purchased lists, no bulk mail. Expected volume is a few dozen messages a month. We add no one to a list without that consent."
    $args50 = @('sesv2', 'put-account-details', '--production-access-enabled', '--mail-type', 'TRANSACTIONAL', '--website-url', "https://www.$Domain", '--use-case-description', $useCase, '--contact-language', 'EN')
    if ($DmarcReportEmail) { $args50 += @('--additional-contact-email-addresses', $DmarcReportEmail) }
    [void](Invoke-AwsOrFail 'Sending the request' $args50)
    Say '  Request sent. AWS usually answers within a day (watch the email on the AWS account). Until then the account stays in the sandbox.' 'Green'
  }
}

# ---- one test message -------------------------------------------------------------------------------------------------------------------------------------
if ($TestTo) {
  Step "Sending one test message to $TestTo"
  if (-not $verified) { Say '  Not sent: the domain is not verified for sending yet. Add the DNS records, wait, and try again.' 'Yellow'; exit 0 }
  $body = [ordered]@{ Simple = [ordered]@{ Subject = [ordered]@{ Data = 'Test message from the SR&C website' }; Body = [ordered]@{ Text = [ordered]@{ Data = "This is a test from the SR&C website setup. If it reached your inbox (not spam), email from $Domain works.`nIn Gmail: open it, then the three dots, then 'Show original', and look for SPF: PASS, DKIM: PASS and DMARC: PASS." } } } }
  $bf = New-TempFile (ConvertTo-Json -InputObject $body -Depth 6)
  try {
    $sent = Invoke-Aws -AwsArgs @('sesv2', 'send-email', '--from-email-address', $fromAddress, '--destination', "ToAddresses=$TestTo", '--content', (ConvertTo-FileUrl $bf))
    if ($sent.ExitCode -ne 0) {
      if ($sent.Text -match 'not verified|sandbox|MessageRejected') { Say "  AWS refused it: the account is still in the sandbox, so $TestTo must be verified in Amazon SES first (SES > Identities > Create identity > Email address).`n  AWS said: $($sent.Text)" 'Yellow' }
      else { Fail "Could not send the test message.`nAWS said: $($sent.Text)" }
    } else { Say "  Sent from $fromAddress. Check the inbox AND the spam folder." 'Green' }
  } finally { Remove-TempFile $bf }
}

Step 'Next'
if (-not $verified) { Say '  1. Add the DNS records above at the registrar (docs/is404/email-setup-guide.md, step 3).  2. Run: node scripts/check-email-dns.js  3. Run this script again until "Can send: yes".' 'White' }
else { Say "  Domain verified. Next, deploy with the email settings, for example:`n    pwsh ./infra/aws-40-beanstalk.ps1 -EmailFrom 'SR&C <no-reply@$Domain>' -NotifyEmail you@example.com`n  then send a test message (this script's -TestTo) and read its headers." 'White' }
