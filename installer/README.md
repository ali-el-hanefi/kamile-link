# Kâmile Link kurulum yardımcıları

## Windows (kullanıcı tarafından doğrulandı)

GitHub Actions, `installer/windows/main.go` dosyasından Windows x64 için `KamileLinkSetup.exe` üretir. Araç:

1. Depodaki güncel `kamile.mcpb` paketini indirir.
2. Claude Desktop kurulumunu (çalışan süreç, MSIX veya yaygın klasik kurulum yolları) bulur.
3. MCPB dosya yolunu Claude Desktop'a argüman olarak verir.

Claude'un kendi **Install / Yükle** onayı kullanıcı tarafından tamamlanmalıdır. Araç Anthropic'in onayını atlatmaz.

## macOS (deneysel, doğrulanmadı)

`macos/install-macos.command`, `kamile-mac.mcpb` paketini indirip Claude Desktop ile açmayı dener. Gerçek bir macOS cihazında henüz test edilmediği için kararlı/çalıştığı doğrulanmış kurulum yöntemi olarak sunulmaz.

## Sınırlar

- Windows yardımcı programı Windows x64 içindir.
- İndirilen MCPB, `main` dalındaki mevcut pakettir; sürüm sabitleme ve SHA-256 doğrulaması henüz eklenmemiştir.
- Bu yardımcılar yalnızca Claude'un yerel kurulum akışını açar. Eklentinin başarıyla kurulduğunu otomatik olarak doğrulamaz.
- Windows binary'si GitHub Actions tarafından üretilir; kaynak kodu depoda tutulur.
