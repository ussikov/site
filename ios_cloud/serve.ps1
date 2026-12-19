$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ip = (Get-NetIPAddress -AddressFamily IPv4 |
       Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
       Select-Object -First 1).IPAddress
$port = 8080
$url = "http://${ip}:${port}/"
$url | Out-File -LiteralPath (Join-Path $root 'LINK.txt') -Encoding utf8
Write-Output "iOS cloud client: $url"
Write-Output "Open this link in Safari on the iPhone (same Wi-Fi), then Share -> Add to Home Screen."
Set-Location $root
python (Join-Path $root 'serve.py')
