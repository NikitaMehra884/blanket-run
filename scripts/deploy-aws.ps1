# Blanket Run — Safe AWS SAM Deployment Script (PowerShell)
# Does NOT run automatically. Use only when you have an AWS account authenticated via `aws login`.
# Uses a temporary build directory to avoid OneDrive file locks on aws\.aws-sam\build.

param(
  [string]$StackName = "blanket-run-prod",
  [string]$Region = "ap-south-1",
  [string]$EnvironmentName = "prod",
  [string]$AllowedOrigin = "*",
  [switch]$DryRun,
  [switch]$Seed
)

$ErrorActionPreference = "Stop"

$AwsExe = "$env:LOCALAPPDATA\Programs\Amazon\AWSCLIV2\aws.exe"
if (-not (Test-Path $AwsExe)) { $AwsExe = "aws" }

$SamExe = "C:\Program Files\Amazon\AWSSAMCLI\bin\sam.cmd"
if (-not (Test-Path $SamExe)) { $SamExe = "sam" }

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$AwsDir = Join-Path $ProjectRoot "aws"
$BuildDir = Join-Path $env:TEMP "blanket-run-sam-build"

Write-Host "=== Blanket Run AWS Deployment Helper ===" -ForegroundColor Cyan
Write-Host "Stack: $StackName | Region: $Region | Env: $EnvironmentName | Origin: $AllowedOrigin"

if ($DryRun) {
  Write-Host "[DRY RUN] Running sam validate + sam build into $BuildDir (no AWS calls)." -ForegroundColor Yellow
  Push-Location $AwsDir
  & $SamExe validate
  & $SamExe build --build-dir $BuildDir
  Pop-Location
  Write-Host "[DRY RUN] Complete. No cloud resources were created." -ForegroundColor Green
  exit 0
}

Write-Host "1/4 Checking AWS authentication..."
& $AwsExe sts get-caller-identity --region $Region | Out-Null

Write-Host "2/4 Validating and building SAM template into $BuildDir..."
Push-Location $AwsDir
& $SamExe validate
& $SamExe build --build-dir $BuildDir

Write-Host "3/4 Deploying CloudFormation stack $StackName in $Region..."
& $SamExe deploy `
  --template-file (Join-Path $BuildDir "template.yaml") `
  --stack-name $StackName `
  --region $Region `
  --capabilities CAPABILITY_IAM `
  --resolve-s3 `
  --no-fail-on-empty-changeset `
  --parameter-overrides "EnvironmentName=$EnvironmentName" "AllowedOrigin=$AllowedOrigin"
Pop-Location

$ApiUrl = & $AwsExe cloudformation describe-stacks `
  --stack-name $StackName `
  --region $Region `
  --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" `
  --output text

Write-Host "Deployed ApiBaseUrl: $ApiUrl" -ForegroundColor Green

if ($Seed) {
  Write-Host "4/4 Seeding DynamoDB tables idempotently..."
  $env:ENV_NAME = $EnvironmentName
  $env:AWS_REGION = $Region
  node (Join-Path $ProjectRoot "aws\dynamodb\seed.mjs")
} else {
  Write-Host "4/4 Skipping seed (pass -Seed to populate demo records idempotently)."
}
