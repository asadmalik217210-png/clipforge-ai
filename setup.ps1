$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Write-Host 'CLIPFORGE AI setup' -ForegroundColor Cyan
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Python 3.12+ is required. Install from python.org or winget.' }
py -3.12 -m venv .venv
& .\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
npm install
Write-Host 'Setup complete.' -ForegroundColor Green
