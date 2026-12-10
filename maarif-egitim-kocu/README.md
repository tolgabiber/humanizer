# Maarif Eğitim Koçu (9. Sınıf)

Türkiye Yüzyılı Maarif Modeli (TYMM) ile uyumlu çalışan bir Claude eklentisi. Öğrenci, veli ve öğretmenler için tasarlandı.

## Özellikler

| Özellik | Skill | Komut |
|---|---|---|
| Koçluk, yönlendirme, haftalık plan | `egitim-kocu` | `/calisma-plani` |
| Konu anlatımı (ön değerlendirme → köprü kurma → açıklama → kendini dene, seviye farklılaştırma) | `konu-anlatimi` | `/konu-anlat` |
| Sınav hazırlığı (geri sayım planı, TYMM tarzı deneme, cevap ve dereceli puanlama anahtarı) | `sinav-hazirligi` | `/sinava-hazirla` |
| Eksik tespiti (tanılayıcı test, hata türü analizi, ustalık haritası, telafi planı) | `eksik-tespiti` | `/eksik-bul` |
| Fasikül hazırlama (A4 baskıya hazır HTML/PDF, 4 tür) | `fasikul-hazirlama` | `/fasikul` |

Komut kullanmak zorunlu değil. "Bana fonksiyonları anlat", "yarın fizik yazılım var" gibi doğal cümleler de ilgili skill'i devreye sokar.

## Kurulum

- **Claude (web/masaüstü):** Ayarlar → Eklentiler (Plugins/Customize) → *Yükle* → `maarif-egitim-kocu.zip`
- **Claude Code:** ZIP'i açın, ardından `claude --plugin-dir ./maarif-egitim-kocu` ile çalıştırın ya da klasörü bir marketplace'e ekleyin.

## Yapı

```
.claude-plugin/plugin.json
commands/                       5 kısayol komutu
skills/egitim-kocu/             ana koç + references/ (müfredat haritası, TYMM çerçevesi)
skills/konu-anlatimi/
skills/sinav-hazirligi/
skills/eksik-tespiti/scripts/   eksik_analizi.py (CSV → konu bazlı rapor, sadece standart kütüphane)
skills/fasikul-hazirlama/assets/fasikul-sablon.html
```

## Önemli not

`skills/egitim-kocu/references/mufredat-9.md` dosyasında tema adlarının güven düzeyi işaretlidir (✓ / ?). "?" ile işaretli derslerin tema adlarını resmi programdan (tymm.meb.gov.tr) doğrulayıp dosyayı güncellemeniz önerilir. Okulunuzun yıllık planını bu dosyaya eklerseniz koç tam olarak sizin sıranızla çalışır.
