
# Tokped Scraper Pro

**Tokped Scraper Pro** adalah Chrome Extension untuk membantu riset produk marketplace dengan mengumpulkan informasi produk dari Tokopedia dan Shopee, kemudian mengekspornya ke format Excel.

Dikembangkan oleh **NgodingCuy**.

## Features

- Scraping produk berdasarkan keyword pencarian.
- Scraping produk berdasarkan halaman toko kompetitor.
- Mendukung Tokopedia dan Shopee.
- Mengumpulkan hingga 50, 100, atau 200 produk, sesuai pilihan.
- Mengumpulkan produk yang sedang tampil di halaman.
- Auto-scroll untuk mengumpulkan lebih banyak data.
- Export data ke format Excel (.xlsx).
- Ringkasan analisis pasar dalam file Excel.
- Informasi harga rata-rata dan posisi harga relatif.

## Data yang Dikumpulkan

Informasi produk yang dapat diekspor meliputi:

| Data | Keterangan |
|---|---|
| Product Name | Nama produk |
| Listing Type | Jenis listing, jika terdeteksi |
| Price | Harga produk |
| Sold | Jumlah produk terjual |
| Estimated Revenue | Estimasi omzet berdasarkan harga × jumlah terjual |
| Rating | Rating produk |
| Store / Location | Informasi toko atau lokasi yang tersedia |
| Product URL | Link halaman produk |

**Catatan:** Estimated Revenue merupakan estimasi berdasarkan data harga dan jumlah terjual yang berhasil dibaca. Angka tersebut bukan data omzet resmi dari marketplace.

## Installation

Extension saat ini didistribusikan secara manual.

### Google Chrome

1. Download atau ekstrak folder extension.
2. Buka Google Chrome.
3. Kunjungi `chrome://extensions`.
4. Aktifkan **Developer mode**.
5. Klik **Load unpacked**.
6. Pilih folder Tokped Scraper Pro.
7. Extension akan muncul di daftar extension Chrome.

### Microsoft Edge

1. Buka `edge://extensions`.
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked**.
4. Pilih folder extension.

## How to Use

1. Buka Tokopedia atau Shopee.
2. Pastikan halaman marketplace sudah selesai dimuat.
3. Buka Tokped Scraper Pro melalui ikon extension.
4. Masukkan keyword atau gunakan mode scraping toko kompetitor.
5. Pilih jumlah produk yang ingin dikumpulkan.
6. Jalankan proses scraping.
7. Tunggu hingga proses selesai.
8. Export hasilnya ke Excel.

### Important Notes

- Untuk Shopee, pastikan akun marketplace sudah login.
- Jangan berpindah tab selama proses auto-scroll berlangsung.
- Hasil scraping bergantung pada data yang tersedia dan struktur halaman marketplace.
- Perubahan struktur halaman marketplace dapat memengaruhi proses scraping.

## Technology

- Chrome Extension Manifest V3
- HTML
- CSS
- JavaScript
- SheetJS

## License & Copyright

Copyright © 2026 NgodingCuy. All rights reserved.

Tokped Scraper Pro merupakan perangkat lunak proprietary.

Penggunaan extension hanya diperbolehkan bagi pengguna yang memperoleh lisensi resmi dari pengembang.

Dilarang melakukan:

- Menjual kembali produk tanpa izin tertulis.
- Membagikan file extension kepada pihak lain.
- Mengunggah ulang atau mendistribusikan ulang produk.
- Menghapus atau mengubah identitas hak cipta dan branding produk.
- Menggunakan, menyalin, atau memodifikasi kode untuk tujuan distribusi komersial tanpa izin tertulis.

Lihat file `LICENSE` untuk ketentuan lengkap.

## Developer

**NgodingCuy**

Official product and license information:

https://lynk.id/vynnn
