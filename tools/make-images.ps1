# Gera os PNG da app com o Microsoft Edge em modo headless (sem janela):
#   - ícones a partir de icon.svg (180 para o iOS, 192 e 512 para o manifest);
#   - imagens de arranque do iOS, só com a cor de fundo, uma por iPhone.
#
# Não instala nada: o Edge já vem com o Windows. A app não depende disto;
# só é preciso voltar a correr se o ícone ou a cor de fundo mudarem.
#
# Uso, na raiz do projeto:
#   powershell -ExecutionPolicy Bypass -File tools\make-images.ps1

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$background = '#0e0e10'

$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
if (-not (Test-Path $edge)) { throw 'Microsoft Edge não encontrado.' }

# Perfil temporário, para não interferir com um Edge que esteja aberto.
$profileDir = Join-Path $env:TEMP 'delta-make-images'

# Abre `$url` numa janela de `$width` x `$height` píxeis e grava uma captura.
function Save-Screenshot([string]$url, [int]$width, [int]$height, [string]$outFile) {
  $arguments = @(
    '--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--disable-component-update', '--log-level=3',  # menos ruído na consola
    '--force-device-scale-factor=1',   # 512 quer dizer 512 píxeis, mesmo com zoom no Windows
    "--user-data-dir=`"$profileDir`"",
    "--window-size=$width,$height",
    "--screenshot=`"$outFile`"",
    "`"$url`""
  )
  Start-Process -FilePath $edge -ArgumentList $arguments -Wait -NoNewWindow

  # Confirma que a imagem saiu com o tamanho pedido.
  $image = [System.Drawing.Image]::FromFile($outFile)
  try {
    if ($image.Width -ne $width -or $image.Height -ne $height) {
      throw "$outFile tem $($image.Width)x$($image.Height), esperado ${width}x$height"
    }
  } finally {
    $image.Dispose()
  }
  Write-Host "  $outFile ($width x $height)"
}

# ---------- Ícones ----------
# O Edge headless impõe uma largura mínima à janela (abaixo de ~500 px a
# página fica mais larga do que a janela). Por isso o SVG vai dentro de uma
# página com o tamanho exato em píxeis, no canto superior esquerdo, que é a
# zona que a captura grava.

$iconsDir = Join-Path $root 'icons'
New-Item -ItemType Directory -Force $iconsDir | Out-Null
$iconSvg = Get-Content -Raw -Encoding UTF8 (Join-Path $root 'icon.svg')

function Save-Icon([int]$size, [string]$name) {
  $html = "<!doctype html><html><body style=`"margin:0;background:$background`">" +
          "<div style=`"width:${size}px;height:${size}px`">$iconSvg</div>" +
          "<style>svg{display:block;width:100%;height:100%}</style></body></html>"
  $page = Join-Path $env:TEMP "delta-icon-$size.html"
  Set-Content -Path $page -Value $html -Encoding UTF8
  Save-Screenshot ([System.Uri]$page).AbsoluteUri $size $size (Join-Path $iconsDir $name)
  Remove-Item $page
}

Write-Host 'Ícones:'
Save-Icon 180 'apple-touch-icon.png'
Save-Icon 192 'icon-192.png'
Save-Icon 512 'icon-512.png'

# ---------- Imagens de arranque do iOS ----------
# Tamanho do ecrã em pontos (CSS px) e densidade de cada iPhone, na vertical.
# Píxeis = pontos x densidade.

$iphones = @(
  @{ W = 375; H = 667; Dpr = 2; Models = 'SE (2.ª e 3.ª geração)' },
  @{ W = 414; H = 896; Dpr = 2; Models = '11, XR' },
  @{ W = 375; H = 812; Dpr = 3; Models = '11 Pro, X, XS, 12 mini, 13 mini' },
  @{ W = 414; H = 896; Dpr = 3; Models = '11 Pro Max, XS Max' },
  @{ W = 390; H = 844; Dpr = 3; Models = '12, 12 Pro, 13, 13 Pro, 14, 16e' },
  @{ W = 428; H = 926; Dpr = 3; Models = '12 Pro Max, 13 Pro Max, 14 Plus' },
  @{ W = 393; H = 852; Dpr = 3; Models = '14 Pro, 15, 15 Pro, 16' },
  @{ W = 430; H = 932; Dpr = 3; Models = '14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus' },
  @{ W = 402; H = 874; Dpr = 3; Models = '16 Pro, 17, 17 Pro' },
  @{ W = 420; H = 912; Dpr = 3; Models = 'Air' },
  @{ W = 440; H = 956; Dpr = 3; Models = '16 Pro Max, 17 Pro Max' }
)

$splashDir = Join-Path $root 'splash'
New-Item -ItemType Directory -Force $splashDir | Out-Null
# Página vazia só com a cor de fundo (%23 = "#" num endereço).
$blankUrl = "data:text/html,<body style='margin:0;background:$($background.Replace('#', '%23'))'>"

Write-Host 'Imagens de arranque:'
$links = foreach ($phone in $iphones) {
  $w = $phone.W * $phone.Dpr
  $h = $phone.H * $phone.Dpr
  $file = "splash-${w}x$h.png"
  Save-Screenshot $blankUrl $w $h (Join-Path $splashDir $file)
  "  <link rel=`"apple-touch-startup-image`" href=`"splash/$file`" media=`"(device-width: $($phone.W)px) and (device-height: $($phone.H)px) and (-webkit-device-pixel-ratio: $($phone.Dpr)) and (orientation: portrait)`"><!-- $($phone.Models) -->"
}

Write-Host ''
Write-Host 'Etiquetas para o <head> do index.html:'
$links | ForEach-Object { Write-Host $_ }
