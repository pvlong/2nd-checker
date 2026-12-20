# 2ndcheck.app — Windows Deep Check Script (Read-only, Run as Administrator recommended for full hardware/hosts/SMART checks)
# Homepage: https://2ndcheck.app
# Usage: Right-click -> Run with PowerShell, or run: powershell -ExecutionPolicy Bypass -File .\2nd-checker-windows.ps1

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "SilentlyContinue"

function Sanitize-Placeholder {
    param([string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value)) { return "" }
    $trimmed = $Value.Trim()
    $lower = $trimmed.ToLowerInvariant()
    $blocked = @(
        "unknown", "n/a", "na", "none", "not supported", "unsupported",
        "not available", "not specified", "to be filled by o.e.m.",
        "default string", "system serial number", "system manufacturer",
        "system product name", "system version", "discharging", "charging", "-", "--", "null"
    )
    if ($blocked -contains $lower) { return "" }
    return $trimmed
}

$csProduct = Get-CimInstance -ClassName Win32_ComputerSystemProduct | Select-Object -First 1
$cs = Get-CimInstance -ClassName Win32_ComputerSystem | Select-Object -First 1
$cpu = Get-CimInstance -ClassName Win32_Processor | Select-Object -First 1
$os = Get-CimInstance -ClassName Win32_OperatingSystem | Select-Object -First 1
$gpu = Get-CimInstance -ClassName Win32_VideoController | Select-Object -First 1

$vendor = Sanitize-Placeholder $csProduct.Vendor
if (-not $vendor) { $vendor = Sanitize-Placeholder $cs.Manufacturer }
$modelPart = Sanitize-Placeholder $csProduct.Name
if (-not $modelPart) { $modelPart = Sanitize-Placeholder $cs.Model }

if ($vendor -and $modelPart) {
    if ($modelPart.StartsWith($vendor, [System.StringComparison]::OrdinalIgnoreCase)) {
        $modelName = $modelPart
    } else {
        $modelName = "$vendor $modelPart"
    }
} elseif ($modelPart) {
    $modelName = $modelPart
} elseif ($vendor) {
    $modelName = $vendor
} else {
    $modelName = "Windows PC"
}

$serialNumber = Sanitize-Placeholder $csProduct.IdentifyingNumber
$chipOrCpu = Sanitize-Placeholder $cpu.Name
$gpuRenderer = Sanitize-Placeholder $gpu.Name

$ramRaw = ""
if ($cs -and $cs.TotalPhysicalMemory -gt 0) {
    $ramGb = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
    if ($ramGb -eq [math]::Floor($ramGb)) {
        $ramRaw = "$([int]$ramGb) GB"
    } else {
        $ramRaw = "$ramGb GB"
    }
}

$osVersion = ""
if ($os -and $os.Caption) {
    $osCap = $os.Caption.Trim()
    if ($os.Version) {
        $osVersion = "$osCap ($($os.Version.Trim()))"
    } else {
        $osVersion = $osCap
    }
}

$logicalCores = $null
if ($cs -and $cs.NumberOfLogicalProcessors -gt 0) {
    $logicalCores = [int]$cs.NumberOfLogicalProcessors
} elseif ($cpu -and $cpu.NumberOfLogicalProcessors -gt 0) {
    $logicalCores = [int]$cpu.NumberOfLogicalProcessors
}

$deviceObj = [ordered]@{
    modelName    = $modelName
    serialNumber = $serialNumber
    chipOrCpu    = $chipOrCpu
    ramRaw       = $ramRaw
    osVersion    = $osVersion
}
if ($gpuRenderer) { $deviceObj["gpuRenderer"] = $gpuRenderer }
if ($null -ne $logicalCores) { $deviceObj["logicalCores"] = $logicalCores }

# Read-only MDM / Workplace enrollment check via dsregcmd + hosts file inspection
$mdmEnrolled = $null
if (Get-Command dsregcmd -ErrorAction SilentlyContinue) {
    $dsregOut = (& dsregcmd /status 2>$null) -join "`n"
    if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($dsregOut)) {
        if ($dsregOut -match '(?im)^[ \t]*MDMUrl[ \t]*:[ \t]*\S+' -or $dsregOut -match '(?im)^[ \t]*EnterpriseJoined[ \t]*:[ \t]*YES\b') {
            $mdmEnrolled = $true
        } elseif ($dsregOut -match '(?im)^[ \t]*EnterpriseJoined[ \t]*:[ \t]*NO\b') {
            $mdmEnrolled = $false
        }
    }
}

$hostsPath = if ($env:CHECKER_HOSTS_FILE) {
    $env:CHECKER_HOSTS_FILE
} elseif ($env:SystemRoot) {
    Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
} else {
    'C:\Windows\System32\drivers\etc\hosts'
}

$hostsChecked = $false
$hostsStatus = "unreadable"
$hostsAppleBlocked = $false
$blockedList = New-Object System.Collections.Generic.List[string]
$suspiciousList = New-Object System.Collections.Generic.List[string]

$standardLoopbackAllow = @(
    "localhost", "localhost.localdomain", "localhost4", "localhost4.localdomain4",
    "localhost6", "localhost6.localdomain6", "broadcasthost", "ip6-localhost",
    "ip6-loopback", "ip6-localnet", "ip6-mcastprefix", "ip6-allnodes",
    "ip6-allrouters", "ip6-allhosts"
)

$localHostAllow = New-Object System.Collections.Generic.HashSet[string] ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($candidate in @($env:COMPUTERNAME, ([System.Net.Dns]::GetHostName()))) {
    if (-not [string]::IsNullOrWhiteSpace($candidate)) {
        $trimmedHost = $candidate.Trim().ToLowerInvariant()
        [void]$localHostAllow.Add($trimmedHost)
        [void]$localHostAllow.Add("$trimmedHost.localdomain")
        $shortHost = ($trimmedHost -split '\.')[0]
        if (-not [string]::IsNullOrWhiteSpace($shortHost)) {
            [void]$localHostAllow.Add($shortHost)
            [void]$localHostAllow.Add("$shortHost.localdomain")
        }
    }
}

$winMdmDomains = @(
    "enrollment.manage.microsoft.com",
    "enterpriseenrollment.manage.microsoft.com",
    "enterpriseregistration.windows.net",
    "ztd.dds.microsoft.com",
    "cs.dds.microsoft.com",
    "login.microsoftonline.com",
    "mdm.microsoft.com",
    "activation.sls.microsoft.com"
)
$appleMdmDomains = @(
    "albert.apple.com",
    "iprofiles.apple.com",
    "mdmenrollment.apple.com",
    "deviceenrollment.apple.com",
    "gdmf.apple.com",
    "acmd.apple.com",
    "axm-app.apple.com"
)
$sinkholeIps = @("0.0.0.0", "127.0.0.1", "::1", "::", "127.0.1.1")
$localAliasIps = @("127.0.1.1", "127.0.0.1", "::1")

try {
    if (Test-Path -LiteralPath $hostsPath -PathType Leaf) {
        $hostsLines = Get-Content -LiteralPath $hostsPath -ErrorAction Stop
        $hostsChecked = $true
        foreach ($rawLine in $hostsLines) {
            if ($null -eq $rawLine) { continue }
            $cleanLine = ($rawLine -replace '#.*$', '').Trim()
            if ([string]::IsNullOrWhiteSpace($cleanLine)) { continue }
            $tokens = $cleanLine -split '\s+'
            if ($tokens.Count -lt 2) { continue }
            $ip = $tokens[0]
            $isSinkhole = $sinkholeIps -contains $ip
            $isLocalIp = $localAliasIps -contains $ip
            for ($idx = 1; $idx -lt $tokens.Count; $idx++) {
                $hostToken = $tokens[$idx].Trim().ToLowerInvariant()
                if ([string]::IsNullOrWhiteSpace($hostToken)) { continue }
                if ($appleMdmDomains -contains $hostToken) {
                    $hostsAppleBlocked = $true
                    if (-not ($blockedList.Contains($hostToken))) {
                        $blockedList.Add($hostToken)
                    }
                } elseif ($winMdmDomains -contains $hostToken) {
                    if (-not ($blockedList.Contains($hostToken))) {
                        $blockedList.Add($hostToken)
                    }
                }
                if ($isSinkhole) {
                    if ($standardLoopbackAllow -contains $hostToken) { continue }
                    if ($isLocalIp -and $localHostAllow.Contains($hostToken)) { continue }
                    if (-not ($suspiciousList.Contains($hostToken))) {
                        $suspiciousList.Add($hostToken)
                    }
                }
            }
        }
        if ($suspiciousList.Count -gt 0 -or $blockedList.Count -gt 0) {
            $hostsStatus = "suspicious"
        } else {
            $hostsStatus = "clean"
        }
    }
} catch {
    $hostsChecked = $false
    $hostsStatus = "unreadable"
    $hostsAppleBlocked = $false
    $blockedList.Clear()
    $suspiciousList.Clear()
}

$securityObj = [ordered]@{
    depEnrolled            = $null
    mdmEnrolled            = $mdmEnrolled
    hostsAppleBlocked      = $hostsAppleBlocked
    blockedDomains         = @($blockedList.ToArray())
    hostsChecked           = $hostsChecked
    hostsStatus            = $hostsStatus
    suspiciousHostsEntries = @($suspiciousList.ToArray())
    sipEnabled             = $null
}

# Battery check (never substitute EstimatedChargeRemaining for maxCapacityPct)
$bat = Get-CimInstance -ClassName Win32_Battery | Select-Object -First 1
$batteryObj = $null
if ($bat) {
    $batStatic = Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData | Select-Object -First 1
    $batFull = Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1
    $batCycle = Get-CimInstance -Namespace root\wmi -ClassName BatteryCycleCount | Select-Object -First 1

    $designCapRaw = if ($batStatic -and $batStatic.DesignedCapacity -gt 0) { [double]$batStatic.DesignedCapacity } else { $null }
    $fullCapRaw = if ($batFull -and $batFull.FullChargedCapacity -gt 0) { [double]$batFull.FullChargedCapacity } else { $null }

    $maxCapacityPct = $null
    if ($null -ne $designCapRaw -and $null -ne $fullCapRaw -and $designCapRaw -gt 0) {
        $maxCapacityPct = [int][math]::Round(($fullCapRaw / $designCapRaw) * 100)
    }

    $designMah = $null
    $maxMah = $null
    if ($batStatic -and $batStatic.DesignedVoltage -gt 0) {
        $voltageMv = [double]$batStatic.DesignedVoltage
        if ($null -ne $designCapRaw) { $designMah = [int][math]::Round(($designCapRaw * 1000) / $voltageMv) }
        if ($null -ne $fullCapRaw) { $maxMah = [int][math]::Round(($fullCapRaw * 1000) / $voltageMv) }
    }

    $cycleCount = $null
    if ($batCycle -and $null -ne $batCycle.CycleCount -and [int]$batCycle.CycleCount -ge 0) {
        $cycleCount = [int]$batCycle.CycleCount
    }

    $batCond = ""
    if ($bat.Status) {
        switch ($bat.Status.Trim().ToLowerInvariant()) {
            "ok"       { $batCond = "Normal" }
            "degraded" { $batCond = "Degraded" }
            "error"    { $batCond = "Error" }
            default    { $batCond = "" }
        }
    }

    $isCharging = $false
    if ($bat.BatteryStatus -in @(6, 7, 8, 9)) {
        $isCharging = $true
    }

    $batteryObj = [ordered]@{
        cycleCount        = $cycleCount
        maxCapacityPct    = $maxCapacityPct
        designCapacityMah = $designMah
        maxCapacityMah    = $maxMah
        condition         = $batCond
        isCharging        = $isCharging
        chargerWatts      = $null
    }
}

# Storage check
$mediaName = ""
$capacityRaw = ""
$smartStatus = ""

$physDisk = Get-PhysicalDisk | Select-Object -First 1
if ($physDisk) {
    $mediaName = Sanitize-Placeholder $physDisk.FriendlyName
    if ($physDisk.Size -gt 0) {
        if ($physDisk.Size -ge 1TB) {
            $capacityRaw = "{0:N2} TB" -f ($physDisk.Size / 1TB)
        } else {
            $capacityRaw = "{0:N1} GB" -f ($physDisk.Size / 1GB)
        }
    }
    if ($physDisk.HealthStatus) {
        switch ($physDisk.HealthStatus.ToString().Trim().ToLowerInvariant()) {
            "healthy"   { $smartStatus = "Healthy" }
            "warning"   { $smartStatus = "Warning" }
            "unhealthy" { $smartStatus = "Unhealthy" }
            default     { $smartStatus = "" }
        }
    }
} else {
    $diskDrive = Get-CimInstance -ClassName Win32_DiskDrive | Select-Object -First 1
    if ($diskDrive) {
        $mediaName = Sanitize-Placeholder $diskDrive.Model
        if ($diskDrive.Size -gt 0) {
            if ($diskDrive.Size -ge 1TB) {
                $capacityRaw = "{0:N2} TB" -f ($diskDrive.Size / 1TB)
            } else {
                $capacityRaw = "{0:N1} GB" -f ($diskDrive.Size / 1GB)
            }
        }
    }
}

$payload = [ordered]@{
    schemaVersion = "1.0"
    source        = "windows-script"
    platform      = "windows"
    collectedAt   = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    device        = $deviceObj
}
if ($null -ne $securityObj) { $payload["security"] = $securityObj }
if ($null -ne $batteryObj) { $payload["battery"] = $batteryObj }
$payload["storage"] = [ordered]@{
    mediaName   = $mediaName
    capacityRaw = $capacityRaw
    smartStatus = $smartStatus
}

$json = $payload | ConvertTo-Json -Depth 6
Write-Output $json

try {
    $json | Set-Clipboard
    Write-Host "`n[2ndcheck.app] Results copied to clipboard. Paste them into the Web UI." -ForegroundColor Green
} catch {
    Write-Host "`n[2ndcheck.app] Copy the JSON above and paste it into the Web UI." -ForegroundColor Yellow
}
