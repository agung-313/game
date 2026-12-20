# ATV Battle Arena — Panduan Singkat

Game browser 3D low-poly: hewan naik ATV, saling tembak rudal, isi peluru dengan menjawab soal di pintu gedung.
Bisa dimainkan di laptop dan HP (lewat browser, tanpa install aplikasi). **Semua yang dipakai gratis.**

## Isi folder
| File / folder | Fungsinya |
|---|---|
| `server.js` | "Wasit" game: room, kode akses, tim, rudal, kuis. Pengaturan angka game ada di bagian `CFG` (paling atas). |
| `shared/world.js` | Peta (dari gambarmu): gedung, pintu, tanjakan, tabrakan. |
| `public/index.html`, `game.js`, `models.js`, `audio.js` | Tampilan game 3D, karakter, suara. |
| `public/admin.html` | Halaman admin untuk mengatur soal. |
| `data/questions.json` | 40 soal awal. |
| `render.yaml`, `package.json` | Untuk hosting gratis di Render. |

Tidak ada library yang harus di-install. Satu-satunya yang diunduh browser adalah Three.js (library 3D) dari internet (jsDelivr), jadi pemain perlu internet.

---

## A. Coba dulu di komputermu (5 menit)
1. Pasang **Node.js** versi LTS dari https://nodejs.org (next-next-finish).
2. Windows: klik dua kali `JALANKAN-WINDOWS.bat` (Mac: `JALANKAN-MAC-LINUX.command`). Boleh ganti `ganti-password-ini` di file itu dengan password adminmu.
3. Buka browser ke **http://localhost:3000** → game muncul.
4. Untuk tes multi-pemain: buka 2-3 tab/jendela, satu membuat room, yang lain gabung dengan kode.
5. Teman di **Wi-Fi yang sama** bisa bergabung lewat `http://ALAMAT-IP-KOMPUTERMU:3000` (cek IP lewat `ipconfig`).
6. Halaman admin: **http://localhost:3000/admin** (password sesuai langkah 2; bawaan `admin123`).

## B. Online gratis supaya teman dari mana saja bisa main (Render.com)
1. Buat akun gratis di https://github.com, buat repository baru, lalu unggah **seluruh isi folder ini** (tombol *Add file → Upload files*).
2. Buat akun gratis di https://render.com → *New → Blueprint* (atau *Web Service*) → pilih repository tadi.
   - Jika memilih *Web Service* manual: Runtime **Node**, Build Command `npm install`, Start Command `npm start`, Instance Type **Free**.
3. Di bagian *Environment*, tambahkan `ADMIN_PASSWORD` = password adminmu.
4. Tunggu selesai (beberapa menit). Render memberi alamat seperti `https://atv-battle-arena.onrender.com` — bagikan alamat itu.

**Catatan penting hosting gratis Render** (sesuai dokumentasi Render per saat ini):
- Server **tidur setelah 15 menit tanpa aktivitas**; bangun lagi ±1 menit saat ada yang membuka. Jadi buka alamatnya 1-2 menit sebelum mulai main.
- Penyimpanan file **tidak permanen**: soal yang kamu ubah lewat halaman admin **bisa kembali ke soal awal** setelah server tidur/restart. Cara aman: setelah selesai mengedit soal di admin, tekan **Unduh cadangan**, lalu di GitHub ganti isi `data/questions.json` dengan file cadangan itu (Render otomatis memperbarui). Kamu juga bisa memakai tombol **Pulihkan dari file** kapan saja.
- Ada jatah 750 jam/bulan untuk layanan gratis — cukup untuk bermain santai.

## C. Cara bermain
- **Buat room** → sistem membuat **kode 6 karakter (keypass)** → bagikan ke teman. Hanya yang punya kode bisa masuk (maks 6 pemain).
- Pembuat room boleh menunggu sesukanya; saat minimal 2 pemain ada, tekan **Mulai Permainan**. Setelah mulai, tidak ada pemain baru. Tim (merah vs biru) dibagi **acak**; jumlah ganjil boleh (mis. 3 vs 2).
- **Kamera:** third person di belakang kendaraan; minimap tetap ada.
- **Kendali PC:** W/S atau ↑/↓ = gas / rem-mundur, A/D atau ←/→ = belok. Kamera selalu lurus di belakang kendaraan. **Scroll = zoom in/out** (diingat). **Klik kiri / Enter / E = masuk ruangan & jawab soal. Klik kanan / Spasi = tembak meriam.**
- **Kendali HP:** joystick transparan di kiri = gas & belok. **Geser layar** = putar kamera, **cubit dua jari** = zoom (seperti galeri foto). Dua tombol transparan: **TEMBAK** dan **MASUK** (menyala hijau bila dekat pintu aktif). Tombol **✥** (pojok kanan) = mode atur posisi: seret joystick/tombol ke tempat yang nyaman, tekan *Selesai* (posisi tersimpan; *Reset* untuk mengembalikan).
- **Tabrakan:** kendaraan tidak bisa saling menembus. Benturan memantulkan kendaraan, ada percikan, suara, dan layar sedikit bergoyang.
- **Bola meriam** keluar dari depan kendaraan, arahnya = arah hadap kendaraan saat ditembak (bukan kursor). Menggelinding lurus (±28 m/detik, jarak maks ±100 m), lintasan tidak berubah walau musuh pindah. Kena kendaraan lawan = efek benturan + 1 nyawa. Pecah bila menabrak gedung/dinding atau kehabisan jarak.
- **Menghindar:** target mendapat **peringatan merah** + panah arah bola; belok kiri/kanan dan keluar dari jalurnya sebelum bola tiba (±1 detik).
- **Peluru:** pintu yang menyala hijau (maks 8 sekaligus) → tekan **E** / tombol **MASUK** → jawab soal. Benar = +3 peluru (maks 6). Salah/waktu habis = 0 peluru dan kamu harus masuk **ruangan lain**. Tiap pintu cooldown **2 menit** setelah dimasuki, lalu pintu lain menyala acak.
- Saat menjawab soal kamu **tidak bisa ditembak**. Kena 3 bola = kalah (tanpa respawn). Tim yang semuanya kalah, kalah.
- Jika koneksi putus, ada **60 detik** untuk masuk kembali (buka lagi alamat game di browser yang sama; otomatis masuk kembali).
- Tinggi area (biru → hijau → oranye → abu-abu, tiap 1 m) hanya efek visual; naik-turun lewat tanjakan kuning.

## D. Mengatur soal (halaman admin)
`/admin` → masuk → ubah teks soal, 4 pilihan, tandai jawaban benar, pilih **ruangan** (klik gedung di peta; kosong = muncul di semua ruangan) → **Simpan semua**.
Kode gedung (A1–A6 abu-abu, O1–O7 oranye, H1–H9 hijau, B1–B2 biru) tampil juga di atap gedung dalam game. Gedung A3 (belah ketupat) tidak punya pintu pada petamu, jadi hanya hiasan.

## E. Penyesuaian pada petamu
- Tanjakan kuning dipendekkan menjadi 3,5 m supaya tidak menembus gedung (R1, R5, R6 sebelumnya menabrak O1, H1, H2).
- Gedung O3 digeser 3,5 m ke kanan agar tidak menutup tanjakan R2.
- Sudah diuji otomatis: seluruh 49 pintu dan 10 tanjakan bisa dijangkau dari titik awal kedua tim.
- Skala arena diperbesar 2x: 1 piksel gambar = 0,5 m (arena ±265 × 352 m). Tata letak relatif bangunan sama; lorong gedung O7 digeser sedikit agar cukup lebar.
- Lantai kini satu warna (dengan garis kisi tipis); karakter 8 hewan sesuai contohmu; badan kart berwarna tim (merah/biru).

## F. Mengubah angka game
Di `server.js`, bagian `CFG`: jumlah nyawa, peluru awal/maks, jumlah pintu aktif, cooldown pintu, waktu menjawab, kecepatan & jarak bola meriam, dll. Simpan, lalu jalankan ulang server.
(`START_AMMO` bawaan 0 sesuai aturanmu: semua pemain harus ke pintu dulu.)
