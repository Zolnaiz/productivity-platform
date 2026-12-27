<#
  Makes the key the Android app's releases are signed with, once, on the computer that builds them.

    powershell -ExecutionPolicy Bypass -File scripts\new-android-key.ps1

  Android installs an update only when it is signed with the same key as the app already on the phone. A lost key
  means every phone removes the app and starts again, and a stolen one lets somebody else sign an "update"; so it
  is kept outside the repository, in %USERPROFILE%\productivity-keys, with a copy on the NAS (docs/OPERATIONS.md
  section 7). The build finds it there by itself (mobile-flutter/android/app/build.gradle).

  Writes release.jks and key.properties, which holds its random password. Shows only the certificate's
  fingerprint, which is public: the server needs it as ANDROID_CERT_SHA256. Never replaces a key that exists.
#>
param([string]$Folder = (Join-Path $env:USERPROFILE 'productivity-keys'))
$ErrorActionPreference = 'Stop'

$keystore = Join-Path $Folder 'release.jks'
$properties = Join-Path $Folder 'key.properties'
if ((Test-Path $keystore) -or (Test-Path $properties)) {
  Write-Error "There is a key in $Folder already. Apps signed with it can only be updated with it, so it is left alone."
}

$candidates = @()
if ($env:JAVA_HOME) { $candidates += Join-Path $env:JAVA_HOME 'bin\keytool.exe' }
$candidates += Join-Path $env:ProgramFiles 'Android\Android Studio\jbr\bin\keytool.exe'
$onPath = Get-Command keytool -ErrorAction SilentlyContinue
if ($onPath) { $candidates += $onPath.Source }
$keytool = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $keytool) { Write-Error 'keytool was not found. It comes with Android Studio and with any JDK.' }

# Letters and digits only: a properties file gives some other characters a meaning.
$alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
$random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 1
$password = ''
while ($password.Length -lt 32) {
  $random.GetBytes($bytes)
  # Bytes past the last whole round of the alphabet are thrown back, so that no letter is likelier than another.
  if ($bytes[0] -lt 256 - (256 % $alphabet.Length)) { $password += $alphabet[$bytes[0] % $alphabet.Length] }
}

New-Item -ItemType Directory -Force $Folder | Out-Null
$env:PP_KEY_PASSWORD = $password
try {
  # Through the environment, since arguments show in the list of processes. keytool talks on stderr when all is well.
  $ErrorActionPreference = 'Continue'
  & $keytool -genkeypair -keystore $keystore -storetype PKCS12 -alias release -keyalg RSA -keysize 4096 -validity 10950 `
    -dname 'CN=Productivity Platform, O=MPO, C=MN' -storepass:env PP_KEY_PASSWORD -keypass:env PP_KEY_PASSWORD
  if ($LASTEXITCODE -ne 0) { throw 'keytool did not make the key.' }
  $ErrorActionPreference = 'Stop'

  $lines = "storeFile=$($keystore -replace '\\', '/')", "storePassword=$password", 'keyAlias=release', "keyPassword=$password"
  [System.IO.File]::WriteAllLines($properties, $lines)

  $fingerprint = (& $keytool -list -v -keystore $keystore -alias release -storepass:env PP_KEY_PASSWORD | Select-String 'SHA256: ([0-9A-F:]+)').Matches[0].Groups[1].Value
} finally {
  Remove-Item Env:\PP_KEY_PASSWORD
}

Write-Host "The key is in $Folder. Copy both files to the NAS now (docs/OPERATIONS.md section 7)."
Write-Host "ANDROID_CERT_SHA256=$fingerprint"
