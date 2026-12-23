# ag-raporu.ps1 - Ag yavasligi teshisi (SADECE OKUR, hicbir ayari degistirmez, router'a baglanmaz)
# Calistirma:  powershell -ExecutionPolicy Bypass -File .\ag-raporu.ps1
# Sonuc: Masaustu\ag-raporu.txt  -> icerigini Claude'a yapistir.
# Hiz testi Cloudflare'den ~50 MB indirir, ~10 MB yukler.

$ProgressPreference = 'SilentlyContinue'
$out = "$env:USERPROFILE\Desktop\ag-raporu.txt"
Start-Transcript -Path $out -Force | Out-Null

"=== 0) ISLETIM SISTEMI ==="
$os = Get-CimInstance Win32_OperatingSystem
"{0} (build {1})  Tarih: {2}" -f $os.Caption, $os.BuildNumber, (Get-Date -Format 'yyyy-MM-dd HH:mm')

$gw = (Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object RouteMetric | Select-Object -First 1).NextHop
"=== 1) AG GECIDI (router): $gw ==="

"=== 2) AKTIF BAGDASTIRICILAR VE WI-FI BAGLANTISI ==="
Get-NetAdapter | Where-Object Status -eq Up | Format-Table Name,InterfaceDescription,LinkSpeed -AutoSize | Out-String
netsh wlan show interfaces

"=== 3) ANLIK AG TRAFIGI (5 sn) ==="
(Get-Counter '\Network Interface(*)\Bytes Total/sec' -SampleInterval 5 -MaxSamples 1).CounterSamples | Where-Object CookedValue -gt 0 | Format-Table InstanceName,@{n='KB/s';e={[math]::Round($_.CookedValue/1KB,1)}} -AutoSize | Out-String

"=== 4) PING (50 adet: router = ev ici Wi-Fi, digerleri = internet) ==="
foreach ($h in @($gw,'1.1.1.1','8.8.8.8')) { "--- $h ---"; ping.exe -n 50 $h | Select-Object -Last 4 }

"=== 5) TRACERT (ilk 8 atlama) ==="
tracert.exe -d -h 8 -w 1000 1.1.1.1

"=== 6) DNS ==="
$dns = (Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object ServerAddresses | Select-Object -First 1).ServerAddresses[0]
"Mevcut DNS: $dns"
foreach ($s in @($dns,'1.1.1.1')) { foreach ($d in 'google.com','youtube.com','wikipedia.org','eksisozluk.com') {
  $t = Measure-Command { try { Resolve-DnsName $d -Server $s -DnsOnly -ErrorAction Stop | Out-Null } catch { } }
  "{0,-15} {1,-16} {2} ms" -f $s,$d,[int]$t.TotalMilliseconds } }

"=== 7) HIZ TESTI (Cloudflare) ==="
$dl = curl.exe -s -o NUL -w "%{speed_download}" "https://speed.cloudflare.com/__down?bytes=50000000"
"Indirme: {0:N1} Mbps" -f ([double]$dl*8/1e6)
$tmp = "$env:TEMP\up.bin"; [IO.File]::WriteAllBytes($tmp,(New-Object byte[] 10000000))
$ul = curl.exe -s -o NUL -w "%{speed_upload}" -X POST --data-binary "@$tmp" "https://speed.cloudflare.com/__up"
"Yukleme: {0:N1} Mbps" -f ([double]$ul*8/1e6); Remove-Item $tmp

"=== 8) BANT TUKETEBILECEK SURECLER/SERVISLER ==="
Get-Service wuauserv,BITS,DoSvc -ErrorAction SilentlyContinue | Format-Table Name,Status -AutoSize | Out-String
Get-Process | Where-Object { $_.ProcessName -match 'onedrive|dropbox|googledrive|torrent|qbittorrent|steam|epic|battle|origin|eadesktop|icloud|backup|teams|zoom|spotify|update' } | Format-Table ProcessName,Id -AutoSize | Out-String
"Baglanti sayisina gore ilk 10 surec:"
Get-NetTCPConnection -State Established | Group-Object OwningProcess | Sort-Object Count -Descending | Select-Object -First 10 | ForEach-Object { "{0,4} baglanti  {1}" -f $_.Count,(Get-Process -Id $_.Name -ErrorAction SilentlyContinue).ProcessName }

"=== 9) CEVREDEKI WI-FI AGLARI (kanal cakismasi icin) ==="
"Not: liste bossa Ayarlar > Gizlilik > Konum kapali olabilir (degistirme, sadece Claude'a soyle)."
netsh wlan show networks mode=bssid

Stop-Transcript | Out-Null
Write-Host "`nBITTI. Rapor: $out  -> icerigini Claude'a yapistir." -ForegroundColor Green
