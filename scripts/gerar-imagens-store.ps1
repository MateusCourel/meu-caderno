# Gera as imagens da Store (build/appx/) a partir de build/icon.png, com System.Drawing (já vem no Windows).
# Uso (na pasta do projeto): powershell -NoProfile -ExecutionPolicy Bypass -File scripts\gerar-imagens-store.ps1 -Projeto .
# Apague antes as imagens antigas de build/appx (todo arquivo dessa pasta vai para o pacote).
param([string]$Projeto)
Add-Type -AssemblyName System.Drawing
$origem = Join-Path $Projeto 'build\icon.png'
$destino = Join-Path $Projeto 'build\appx'
New-Item -ItemType Directory -Force $destino | Out-Null
$icone = [System.Drawing.Image]::FromFile($origem)

function Gravar-Imagem([string]$nome, [int]$largura, [int]$altura, [double]$fracao) {
  $bmp = New-Object System.Drawing.Bitmap($largura, $altura, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $lado = [int][Math]::Round([Math]::Min($largura, $altura) * $fracao)
  $x = [int][Math]::Floor(($largura - $lado) / 2)
  $y = [int][Math]::Floor(($altura - $lado) / 2)
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY) # sem borda clara no redimensionamento
  $g.DrawImage($icone, (New-Object System.Drawing.Rectangle($x, $y, $lado, $lado)), 0, 0, $icone.Width, $icone.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  $g.Dispose()
  $bmp.Save((Join-Path $destino $nome), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$escalas = @(100, 125, 150, 200, 400)
foreach ($e in $escalas) {
  $f = $e / 100
  Gravar-Imagem "StoreLogo.scale-$e.png" ([Math]::Round(50 * $f, [MidpointRounding]::AwayFromZero)) ([Math]::Round(50 * $f, [MidpointRounding]::AwayFromZero)) 1.0
  Gravar-Imagem "Square44x44Logo.scale-$e.png" ([Math]::Round(44 * $f, [MidpointRounding]::AwayFromZero)) ([Math]::Round(44 * $f, [MidpointRounding]::AwayFromZero)) 1.0
  Gravar-Imagem "Square150x150Logo.scale-$e.png" ([Math]::Round(150 * $f, [MidpointRounding]::AwayFromZero)) ([Math]::Round(150 * $f, [MidpointRounding]::AwayFromZero)) 0.66
  Gravar-Imagem "Wide310x150Logo.scale-$e.png" ([Math]::Round(310 * $f, [MidpointRounding]::AwayFromZero)) ([Math]::Round(150 * $f, [MidpointRounding]::AwayFromZero)) 0.66
}
# ícone da barra de tarefas, do Menu Iniciar e do Explorador (tamanhos exatos, com e sem "placa")
foreach ($t in @(16, 24, 32, 48, 256)) {
  Gravar-Imagem "Square44x44Logo.targetsize-$t.png" $t $t 1.0
  Gravar-Imagem "Square44x44Logo.targetsize-${t}_altform-unplated.png" $t $t 1.0
}
$icone.Dispose()
Get-ChildItem $destino | ForEach-Object { $i = [System.Drawing.Image]::FromFile($_.FullName); '{0,-52} {1}x{2}' -f $_.Name, $i.Width, $i.Height; $i.Dispose() }

