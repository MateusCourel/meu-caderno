# Aplica uma das opções de ícone (docs/icone/opcoes/opcao-N.svg) em todo o app, sem baixar nada:
#   build/icon.png      1024 px (origem das imagens da Store)
#   build/icon.ico      16, 24, 32, 48, 64, 128 e 256 px (exe, instalador, atalhos, barra de tarefas)
#   build/icon.icns     128, 256, 512 e 1024 px (só PNGs dentro; o app não é gerado para Mac, mas fica coerente)
#   resources/icon.png  512 px (ícone da janela)
#   build/appx/*        apaga as imagens antigas e roda scripts/gerar-imagens-store.ps1
#   electron-builder.yml appx.backgroundColor com a cor de fundo da opção
# O SVG é desenhado pelo Microsoft Edge em modo headless (já vem no Windows), cada tamanho na
# medida exata (fica mais nítido em 16 px do que reduzir uma imagem grande), com perfil temporário
# próprio e a rede bloqueada. O System.Drawing recorta e monta o .ico.
# Uso (na pasta do projeto):
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\aplicar-icone.ps1 -Opcao 1
# -Projeto: outra pasta (com a mesma estrutura) para testar sem mexer no projeto.
param(
  [Parameter(Mandatory = $true)][ValidateSet(1, 2, 3, 4)][int]$Opcao,
  [string]$Projeto = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Projeto = (Resolve-Path $Projeto).Path
$svg = Join-Path $Projeto "docs\icone\opcoes\opcao-$Opcao.svg"
if (-not (Test-Path $svg)) { throw "Não achei $svg" }

$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge não encontrado (é ele que desenha o SVG).' }

# ---- 1. uma folha com o SVG em cada tamanho, lado a lado (posições fixas para recortar depois)
$tamanhos = @(1024, 512, 256, 128, 64, 48, 32, 24, 16)
$posicoes = @{}
$x = 0
foreach ($t in $tamanhos) { $posicoes[$t] = $x; $x += $t + 8 }
$largura = $x
$altura = 1024

$temp = Join-Path $env:TEMP ("meu-caderno-icone-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $temp | Out-Null
try {
  $urlSvg = ([System.Uri]$svg).AbsoluteUri
  $imgs = ($tamanhos | ForEach-Object {
      "<img src=`"$urlSvg`" width=`"$_`" height=`"$_`" style=`"left:$($posicoes[$_])px`">"
    }) -join "`n"
  $html = "<!doctype html><html><head><style>html,body{margin:0;background:transparent}" +
  "img{position:absolute;top:0}</style></head><body>`n$imgs`n</body></html>"
  $arqHtml = Join-Path $temp 'folha.html'
  $arqFolha = Join-Path $temp 'folha.png'
  [System.IO.File]::WriteAllText($arqHtml, $html, (New-Object System.Text.UTF8Encoding($false)))

  $argumentos = @(
    '--headless=new', '--disable-gpu', "--user-data-dir=`"$temp\perfil`"",
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--disable-extensions',
    '--disable-domain-reliability', '--no-pings',
    '--proxy-server=127.0.0.1:9', '"--host-resolver-rules=MAP * ~NOTFOUND"',
    '--force-device-scale-factor=1', '--hide-scrollbars', '--default-background-color=00000000',
    '--allow-file-access-from-files', "--window-size=$largura,$altura",
    "--screenshot=`"$arqFolha`"", ([System.Uri]$arqHtml).AbsoluteUri
  )
  $p = Start-Process -FilePath $edge -ArgumentList $argumentos -PassThru -WindowStyle Hidden
  if (-not $p.WaitForExit(60000)) { $p.Kill(); throw 'O Edge não terminou em 60 s.' }
  if (-not (Test-Path $arqFolha)) { throw 'O Edge não gerou a imagem.' }

  # ---- 2. recorta cada tamanho
  $folha = [System.Drawing.Image]::FromFile($arqFolha)
  if ($folha.Width -ne $largura -or $folha.Height -ne $altura) {
    $folha.Dispose(); throw "Imagem do Edge com tamanho inesperado ($($folha.Width)x$($folha.Height))."
  }
  $png = @{}
  foreach ($t in $tamanhos) {
    $b = New-Object System.Drawing.Bitmap($t, $t, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($b)
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.DrawImage($folha, (New-Object System.Drawing.Rectangle(0, 0, $t, $t)), $posicoes[$t], 0, $t, $t,
      [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $arq = Join-Path $temp "icone-$t.png"
    $b.Save($arq, [System.Drawing.Imaging.ImageFormat]::Png)
    $b.Dispose()
    $png[$t] = $arq
  }
  $folha.Dispose()

  # ---- 3. PNGs do app
  Copy-Item $png[1024] (Join-Path $Projeto 'build\icon.png') -Force
  Copy-Item $png[512] (Join-Path $Projeto 'resources\icon.png') -Force

  # ---- 4. build/icon.ico: 256 em PNG (padrão do Windows), os menores em BMP 32 bits (ARGB)
  function Get-Dib([string]$arquivo) {
    $bmp = [System.Drawing.Bitmap]::FromFile($arquivo)
    $t = $bmp.Width
    $ms = New-Object System.IO.MemoryStream
    $w = New-Object System.IO.BinaryWriter($ms)
    $w.Write([int32]40); $w.Write([int32]$t); $w.Write([int32]($t * 2)) # altura dobrada (cor + máscara)
    $w.Write([int16]1); $w.Write([int16]32); $w.Write([int32]0)
    $w.Write([int32]0); $w.Write([int32]0); $w.Write([int32]0); $w.Write([int32]0); $w.Write([int32]0)
    for ($y = $t - 1; $y -ge 0; $y--) {
      # de baixo para cima, BGRA
      for ($xx = 0; $xx -lt $t; $xx++) {
        $c = $bmp.GetPixel($xx, $y)
        $w.Write([byte]$c.B); $w.Write([byte]$c.G); $w.Write([byte]$c.R); $w.Write([byte]$c.A)
      }
    }
    # máscara AND toda zerada (a transparência vem do alfa), linhas alinhadas em 4 bytes
    $linha = [int]([Math]::Ceiling($t / 32) * 4)
    $w.Write((New-Object byte[] ($linha * $t)))
    $w.Flush(); $bmp.Dispose()
    return , $ms.ToArray()
  }
  $noIco = @(16, 24, 32, 48, 64, 128, 256)
  $dados = @()
  foreach ($t in $noIco) {
    if ($t -eq 256) { $dados += , [System.IO.File]::ReadAllBytes($png[$t]) } else { $dados += , (Get-Dib $png[$t]) }
  }
  $ms = New-Object System.IO.MemoryStream
  $w = New-Object System.IO.BinaryWriter($ms)
  $w.Write([int16]0); $w.Write([int16]1); $w.Write([int16]$noIco.Count)
  $deslocamento = 6 + 16 * $noIco.Count
  for ($i = 0; $i -lt $noIco.Count; $i++) {
    $t = $noIco[$i]; $lado = if ($t -ge 256) { 0 } else { $t }
    $w.Write([byte]$lado); $w.Write([byte]$lado); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([int16]1); $w.Write([int16]32)
    $w.Write([int32]$dados[$i].Length); $w.Write([int32]$deslocamento)
    $deslocamento += $dados[$i].Length
  }
  foreach ($d in $dados) { $w.Write($d) }
  $w.Flush()
  [System.IO.File]::WriteAllBytes((Join-Path $Projeto 'build\icon.ico'), $ms.ToArray())

  # ---- 5. build/icon.icns: blocos com PNG dentro (ic07 128, ic08 256, ic09 512, ic10 1024)
  function Get-BigEndian([int]$n) { $b = [BitConverter]::GetBytes([int32]$n); [Array]::Reverse($b); return , $b }
  $blocos = New-Object System.IO.MemoryStream
  foreach ($par in @(@('ic07', 128), @('ic08', 256), @('ic09', 512), @('ic10', 1024))) {
    $bytes = [System.IO.File]::ReadAllBytes($png[$par[1]])
    $tipo = [System.Text.Encoding]::ASCII.GetBytes($par[0])
    $blocos.Write($tipo, 0, 4)
    $tam = Get-BigEndian ($bytes.Length + 8); $blocos.Write($tam, 0, 4)
    $blocos.Write($bytes, 0, $bytes.Length)
  }
  $icns = New-Object System.IO.MemoryStream
  $icns.Write([System.Text.Encoding]::ASCII.GetBytes('icns'), 0, 4)
  $tam = Get-BigEndian ($blocos.Length + 8); $icns.Write($tam, 0, 4)
  $blocos.WriteTo($icns)
  [System.IO.File]::WriteAllBytes((Join-Path $Projeto 'build\icon.icns'), $icns.ToArray())

  # ---- 6. imagens da Store: apaga as antigas (todo arquivo de build/appx vai para o pacote) e refaz
  $appx = Join-Path $Projeto 'build\appx'
  if (Test-Path $appx) { Get-ChildItem $appx -File | Remove-Item -Force }
  & (Join-Path $Projeto 'scripts\gerar-imagens-store.ps1') -Projeto $Projeto

  # ---- 7. cor do bloco da Store (appx.backgroundColor do electron-builder.yml) = fundo do ícone
  $cores = @{ 1 = '#2383E2'; 2 = '#37352F'; 3 = '#202020'; 4 = '#202020' }
  $yml = Join-Path $Projeto 'electron-builder.yml'
  if (Test-Path $yml) {
    $texto = [System.IO.File]::ReadAllText($yml)
    $novo = [regex]::Replace($texto, "backgroundColor: '#[0-9A-Fa-f]{6}'", "backgroundColor: '$($cores[$Opcao])'")
    if ($novo -ne $texto) { [System.IO.File]::WriteAllText($yml, $novo, (New-Object System.Text.UTF8Encoding($false))) }
    Write-Output "electron-builder.yml: appx.backgroundColor = $($cores[$Opcao])"
  }

  Write-Output "Ícone da opção $Opcao aplicado:"
  foreach ($f in 'build\icon.png', 'build\icon.ico', 'build\icon.icns', 'resources\icon.png') {
    Write-Output ('  {0,-20} {1,8} bytes' -f $f, (Get-Item (Join-Path $Projeto $f)).Length)
  }
} finally {
  # o Edge headless já terminou; apaga a folha e o perfil temporário
  Start-Sleep -Milliseconds 500
  Remove-Item -Recurse -Force $temp -ErrorAction SilentlyContinue
}
