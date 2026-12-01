param(
  [string]$RepoName = "datastraw-workforce",
  [ValidateSet("public", "private")]
  [string]$Visibility = "public",
  [string]$RemoteUrl = "",
  [string]$CommitMessage = "chore: sync DataStraw Workforce smart roster updates"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " DataStraw Workforce - One-Click GitHub Publisher" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan

# 1. Ensure git repo exists on 'main'
if (-not (Test-Path ".git")) {
  Write-Host "[1/5] Initializing Git repository on branch 'main'..." -ForegroundColor Yellow
  git init -b main | Out-Null
} else {
  $branch = git rev-parse --abbrev-ref HEAD
  if ($branch -ne "main") {
    git branch -M main | Out-Null
  }
  Write-Host "[1/5] Git repository active on branch 'main'." -ForegroundColor Green
}

# 2. Verify sensitive files are never tracked
Write-Host "[2/5] Running secret & ignore safety checks..." -ForegroundColor Yellow
$forbiddenTracked = git ls-files | Where-Object {
  $_ -match '(^|/)(\.env|\.env\.local|\.pgdata|node_modules|uploads)(/|$)'
}
if ($forbiddenTracked) {
  Write-Host "ERROR: Sensitive or ignored files are currently tracked by git:" -ForegroundColor Red
  $forbiddenTracked | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  exit 1
}

# 3. Stage & commit changes if working tree is dirty
Write-Host "[3/5] Checking repository changes..." -ForegroundColor Yellow
git add -A
$staged = git diff --cached --name-only
$stagedForbidden = $staged | Where-Object {
  $_ -match '(^|/)(\.env|\.env\.local|\.pgdata|node_modules|uploads)(/|$)'
}
if ($stagedForbidden) {
  git reset HEAD -- $stagedForbidden | Out-Null
  Write-Host "ERROR: Blocked staging of sensitive files." -ForegroundColor Red
  exit 1
}

if ($staged) {
  $hasCommits = $false
  try {
    git rev-parse --verify HEAD 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $hasCommits = $true }
  } catch { $hasCommits = $false }

  $msg = if (-not $hasCommits) {
    "feat: initial release of DataStraw Workforce smart roster management system"
  } else {
    $CommitMessage
  }
  git commit -m $msg
  Write-Host "Committed changes: $msg" -ForegroundColor Green
} else {
  Write-Host "Working tree clean; ready to push." -ForegroundColor Green
}

# 4. Configure remote if missing
Write-Host "[4/5] Checking GitHub remote..." -ForegroundColor Yellow
$existingRemote = git remote get-url origin 2>$null
if (-not $existingRemote) {
  if ($RemoteUrl) {
    git remote add origin $RemoteUrl
    $existingRemote = $RemoteUrl
  } else {
    $ghCmd = Get-Command gh -ErrorAction SilentlyContinue
    if ($ghCmd) {
      gh auth status 2>$null | Out-Null
      if ($LASTEXITCODE -ne 0) {
        Write-Host "GitHub CLI is not authenticated yet. Launching interactive login..." -ForegroundColor Yellow
        gh auth login
      }
      Write-Host "Creating GitHub repository '$RepoName' ($Visibility) and pushing..." -ForegroundColor Cyan
      $visFlag = if ($Visibility -eq "private") { "--private" } else { "--public" }
      gh repo create $RepoName $visFlag --source=. --remote=origin --push --description "DataStraw Workforce - Smart Roster Management System (React, Express, PostgreSQL, Prisma, Gemini AI)"
      if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "SUCCESS! Repository published to GitHub." -ForegroundColor Green
        gh repo view --web
        exit 0
      }
    }

    Write-Host ""
    Write-Host "No 'origin' remote found and GitHub CLI ('gh') is not installed." -ForegroundColor Yellow
    Write-Host "Create an empty repository on https://github.com/new (e.g. $RepoName)," -ForegroundColor White
    Write-Host "then paste the HTTPS URL below (e.g. https://github.com/Sai0857/$RepoName.git):" -ForegroundColor White
    $inputUrl = Read-Host "GitHub Repository URL"
    if (-not $inputUrl) {
      Write-Host "Aborted: No repository URL provided." -ForegroundColor Red
      exit 1
    }
    git remote add origin $inputUrl.Trim()
    $existingRemote = $inputUrl.Trim()
  }
}

# 5. Push to GitHub
Write-Host "[5/5] Pushing branch 'main' to $existingRemote ..." -ForegroundColor Yellow
git push -u origin main

if ($LASTEXITCODE -eq 0) {
  Write-Host ""
  Write-Host "SUCCESS! Project pushed cleanly to $existingRemote" -ForegroundColor Green
} else {
  Write-Host "Push failed. Check credentials or repository URL." -ForegroundColor Red
  exit 1
}
