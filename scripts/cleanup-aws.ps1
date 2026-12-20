# Blanket Run — AWS CloudFormation Cleanup & Rollback Script (PowerShell)
# Removes all AWS resources created by Blanket Run so zero ongoing charges remain.

param(
  [string]$StackName = "blanket-run-prod",
  [string]$Region = "ap-south-1",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$AwsExe = "$env:LOCALAPPDATA\Programs\Amazon\AWSCLIV2\aws.exe"
if (-not (Test-Path $AwsExe)) { $AwsExe = "aws" }

Write-Host "=== Blanket Run Cleanup Helper ===" -ForegroundColor Yellow
Write-Host "Target Stack: $StackName | Region: $Region"

if ($DryRun) {
  Write-Host "[DRY RUN] Would delete CloudFormation stack '$StackName' in '$Region' (6 DynamoDB tables, 6 Lambdas, 1 HTTP API, IAM roles)."
  exit 0
}

$confirm = Read-Host "Type DELETE to permanently remove stack '$StackName' in '$Region'"
if ($confirm -ne "DELETE") {
  Write-Host "Aborted. No resources were deleted." -ForegroundColor Green
  exit 0
}

& $AwsExe cloudformation delete-stack --stack-name $StackName --region $Region
Write-Host "Waiting for stack deletion to complete..."
& $AwsExe cloudformation wait stack-delete-complete --stack-name $StackName --region $Region
Write-Host "Stack '$StackName' deleted cleanly." -ForegroundColor Green
