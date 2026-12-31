#!/bin/bash
set -euo pipefail

APP=""
for candidate in "/Applications/Claude.app" "$HOME/Applications/Claude.app"; do
  if [[ -d "$candidate" ]]; then
    APP="$candidate"
    break
  fi
done

if [[ -z "$APP" ]]; then
  osascript -e 'display alert "Claude Desktop bulunamadı" message "Önce https://claude.com/download adresinden Claude Desktop uygulamasını kurup bir kez açın." as critical'
  exit 1
fi

TMP="${TMPDIR:-/tmp}/kamile-link-install"
mkdir -p "$TMP"
BUNDLE="$TMP/kamile-mac.mcpb"
URL="https://github.com/ali-el-hanefi/kamile-link/raw/refs/heads/main/kamile-mac.mcpb"

if ! curl -fL --retry 2 --connect-timeout 15 "$URL" -o "$BUNDLE"; then
  osascript -e 'display alert "Kâmile Link indirilemedi" message "İnternet bağlantınızı kontrol edin ve yeniden deneyin." as critical'
  exit 1
fi

if [[ ! -s "$BUNDLE" || $(stat -f%z "$BUNDLE") -lt 1024 ]]; then
  osascript -e 'display alert "Geçersiz eklenti dosyası" message "İndirilen dosya doğrulanamadı." as critical'
  exit 1
fi

open -a "$APP" --args "$BUNDLE"
osascript -e 'display dialog "Kâmile Link paketi Claude Desktop’a gönderildi. Claude’da açılan pencerede Install / Yükle adımını tamamlayın." buttons {"Tamam"} default button 1 with title "Kâmile Link"'
