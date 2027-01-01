// Kâmile Link Bridge - Windows installer launcher.
// It downloads the published MCPB and asks Claude Desktop to open it.
package main

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const bundleURL = "https://github.com/ali-el-hanefi/kamile-link/raw/refs/heads/main/kamile.mcpb"

var user32 = syscall.NewLazyDLL("user32.dll")
var messageBox = user32.NewProc("MessageBoxW")

func msg(title, body string, flags uintptr) int {
	t, _ := syscall.UTF16PtrFromString(title)
	b, _ := syscall.UTF16PtrFromString(body)
	r, _, _ := messageBox.Call(0, uintptr(unsafe.Pointer(b)), uintptr(unsafe.Pointer(t)), flags)
	return int(r)
}

func fail(err error) {
	msg("Kâmile Link Kurulumu", "Kurulum başlatılamadı.\n\n"+err.Error()+"\n\nDestek: https://github.com/ali-el-hanefi/kamile-link/issues", 0x10)
}

func download(dst string) error {
	client := &http.Client{Timeout: 90 * time.Second}
	req, err := http.NewRequest("GET", bundleURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Kamile-Link-Bridge/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("İndirme sunucusu HTTP %d yanıtı verdi", resp.StatusCode)
	}
	if contentType := strings.ToLower(resp.Header.Get("Content-Type")); strings.Contains(contentType, "text/html") {
		return fmt.Errorf("Sunucu eklenti yerine web sayfası döndürdü")
	}

	file, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer file.Close()

	n, err := io.Copy(file, resp.Body)
	if err != nil {
		return err
	}
	if n < 1024 {
		return fmt.Errorf("İndirilen eklenti dosyası beklenenden küçük (%d bayt)", n)
	}
	return nil
}

func findClaude() (string, error) {
	// First try the executable path of a running Claude Desktop process.
	ps := `Get-Process -Name Claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -and (Split-Path $_.Path -Leaf) -match '^Claude\.exe$' } | Select-Object -First 1 -ExpandProperty Path`
	if out, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps).Output(); err == nil {
		if path := strings.TrimSpace(string(out)); path != "" {
			return path, nil
		}
	}

	// MSIX installation.
	ps = `$p=Get-AppxPackage -Name '*Claude*' | Select-Object -First 1; if($p){$c=@((Join-Path $p.InstallLocation 'app\Claude.exe'),(Join-Path $p.InstallLocation 'Claude.exe')); foreach($x in $c){if(Test-Path $x){$x;break}}}`
	if out, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps).Output(); err == nil {
		if path := strings.TrimSpace(string(out)); path != "" {
			return path, nil
		}
	}

	// Per-user and machine-wide classic installers.
	local := os.Getenv("LOCALAPPDATA")
	programFiles := os.Getenv("ProgramFiles")
	programFilesX86 := os.Getenv("ProgramFiles(x86)")
	candidates := []string{
		filepath.Join(local, "Programs", "Claude", "Claude.exe"),
		filepath.Join(local, "Claude", "Claude.exe"),
		filepath.Join(programFiles, "Claude", "Claude.exe"),
		filepath.Join(programFilesX86, "Claude", "Claude.exe"),
	}
	for _, path := range candidates {
		if _, err := os.Stat(path); err == nil {
			return path, nil
		}
	}
	return "", fmt.Errorf("Claude Desktop bulunamadı. Önce https://claude.com/download adresinden Claude Desktop'ı kurup bir kez açın.")
}

func main() {
	dir := filepath.Join(os.Getenv("LOCALAPPDATA"), "KamileLinkBridge")
	if err := os.MkdirAll(dir, 0700); err != nil {
		fail(err)
		return
	}

	bundle := filepath.Join(dir, "kamile.mcpb")
	if err := download(bundle); err != nil {
		fail(fmt.Errorf("Kâmile Link paketi indirilemedi: %w", err))
		return
	}

	claude, err := findClaude()
	if err != nil {
		fail(err)
		return
	}

	// Passing the MCPB path as an argument bypasses reliance on file association.
	cmd := exec.Command(claude, bundle)
	if err := cmd.Start(); err != nil {
		fail(fmt.Errorf("Claude Desktop başlatılamadı: %w", err))
		return
	}

	msg("Kâmile Link", "Kâmile Link paketi Claude Desktop'a gönderildi.\n\nClaude'da açılan pencerede Yükle / Install adımını tamamlayın.\n\nNot: Bu araç Claude'un kurulum penceresini açar; Anthropic'in onay ekranını sizin yerinize geçmez.", 0x40)
}
