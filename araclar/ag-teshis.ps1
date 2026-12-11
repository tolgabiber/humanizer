# ag-teshis.ps1 - Ağ yavaşlığı teşhisi (SADECE OKUR, hiçbir ayarı değiştirmez)
# Çalıştırma: PowerShell'i aç, bu dosyanın olduğu klasöre geç ve:
#   powershell -ExecutionPolicy Bypass -File .\ag-teshis.ps1
# Çıktı ekrana ve Masaüstü\ag-teshis-sonuc.txt dosyasına yazılır.
# Hız testi Cloudflare'den ~100 MB indirir ve ~25 MB yükler.

$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$out = Join-Path ([Environment]::GetFolderPath('Desktop')) 'ag-teshis-sonuc.txt'
Start-Transcript -Path $out -Force | Out-Null

function Baslik($t) { Write-Output ""; Write-Output ("=" * 70); Write-Output "== $t"; Write-Output ("=" * 70) }

# ---------------------------------------------------------------- 0. Sistem
Baslik "0. ISLETIM SISTEMI"
$os = Get-CimInstance Win32_OperatingSystem
"{0} {1} (build {2}), {3}" -f $os.Caption, $os.Version, $os.BuildNumber, $os.OSArchitecture
"Bilgisayar: $env:COMPUTERNAME   Tarih: $(Get-Date -Format 'yyyy-MM-dd HH:mm')"

Baslik "0b. AG ADAPTORLERI"
Get-NetAdapter | Where-Object Status -eq 'Up' | Format-Table Name, InterfaceDescription, LinkSpeed, MediaType -AutoSize | Out-String -Width 200

# ---------------------------------------------------------------- 1. Hiz testi
Baslik "1. HIZ TESTI"
$gw = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1).NextHop
"Varsayilan ag gecidi (router): $gw"

function Ping-Ozet($hedef, $adet = 20) {
    $r = Test-Connection -ComputerName $hedef -Count $adet -ErrorAction SilentlyContinue
    if (-not $r) { return "$hedef : yanit yok" }
    $ms = $r | ForEach-Object { if ($_.PSObject.Properties['Latency']) { $_.Latency } else { $_.ResponseTime } }
    $ort = ($ms | Measure-Object -Average).Average
    $min = ($ms | Measure-Object -Minimum).Minimum
    $max = ($ms | Measure-Object -Maximum).Maximum
    $jit = if ($ms.Count -gt 1) { ($(for ($i = 1; $i -lt $ms.Count; $i++) { [math]::Abs($ms[$i] - $ms[$i - 1]) }) | Measure-Object -Average).Average } else { 0 }
    $kayip = [math]::Round(100 * (1 - $r.Count / $adet), 1)
    "{0,-16} ort {1,6:N1} ms  min {2,4} ms  max {3,5} ms  jitter {4,5:N1} ms  kayip %{5}" -f $hedef, $ort, $min, $max, $jit, $kayip
}
"--- Gecikme (20 ping): router = ev ici Wi-Fi, 1.1.1.1/8.8.8.8 = internet ---"
if ($gw) { Ping-Ozet $gw }
Ping-Ozet '1.1.1.1'
Ping-Ozet '8.8.8.8'

"--- DNS cozumleme suresi ---"
foreach ($ad in 'google.com', 'youtube.com', 'instagram.com') {
    $t = Measure-Command { Resolve-DnsName $ad -DnsOnly -ErrorAction SilentlyContinue | Out-Null }
    "{0,-15} {1,6:N0} ms" -f $ad, $t.TotalMilliseconds
}
"DNS sunuculari:"
Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object ServerAddresses | Format-Table InterfaceAlias, ServerAddresses -AutoSize | Out-String -Width 200

Add-Type -AssemblyName System.Net.Http
$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromSeconds(120)

"--- Indirme (100 MB) ---"
try {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $bytes = $http.GetByteArrayAsync('https://speed.cloudflare.com/__down?bytes=100000000').Result
    $sw.Stop()
    "Indirme: {0:N1} Mbps  ({1:N0} MB, {2:N1} sn)" -f (($bytes.Length * 8 / 1e6) / $sw.Elapsed.TotalSeconds), ($bytes.Length / 1e6), $sw.Elapsed.TotalSeconds
} catch { "Indirme testi basarisiz: $($_.Exception.Message)" }

"--- Yukleme (25 MB) ---"
try {
    $veri = New-Object byte[] 25000000
    $icerik = New-Object System.Net.Http.ByteArrayContent(, $veri)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $null = $http.PostAsync('https://speed.cloudflare.com/__up', $icerik).Result
    $sw.Stop()
    "Yukleme: {0:N1} Mbps  ({1:N1} sn)" -f ((25e6 * 8 / 1e6) / $sw.Elapsed.TotalSeconds), $sw.Elapsed.TotalSeconds
} catch { "Yukleme testi basarisiz: $($_.Exception.Message)" }

# ---------------------------------------------------------------- 2. Interneti yiyenler
Baslik "2. AG KULLANAN ISLEMLER"
"--- Aktif TCP baglantisi en cok olan islemler ---"
Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue |
    Where-Object { $_.RemoteAddress -notmatch '^(127\.|::1)' } |
    Group-Object OwningProcess | Sort-Object Count -Descending | Select-Object -First 15 |
    ForEach-Object {
        $p = Get-Process -Id $_.Name -ErrorAction SilentlyContinue
        "{0,4} baglanti  PID {1,-6} {2}" -f $_.Count, $_.Name, $(if ($p) { $p.ProcessName } else { '?' })
    }

"--- 10 sn boyunca en cok veri aktaran islemler (disk+ag G/C, yaklasik) ---"
try {
    $s = (Get-Counter '\Process(*)\IO Other Bytes/sec', '\Process(*)\IO Data Bytes/sec' -SampleInterval 5 -MaxSamples 2 -ErrorAction Stop).CounterSamples
    $s | Where-Object { $_.InstanceName -notin '_total', 'idle' } | Group-Object InstanceName |
        ForEach-Object { [pscustomobject]@{ Islem = $_.Name; KBs = [math]::Round((($_.Group | Measure-Object CookedValue -Sum).Sum / 2) / 1KB, 0) } } |
        Sort-Object KBs -Descending | Select-Object -First 15 | Format-Table -AutoSize | Out-String -Width 200
} catch { "Sayac okunamadi: $($_.Exception.Message)" }

"--- Ag arayuzu anlik trafik (5 sn) ---"
try {
    (Get-Counter '\Network Interface(*)\Bytes Received/sec', '\Network Interface(*)\Bytes Sent/sec' -SampleInterval 5 -MaxSamples 1).CounterSamples |
        Where-Object CookedValue -gt 0 | ForEach-Object { "{0,-70} {1,10:N0} KB/s" -f $_.Path, ($_.CookedValue / 1KB) }
} catch { "Sayac okunamadi" }

"--- Bilinen yedekleme / senkron / guncelleme islemleri (calisiyorsa) ---"
$supheli = 'OneDrive', 'Dropbox', 'GoogleDriveFS', 'googledrivesync', 'iCloudDrive', 'iCloudServices', 'MEGAsync', 'pCloud',
           'Backblaze', 'bztransmit', 'CrashPlan', 'Acronis', 'steam', 'steamwebhelper', 'EpicGamesLauncher', 'Battle.net',
           'EADesktop', 'upc', 'qbittorrent', 'utorrent', 'BitTorrent', 'Teams', 'ms-teams', 'Zoom', 'Spotify',
           'AdobeUpdateService', 'Creative Cloud', 'GoogleUpdate', 'MicrosoftEdgeUpdate', 'msedgeupdate', 'TiWorker',
           'MoUsoCoreWorker', 'wuauclt', 'Nvidia Share', 'NVDisplay.Container'
Get-Process -ErrorAction SilentlyContinue | Where-Object { $n = $_.ProcessName; $supheli | Where-Object { $n -like "*$_*" } } |
    Select-Object ProcessName, Id, @{n = 'CPU_sn'; e = { [math]::Round($_.CPU, 0) } } | Sort-Object ProcessName -Unique |
    Format-Table -AutoSize | Out-String -Width 200

"--- Windows Update / BITS / Teslim Iyilestirme servisleri ---"
Get-Service wuauserv, BITS, DoSvc, UsoSvc -ErrorAction SilentlyContinue | Format-Table Name, Status, DisplayName -AutoSize | Out-String -Width 200
"BITS aktarimlari (bu kullanici):"
Get-BitsTransfer -ErrorAction SilentlyContinue | Format-Table DisplayName, JobState, BytesTransferred, BytesTotal -AutoSize | Out-String -Width 200
try { Get-DeliveryOptimizationStatus -ErrorAction Stop | Format-Table FileId, Status, BytesFromHttp, BytesFromPeers -AutoSize | Out-String -Width 200 } catch { "Teslim Iyilestirme durumu okunamadi (yonetici gerekebilir)" }

# ---------------------------------------------------------------- 3. Baglanti
Baslik "3. WI-FI BAGLANTISI (bant, kanal, sinyal)"
netsh wlan show interfaces
"--- Surucu yetenekleri (desteklenen bantlar/standartlar) ---"
netsh wlan show drivers | Select-String -Pattern 'Radyo|Radio|Bant|Band|802\.11|Surucu|Driver|Sürücü'

# ---------------------------------------------------------------- 4. Cevre aglar
Baslik "4. CEVREDEKI WI-FI AGLARI (kanal cakismasi icin)"
"Not: Windows 11'de bu liste bos gelirse Ayarlar > Gizlilik > Konum'dan konum erisimi kapali olabilir (degistirme, sadece soyle)."
netsh wlan show networks mode=bssid

Stop-Transcript | Out-Null
Write-Host ""
Write-Host "Bitti. Sonuc dosyasi: $out" -ForegroundColor Green
Write-Host "Bu dosyanin icerigini Claude'a yapistir." -ForegroundColor Green
