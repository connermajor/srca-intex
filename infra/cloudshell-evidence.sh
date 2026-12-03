#!/usr/bin/env bash
# infra/cloudshell-evidence.sh: collects the evidence the IS 404 handoff document asks for, in ONE run, from AWS CloudShell (the normal one, not the VPC one).
#
#   What it prints, in labeled sections you can paste into docs/is404/handoff.md (or send to whoever is filling it in):
#     A  the three health checks on the live address (section 1 of the handoff)
#     B  the full Elastic Beanstalk saved configuration (section 2)
#     C  the subnets and the VPC range (section 3)
#     D  the database: engine and version, class, zone, backups (the header table, sections 4 and 6.3)
#     E  the web servers: how many, in which zones, and the environment's health (sections 6.3 and 6.4)
#     F  the CloudWatch log group and its retention, and the budget (section 6.3 claims)
#
#   It is READ-ONLY except for one thing: section B saves the running environment's configuration under the name srca-final (that is what the brief asks for).
#   It never prints a password or secret value: section B is scanned and the script says so loudly if anything looks like one.
#
#   How to run (about a minute):  open CloudShell in us-west-2, upload this file (Actions > Upload file) or paste it into a new file, then
#       bash cloudshell-evidence.sh 2>&1 | tee evidence.txt
#   and copy everything from evidence.txt. The names below are ours; change them only if the environment was renamed.
set -u
REGION="${AWS_REGION:-us-west-2}"
APP="srca-intex"; ENV_NAME="srca-intex-prod"; DB_ID="srca-db"; SITE="https://www.solomonrise-care.org"; SITE_HTTP="http://www.solomonrise-care.org"
VPC_ID="${VPC_ID:-vpc-079a0b57a40e665ff}"      # srca-vpc: the VpcId output of the srca-network CloudFormation stack
CONFIG_NAME="srca-final"
export AWS_DEFAULT_REGION="$REGION"

banner() { printf '\n\n=============================================================================\n== %s\n=============================================================================\n' "$1"; }
run() { printf '\n$ %s\n' "$*"; "$@" 2>&1; local rc=$?; [ $rc -ne 0 ] && printf '(that command exited with code %s)\n' "$rc"; return 0; }

ACCOUNT="$(aws sts get-caller-identity --query Account --output text 2>/dev/null)"
echo "SR&C IS 404 evidence, collected $(date -u '+%Y-%m-%d %H:%M UTC') in $REGION"
[ -z "$ACCOUNT" ] && { echo "Could not read the AWS account: are you signed in, in CloudShell?"; exit 1; }

banner "A. Health checks on the live address"
run curl -sS -i --max-time 20 "$SITE/health/live"
run curl -sS -i --max-time 20 "$SITE_HTTP/health/live"
run curl -sS -i --max-time 20 "$SITE/health/ready"

banner "B. Elastic Beanstalk saved configuration ($CONFIG_NAME)"
ENV_ID="$(aws elasticbeanstalk describe-environments --application-name "$APP" --environment-names "$ENV_NAME" --query 'Environments[0].EnvironmentId' --output text 2>/dev/null)"
if [ -z "$ENV_ID" ] || [ "$ENV_ID" = "None" ]; then
  echo "Could not find the environment $ENV_NAME in application $APP."
else
  # Replace an older saved copy so the file shows the environment as it is NOW.
  aws elasticbeanstalk delete-configuration-template --application-name "$APP" --template-name "$CONFIG_NAME" >/dev/null 2>&1
  run aws elasticbeanstalk create-configuration-template --application-name "$APP" --template-name "$CONFIG_NAME" --environment-id "$ENV_ID"
  SAVED="$(mktemp)"
  if aws s3 cp "s3://elasticbeanstalk-$REGION-$ACCOUNT/resources/templates/$APP/$CONFIG_NAME" "$SAVED" >/dev/null 2>&1; then
    # Look for anything that is a secret VALUE (a Secrets Manager reference ending in :KEY is fine). Report line numbers only, never the line.
    SUSPECT="$(grep -inE '(password|secret|token|private[_-]?key|access[_-]?key)[^:]*:[[:space:]]*[^[:space:]]+' "$SAVED" | grep -viE 'arn:aws:secretsmanager|environmentsecrets' | cut -d: -f1 | tr '\n' ' ')"
    if [ -n "$SUSPECT" ]; then echo "!!! STOP: lines $SUSPECT of the saved configuration look like they could hold a secret value. The file is NOT printed. Look at those lines yourself."
    else echo "(checked: no plain-text secret values; names and Secrets Manager ARNs only)"; echo '--- begin saved configuration ---'; cat "$SAVED"; echo '--- end saved configuration ---'; fi
  else
    echo "Saved the configuration, but could not read it from s3://elasticbeanstalk-$REGION-$ACCOUNT/resources/templates/$APP/$CONFIG_NAME."
    echo "Open it in the console instead: Elastic Beanstalk > Applications > $APP > Saved configurations > $CONFIG_NAME > Download."
  fi
  rm -f "$SAVED"
fi

banner "C. Subnets and VPC ($VPC_ID)"
run aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VPC_ID" \
  --query "Subnets[*].{Name:Tags[?Key=='Name']|[0].Value,SubnetId:SubnetId,AZ:AvailabilityZone,CIDR:CidrBlock,State:State}" --output table
run aws ec2 describe-vpcs --vpc-ids "$VPC_ID" \
  --query 'Vpcs[0].{VpcId:VpcId,IsDefault:IsDefault,PrimaryIPv4:CidrBlock,AssociatedIPv4CIDRs:CidrBlockAssociationSet[?CidrBlockState.State==`associated`].CidrBlock}' --output json

banner "D. The database ($DB_ID)"
run aws rds describe-db-instances --db-instance-identifier "$DB_ID" \
  --query 'DBInstances[0].{Identifier:DBInstanceIdentifier,Status:DBInstanceStatus,Engine:Engine,EngineVersion:EngineVersion,Class:DBInstanceClass,Zone:AvailabilityZone,MultiAZ:MultiAZ,Public:PubliclyAccessible,Encrypted:StorageEncrypted,BackupRetentionDays:BackupRetentionPeriod,StorageGiB:AllocatedStorage}' --output table

banner "E. The web servers and the environment's health"
run aws elasticbeanstalk describe-environments --application-name "$APP" --environment-names "$ENV_NAME" \
  --query 'Environments[0].{Name:EnvironmentName,Status:Status,Health:Health,Version:VersionLabel,Platform:PlatformArn}' --output table
run aws ec2 describe-instances --filters "Name=tag:elasticbeanstalk:environment-name,Values=$ENV_NAME" "Name=instance-state-name,Values=running" \
  --query 'Reservations[].Instances[].{InstanceId:InstanceId,Type:InstanceType,Zone:Placement.AvailabilityZone,State:State.Name}' --output table
run aws elasticbeanstalk describe-configuration-settings --application-name "$APP" --environment-name "$ENV_NAME" \
  --query "ConfigurationSettings[0].OptionSettings[?Namespace=='aws:elasticbeanstalk:command' || Namespace=='aws:autoscaling:asg'].{Namespace:Namespace,Option:OptionName,Value:Value}" --output table

banner "F. Logs and the budget"
run aws logs describe-log-groups --log-group-name-prefix "/aws/elasticbeanstalk/$ENV_NAME" --query 'logGroups[].{LogGroup:logGroupName,RetentionDays:retentionInDays}' --output table
run aws budgets describe-budgets --account-id "$ACCOUNT" --query 'Budgets[].{Name:BudgetName,Limit:BudgetLimit.Amount,Unit:BudgetLimit.Unit,Period:TimeUnit}' --output table

echo; echo "Done. Copy everything above (or evidence.txt) back. Nothing secret was printed."
