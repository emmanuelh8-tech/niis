# NIIS Field: the signed Android release for Google Play.
#
#   .\release.ps1                      build and sign the app (the first time, it also makes the upload key)
#   .\release.ps1 -Version 1.0.1       raise the version, then build and sign (every later upload needs a higher version)
#   .\release.ps1 -PlayFingerprint XX  add Google Play's app signing fingerprint to the website's app link file, no build
#
# The script asks for the key password itself and keeps it only while it runs. Nobody else types it.
# It writes:
#   deliverables\NIIS-Field-Play-Store\NIIS-Field-<version>.aab   upload this one to Google Play
#   deliverables\NIIS-Field-Play-Store\NIIS-Field-<version>.apk   install this one on a tablet by hand, for testing
#   public\.well-known\assetlinks.json                             the website's proof that the app belongs to it
#   public\download\NIIS-Field.apk and niis-field.json             the download on www.niiplr.org/field/install.html
param(
  [string]$Version,
  [string]$PlayFingerprint
)
$ErrorActionPreference = 'Stop'

$Tools = 'C:\Users\emman\dev\android-tools'
$Jdk = Join-Path $Tools 'jdk-17.0.21.1+2'
$Sdk = Join-Path $Tools 'sdk'
$Bw = Join-Path $Tools 'bw\node_modules\@bubblewrap\cli\bin\bubblewrap.js'
$ApkSigner = Join-Path $Sdk 'build-tools\36.1.0\apksigner.bat'
$KeyDir = 'C:\Users\emman\dev\niis-android-keys'
$Key = Join-Path $KeyDir 'niis-field-upload.jks'
$Alias = 'niis-field'
$Repo = Split-Path $PSScriptRoot -Parent
$Out = Join-Path $Repo 'deliverables\NIIS-Field-Play-Store'
$WellKnown = Join-Path $Repo 'public\.well-known'

$env:JAVA_HOME = $Jdk
$env:ANDROID_HOME = $Sdk
# gradlew.bat sits in this folder; putting it on the PATH lets it run even where Windows will not run programs from the current folder
$env:Path = "$PSScriptRoot;$Jdk\bin;$env:Path"
Set-Location $PSScriptRoot

function Invoke-Step([string]$What, [scriptblock]$Run) {
  Write-Host ''
  Write-Host "== $What" -ForegroundColor Cyan
  & $Run
  if ($LASTEXITCODE) { throw "$What failed (exit code $LASTEXITCODE)." }
}

function Read-Secret([string]$Prompt) {
  $s = Read-Host -AsSecureString $Prompt
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

# Regenerates the Android project from twa-manifest.json. Gradle's background helper keeps build files open
# after a build, so it is stopped first, or the regeneration cannot replace them.
function Update-Project {
  Invoke-Step 'Stop the Gradle helper' { & (Join-Path $PSScriptRoot 'gradlew.bat') --stop }
  Invoke-Step 'Refresh the Android project' { & node $Bw update --skipVersionUpgrade }
}

function Add-Fingerprint([string]$Fp, [string]$Name) {
  $Fp = $Fp.Trim().ToUpper()
  if ($Fp -notmatch '^([0-9A-F]{2}:){31}[0-9A-F]{2}$') { throw "That is not a SHA-256 fingerprint: $Fp" }
  $known = & node -e "console.log(require('./twa-manifest.json').fingerprints.map(f => f.value).join(' '))"
  if (($known -split ' ') -contains $Fp) {
    Write-Host "$Name fingerprint is already listed."
  } else {
    Invoke-Step "Add the $Name fingerprint" { & node $Bw fingerprint add $Fp --name $Name }
    # keep the project in step with twa-manifest.json, so the next build does not stop to ask
    Update-Project
  }
  Invoke-Step 'Write the app link file' { & node $Bw fingerprint generateAssetLinks }
  New-Item -ItemType Directory -Force $WellKnown | Out-Null
  Copy-Item (Join-Path $PSScriptRoot 'assetlinks.json') (Join-Path $WellKnown 'assetlinks.json') -Force
  Write-Host "Copied to public\.well-known\assetlinks.json. It goes live with the next push of the website." -ForegroundColor Green
}

try {
  # Only add Google Play's fingerprint, after the first upload (Play Console > Test and release > App integrity)
  if ($PlayFingerprint) {
    Add-Fingerprint $PlayFingerprint 'Google Play app signing'
    return
  }

  if ($Version) {
    if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Write the version as three numbers, for example 1.0.1' }
    Invoke-Step "Raise the version to $Version" {
      & node -e "const fs=require('fs'),m=JSON.parse(fs.readFileSync('twa-manifest.json','utf8'));delete m.appVersionName;m.appVersion=process.argv[1];m.appVersionCode=(m.appVersionCode||1)+1;fs.writeFileSync('twa-manifest.json',JSON.stringify(m,null,2)+'\n');console.log('version '+m.appVersion+', version code '+m.appVersionCode)" $Version
    }
    Update-Project
  }

  # 1. The upload key, once. It stays in C:\Users\emman\dev\niis-android-keys, outside the repository.
  $first = -not (Test-Path $Key)
  if ($first) {
    Write-Host ''
    Write-Host 'No upload key yet: making one now.' -ForegroundColor Yellow
    Write-Host 'Choose a password of at least 8 letters and numbers (no spaces or symbols), and write it down.'
    Write-Host 'Without the key and its password, NIIP cannot send updates of the app to Google Play.'
  }
  $pw = Read-Secret 'Upload key password'
  if ($pw -notmatch '^[A-Za-z0-9]{8,}$') { throw 'The password must be at least 8 letters and numbers, with no spaces or symbols.' }
  if ($first) {
    $again = Read-Secret 'The same password again'
    if ($again -ne $pw) { throw 'The two passwords are not the same. Nothing was made; run the script again.' }
  }
  # the build reads the password from here; the finally block below removes it
  $env:BUBBLEWRAP_KEYSTORE_PASSWORD = $pw
  $env:BUBBLEWRAP_KEY_PASSWORD = $pw
  $pw = $null; $again = $null

  if ($first) {
    New-Item -ItemType Directory -Force $KeyDir | Out-Null
    Invoke-Step 'Make the upload key' {
      & keytool -genkeypair -keystore $Key -storetype PKCS12 -alias $Alias -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass:env BUBBLEWRAP_KEYSTORE_PASSWORD -keypass:env BUBBLEWRAP_KEY_PASSWORD `
        -dname 'CN=NIIS Field, O=National ICT Intelligence Program, L=Monrovia, C=LR'
    }
  }

  # 2. Build and sign the APK and the App Bundle
  foreach ($f in 'app-release-signed.apk', 'app-release-bundle.aab') { if (Test-Path $f) { Remove-Item $f } }
  Invoke-Step 'Build and sign the app' { & node $Bw build --skipPwaValidation }
  foreach ($f in 'app-release-signed.apk', 'app-release-bundle.aab') { if (-not (Test-Path $f)) { throw "The build did not make $f." } }

  # 3. The key's fingerprint, read from the signed app, goes into the website's app link file
  $certs = & $ApkSigner verify --print-certs app-release-signed.apk
  if ($LASTEXITCODE) { throw 'The signed APK did not verify.' }
  $line = $certs | Where-Object { $_ -match 'Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]{64})' } | Select-Object -First 1
  if (-not $line) { throw 'Could not read the signing fingerprint from the APK.' }
  $hex = ([regex]::Match($line, '([0-9a-fA-F]{64})')).Groups[1].Value.ToUpper()
  $fp = ($hex -split '(..)' | Where-Object { $_ }) -join ':'
  Add-Fingerprint $fp 'Upload key'

  # 4. Copy the finished files to deliverables
  $ver = & node -e "console.log(require('./twa-manifest.json').appVersion)"
  New-Item -ItemType Directory -Force $Out | Out-Null
  Copy-Item 'app-release-bundle.aab' (Join-Path $Out "NIIS-Field-$ver.aab") -Force
  Copy-Item 'app-release-signed.apk' (Join-Path $Out "NIIS-Field-$ver.apk") -Force

  # 5. The website's download (www.niiplr.org/field/install.html): the APK, and its version, size and checksums
  $Dl = Join-Path $Repo 'public\download'
  New-Item -ItemType Directory -Force $Dl | Out-Null
  Copy-Item 'app-release-signed.apk' (Join-Path $Dl 'NIIS-Field.apk') -Force
  $code = & node -e "console.log(require('./twa-manifest.json').appVersionCode)"
  Invoke-Step 'Describe the download' {
    & node -e "const fs=require('fs'),c=require('crypto'),[f,out,ver,code,cert]=process.argv.slice(1),b=fs.readFileSync(f);fs.writeFileSync(out,JSON.stringify({version:ver,versionCode:+code,bytes:b.length,sha256:c.createHash('sha256').update(b).digest('hex'),cert,date:new Date().toISOString().slice(0,10)},null,2)+'\n')" (Join-Path $Dl 'NIIS-Field.apk') (Join-Path $Dl 'niis-field.json') $ver $code $fp
  }

  Write-Host ''
  Write-Host "Done: NIIS Field $ver" -ForegroundColor Green
  Write-Host "  For Google Play:   deliverables\NIIS-Field-Play-Store\NIIS-Field-$ver.aab"
  Write-Host "  For a test tablet: deliverables\NIIS-Field-Play-Store\NIIS-Field-$ver.apk"
  Write-Host "  On the website:    public\download\NIIS-Field.apk (live at www.niiplr.org/app after the next push)"
  Write-Host "  Upload key SHA-256: $fp"
  if ($first) {
    Write-Host ''
    Write-Host 'Back up the key now: copy the folder C:\Users\emman\dev\niis-android-keys to a USB stick or other safe place,' -ForegroundColor Yellow
    Write-Host 'and keep the password with it (a password manager is best). Never email it or put it in the website repository.' -ForegroundColor Yellow
  }
} finally {
  Remove-Item Env:BUBBLEWRAP_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:BUBBLEWRAP_KEY_PASSWORD -ErrorAction SilentlyContinue
  # let go of the build files, so the next run can refresh the project
  & (Join-Path $PSScriptRoot 'gradlew.bat') --stop 2>&1 | Out-Null
}
