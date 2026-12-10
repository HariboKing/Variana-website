$ErrorActionPreference = 'Stop'
$appDirectory = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Push-Location -LiteralPath $appDirectory
try {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw 'Installeer eerst Node.js 24 of hoger en pnpm. Zie README.md.'
    }
    if (-not (Test-Path -LiteralPath 'node_modules/jose/package.json')) {
        throw 'Voer eerst pnpm install --frozen-lockfile uit in deze map. Zie README.md.'
    }
    & node --env-file-if-exists=.env scripts/dev.mjs
    if ($LASTEXITCODE -ne 0) { throw 'De lokale simulator kon niet worden gestart.' }
}
finally { Pop-Location }
