# claudevolution CLI launcher (PowerShell). Uses Node if installed, otherwise Deno.
# Argument passing: @args splats the array as-is and there is no cmd.exe layer, so %NAME%,
# !NAME!, & | < > ^ and spaces arrive literally. Native-command quoting decides the rest:
# where $PSNativeCommandArgumentPassing exists (pwsh 7.3+) this file pins it to 'Standard',
# so empty arguments, embedded " and a trailing backslash survive the trip to node/deno.
# Windows PowerShell 5.1 has only the legacy quoting (no 'Standard'): there an empty
# argument can be dropped and embedded " / a trailing backslash mangled before node sees
# them -- use pwsh 7 when an argument needs those.
if (Get-Variable PSNativeCommandArgumentPassing -ErrorAction SilentlyContinue) { $PSNativeCommandArgumentPassing = 'Standard' }
$script = Join-Path $PSScriptRoot "cv.js"
if (Get-Command node -ErrorAction SilentlyContinue) { & node $script @args; exit $LASTEXITCODE }
if (Get-Command deno -ErrorAction SilentlyContinue) { & deno run -A --quiet $script @args; exit $LASTEXITCODE }
Write-Host "claudevolution: Node ya da Deno bulunamadi. Birini kurun ve yeniden deneyin."
exit 127
