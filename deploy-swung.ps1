param(
    [switch]$Force,
    [switch]$SkipSyntaxCheck,
    [switch]$SkipGit,
    [string]$Version,
    [string]$CommitMessage
)

$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$GameDir = Join-Path $ScriptDir 'game'
$ItchTarget = 'pigglettheppig/swung:html5'

if (-not (Test-Path $GameDir)) {
    Write-Error "Game directory not found: $GameDir"
    exit 1
}

function Find-Butler {
    $cmd = Get-Command butler -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $candidates = @(
        (Join-Path $env:USERPROFILE 'Downloads\butler-windows-amd64\butler.exe')
    )
    $brothDir = Join-Path $env:APPDATA 'itch\broth\butler\versions'
    if (Test-Path $brothDir) {
        $brothExes = Get-ChildItem -Path $brothDir -Recurse -Filter 'butler.exe' -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending
        foreach ($exe in $brothExes) {
            $candidates += $exe.FullName
        }
    }
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    return $null
}

$ButlerExe = Find-Butler
if (-not $ButlerExe) {
    Write-Error "Could not find butler.exe on PATH, in Downloads, or in AppData\itch\broth."
    exit 1
}

# Verify syntax of all JS files before pushing so we never break the live build
if (-not $SkipSyntaxCheck) {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if ($nodeCmd) {
        $jsDir = Join-Path $GameDir 'js'
        if (Test-Path $jsDir) {
            $jsFiles = Get-ChildItem -Path $jsDir -Filter '*.js' -Recurse
            foreach ($f in $jsFiles) {
                & $nodeCmd.Source --check $f.FullName
                if ($LASTEXITCODE -ne 0) {
                    Write-Error "JavaScript syntax error in $($f.Name) - aborting itch.io push."
                    exit 1
                }
            }
        }
    }
}

$pushArgs = @('push')
if (-not $Force) {
    $pushArgs += '--if-changed'
}
if ($Version) {
    $pushArgs += @('--userversion', $Version)
}
$pushArgs += @(
    $GameDir,
    $ItchTarget,
    '--ignore', '*.zip',
    '--ignore', '*.ps1',
    '--ignore', '*.bat',
    '--ignore', '*.cmd',
    '--ignore', '*.md'
)

Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Pushing Swung -> $ItchTarget ..." -ForegroundColor Cyan
& $ButlerExe @pushArgs
if ($LASTEXITCODE -ne 0) {
    Write-Error "butler push failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Done! Live itch.io channel '$ItchTarget' is up to date." -ForegroundColor Green

# Sync changes, version tag & push to Git remote automatically unless -SkipGit is set
if (-not $SkipGit -and (Test-Path (Join-Path $ScriptDir '.git'))) {
    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    if ($gitCmd) {
        Push-Location $ScriptDir
        try {
            & $gitCmd.Source add -A
            $pending = & $gitCmd.Source status --porcelain
            if ($pending) {
                $msg = if ($CommitMessage) {
                    $CommitMessage
                } elseif ($Version) {
                    "Release Swung v$Version"
                } else {
                    "Update Swung ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
                }
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Committing changes to Git: $msg" -ForegroundColor Cyan
                & $gitCmd.Source commit -m $msg
                if ($LASTEXITCODE -ne 0) {
                    Write-Warning "git commit exited with code $LASTEXITCODE"
                }
            } else {
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Git working tree clean; no new commit needed." -ForegroundColor DarkGray
            }

            if ($Version) {
                $tagName = if ($Version.StartsWith('v')) { $Version } else { "v$Version" }
                $existingTag = & $gitCmd.Source tag -l $tagName
                if (-not $existingTag) {
                    & $gitCmd.Source tag -a $tagName -m "Swung $tagName"
                }
            }

            $originUrl = & $gitCmd.Source remote get-url origin 2>$null
            if ($originUrl) {
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Pushing to Git remote '$originUrl' ..." -ForegroundColor Cyan
                & $gitCmd.Source push origin HEAD
                if ($LASTEXITCODE -ne 0) {
                    Write-Warning "git push failed with exit code $LASTEXITCODE (itch.io deploy succeeded)."
                } else {
                    & $gitCmd.Source push origin --tags
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Done! Git remote is up to date." -ForegroundColor Green
                }
            }
        } finally {
            Pop-Location
        }
    }
}
