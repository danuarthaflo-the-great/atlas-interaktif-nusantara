# Atlas Interaktif Warisan & Ekosistem Nusantara

Aplikasi web multimedia interaktif berbasis HTML, CSS, JavaScript murni, Leaflet.js, dan dataset JSON terkurasi untuk mengeksplorasi warisan budaya, ekosistem, dan situs sejarah di Indonesia.

## Fitur Utama
- **Peta Geografis Interaktif:** Pin bernomor, *tooltip*, *flyTo* halus saat memilih titik, filter kategori, pencarian instan, dan tombol *Reset Peta*.
- **Panel Detail Bertab:** Memisahkan *Ringkasan & Alur Cerita*, *Media & Audio* (slot visual & audio narasi/transkrip), *Bank Soal* per lokasi, serta *Data & Sumber*.
- **Katalog Lokasi:** Tampilan daftar kartu lokasi dengan pencarian dan tombol lompat langsung ke posisi di peta.
- **Mode Tantangan Lintas Lokasi:** Sesi kuis acak dari bank soal lintas lokasi dengan penghitungan skor.
- **Tentang & Data:** Informasi metodologi kurasi data, metadata dataset, dan catatan rujukan.
- **Progres Tersimpan:** Riwayat kunjungan titik dan jawaban kuis disimpan di `localStorage`.

## Struktur Proyek
- `index.html` — Struktur *shell* aplikasi, navigasi utama, dan kontainer tiap tampilan.
- `style.css` — *Styling* tata letak responsif, kontrol peta, tab detail, katalog, dan mode tantangan.
- `app.js` — Logika peta Leaflet, pencarian, filter, perpindahan tampilan, bank soal, dan mode tantangan.
- `data/locations.json` — Konfigurasi aplikasi serta dataset lokasi, cerita, media, soal, dan metadata sumber.

## Menjalankan Secara Lokal
Jalankan menggunakan *local server* (misalnya VS Code Live Server atau `npx serve`), lalu buka alamat `http://localhost` yang muncul.