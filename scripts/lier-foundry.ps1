# Relie le dossier dist/ du dépôt au dossier des modules de Foundry (jonction),
# pour que Foundry charge directement la version en développement.
# Ne touche à rien d'autre dans les données de Foundry.
$ErrorActionPreference = 'Stop'
$depot = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $depot 'dist'
$cible = Join-Path $env:LOCALAPPDATA 'FoundryVTT\Data\modules\trame'

if (-not (Test-Path $dist)) { throw "dist/ absent : lancer d'abord npm run build" }
if (Test-Path $cible) {
    $item = Get-Item $cible -Force
    if ($item.LinkType -eq 'Junction') { Write-Output "Jonction déjà en place : $cible -> $($item.Target)"; exit 0 }
    throw "Un vrai dossier existe déjà à $cible : je n'y touche pas."
}
New-Item -ItemType Junction -Path $cible -Target $dist | Out-Null
Write-Output "Jonction créée : $cible -> $dist"
