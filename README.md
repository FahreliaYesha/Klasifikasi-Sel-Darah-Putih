# LeukoLab — Klasifikasi Sel Darah Putih

LeukoLab adalah aplikasi web untuk mengeksplorasi klasifikasi empat jenis sel darah putih menggunakan **Convolutional Neural Network (CNN)** dan **MobileNetV2**. Aplikasi ini dibuat sebagai proyek UAP Machine Learning dengan antarmuka Laravel, layanan inferensi Python, visualisasi evaluasi, Grad-CAM, dan laporan analisis PDF.

> **Catatan akademik:** LeukoLab adalah alat eksplorasi pembelajaran. Hasil prediksi dan probabilitasnya bukan diagnosis medis dan tidak boleh digunakan sebagai pengganti pemeriksaan tenaga kesehatan.

## 1. Deskripsi proyek

### Latar belakang

Leukosit atau sel darah putih memiliki bentuk dan karakteristik morfologi yang berbeda. Identifikasi manual dari citra mikroskopis membutuhkan waktu dan dapat dipengaruhi oleh pengalaman pemeriksa. Computer vision dan deep learning dapat membantu mengenali pola visual tersebut secara konsisten sebagai alat bantu eksplorasi.

Notebook proyek menggunakan empat kelas leukosit:

| Kelas | Gambaran morfologi umum |
| --- | --- |
| **Eosinophil** | Inti biasanya berlobus dua dengan granula besar berwarna jingga kemerahan. |
| **Lymphocyte** | Inti bulat besar dengan sitoplasma relatif sedikit. |
| **Monocyte** | Sel berukuran besar dengan inti berbentuk ginjal atau lipatan. |
| **Neutrophil** | Inti berlobus dua sampai lima dengan granula halus. |

Dataset asli tidak disertakan di repository ini. Notebook menyebut dataset **PBC (Acevedo dkk., 2020)** sebagai sumber yang disarankan, dengan empat kelas yang dipakai pada proyek. Selama eksperimen notebook, data dibagi secara stratified menjadi 70% train, 15% validation, dan 15% test. Metrik yang ditampilkan aplikasi berasal dari artefak eksperimen pada `outputs/perbandingan.csv`.

### Tujuan pengembangan

1. Membuat antarmuka web untuk mengunggah citra sel darah putih dan memilih model klasifikasi.
2. Menyediakan prediksi label dan probabilitas setiap kelas.
3. Membandingkan performa CNN dan MobileNetV2 menggunakan metrik evaluasi yang sama.
4. Menampilkan area kontribusi model melalui Grad-CAM dari gambar yang baru diunggah.
5. Membuat laporan PDF yang merangkum gambar input, prediksi, probabilitas, dan Grad-CAM.
6. Mendokumentasikan proses eksperimen dan aplikasi agar dapat dijalankan kembali secara lokal.

### Fitur aplikasi

- Unggah gambar JPG atau PNG dengan validasi ukuran, dimensi, dan format.
- Pratinjau gambar sebelum inferensi.
- Pilihan model **CNN** atau **MobileNetV2**.
- Prediksi label dan probabilitas empat kelas.
- Grad-CAM langsung dari gambar unggahan.
- Dialog pembesaran untuk gambar input dan hasil Grad-CAM.
- Unduhan hasil JSON.
- Laporan PDF satu halaman A4 dari hasil analisis yang sama.
- Tabel metrik model, confusion matrix, dan learning curves.
- Layout responsif untuk ponsel, tablet, dan desktop.
- Layanan model lokal sehingga unggahan tidak disimpan permanen.

## 2. Struktur aplikasi

```text
LeukoLab-UAP/
├── app.py                         # REST API inferensi Flask
├── inference/
│   ├── gradcam.py                 # Perhitungan Grad-CAM CNN/MobileNetV2
│   └── report.py                  # Pembuatan PDF dengan ReportLab
├── models/
│   ├── cnn.keras                  # Model CNN terlatih
│   └── mobilenetv2.keras          # Model MobileNetV2 terlatih
├── outputs/
│   ├── perbandingan.csv           # Metrik eksperimen
│   ├── cm_CNN.png                 # Confusion matrix CNN
│   ├── cm_MobileNetV2.png         # Confusion matrix MobileNetV2
│   ├── kurva_CNN.png              # Learning curves CNN
│   ├── kurva_MobileNetV2.png      # Learning curves MobileNetV2
│   └── gradcam.png                # Grad-CAM arsip dari notebook
├── laravel/
│   ├── app/Http/Controllers/      # Controller halaman dan proxy inferensi
│   ├── resources/views/           # Halaman Blade
│   └── public/                    # CSS dan JavaScript aplikasi
├── uap-klasifikasi-sel-darah-putih.ipynb
├── check_inference.py             # Smoke test model dan PDF
├── check_e2e.py                   # Test browser end-to-end
├── check_browser.py               # Test layout dan interaksi halaman
├── setup.ps1                      # Instalasi Windows
└── start.ps1                      # Menjalankan Laravel + Python
```

Arsitektur request aplikasi (mode server lama):

```text
Browser
  │  halaman, unggahan, dan unduhan
  ▼
Laravel (127.0.0.1:8000)
  │  validasi file dan proxy multipart
  ▼
Flask inference service (127.0.0.1:5001)
  │  preprocessing → model → probabilitas → Grad-CAM → PDF
  ▼
Browser menerima JSON hasil dan laporan PDF
```

Mode deployment browser yang dipakai halaman Analisis:

```text
Browser
  │  memuat model.json dan shard .bin saat analisis pertama
  ▼
TensorFlow.js di browser
  │  prediksi → Grad-CAM → laporan PDF
  ▼
Browser menerima hasil tanpa mengirim gambar ke server
```

## 3. Instalasi dan cara menjalankan

### Prasyarat

- Windows 10/11.
- PHP **8.2 atau lebih baru** dengan ekstensi `mbstring`, `fileinfo`, `openssl`, `curl`, `dom`, dan `zip`.
- Composer.
- Python **3.13**.
- Google Chrome jika ingin menjalankan browser test.

### Instalasi otomatis di Windows

Buka PowerShell pada folder proyek:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

Script tersebut membuat `.venv`, memasang dependensi Python, memasang dependensi Composer, membuat `.env`, membuat application key, dan membersihkan cache Laravel.

### Menjalankan aplikasi

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Buka [http://127.0.0.1:8000](http://127.0.0.1:8000) di browser. Tekan `Ctrl+C` pada terminal untuk menghentikan server Laravel dan layanan inferensi Python.

### Menjalankan layanan secara terpisah

Terminal pertama — layanan model:

```powershell
.\.venv\Scripts\python.exe app.py
```

Terminal kedua — aplikasi Laravel:

```powershell
Set-Location laravel
php -d upload_max_filesize=8M -d post_max_size=10M -d max_execution_time=200 artisan serve --host=127.0.0.1 --port=8000
```

URL layanan inferensi dapat diganti melalui `INFERENCE_URL` pada `laravel/.env`. Nilai defaultnya adalah `http://127.0.0.1:5001`. Port Python dapat diganti dengan environment variable `INFERENCE_PORT`.

### Instalasi manual dependensi Python

Jika dependensi baru ditambahkan ke proyek yang sudah terpasang, jalankan:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Dependensi utama adalah TensorFlow 2.21, Keras 3.13, Flask, Pillow, NumPy, Waitress, dan ReportLab. Mulai ulang layanan Python setelah memasang atau mengganti dependensi/model.

## 4. Cara menggunakan aplikasi

1. Buka halaman **Analisis Sel**.
2. Pilih gambar JPG/PNG. Aplikasi menampilkan pratinjau dan ukuran file.
3. Pilih **CNN** atau **MobileNetV2**.
4. Klik **Analisis gambar**.
5. Baca kelas prediksi dan probabilitas empat kelas.
6. Pada bagian **Sorotan Grad-CAM**, bandingkan gambar input dengan overlay area yang berkontribusi terhadap kelas prediksi.
7. Klik **Lihat laporan** untuk membuka ringkasan hasil.
8. Klik **Unduh laporan PDF** atau **Unduh hasil JSON**.

Hasil analisis disimpan di memori browser selama halaman tersebut terbuka. Mengganti file, mengganti model, atau memuat ulang halaman akan menghapus hasil sebelumnya. Gambar unggahan tidak disimpan sebagai file permanen oleh aplikasi.

## 5. Deskripsi model dan preprocessing

### Urutan kelas

Urutan output model harus selalu sama dengan urutan berikut:

```python
['eosinophil', 'lymphocyte', 'monocyte', 'neutrophil']
```

### Preprocessing

1. File dibaca sebagai RGB menggunakan TensorFlow.
2. Gambar diubah ukurannya menjadi `224 × 224` piksel dengan `tf.image.resize`.
3. Nilai piksel dipertahankan pada rentang `0–255` saat masuk ke model.
4. Model CNN memiliki layer `Rescaling(1/255)`.
5. Model MobileNetV2 memiliki layer `Rescaling(1/127.5, offset=-1)`.
6. Model dimuat dengan `compile=False` untuk inferensi.

### CNN

CNN adalah jaringan konvolusional khusus yang disimpan pada `models/cnn.keras`. Arsitekturnya memakai beberapa blok `Conv2D`, `BatchNormalization`, `ReLU`, dan `MaxPooling2D`, kemudian `GlobalAveragePooling2D`, `Dropout`, dan layer output softmax empat kelas. Layer konvolusi terakhir yang dipakai untuk Grad-CAM adalah `last_conv`.

### MobileNetV2

MobileNetV2 adalah model transfer learning yang disimpan pada `models/mobilenetv2.keras`. Model memakai blok depthwise separable convolution MobileNetV2, kemudian `GlobalAveragePooling2D`, `Dropout`, dan output softmax empat kelas. Layer aktivasi konvolusi terakhir yang dipakai untuk Grad-CAM adalah `out_relu`.

### Grad-CAM

Grad-CAM menghitung gradien skor kelas prediksi terhadap aktivasi layer konvolusi terakhir. Hasilnya diubah menjadi heatmap dan ditumpangkan pada citra input 224 × 224. Warna teal–moss–rosy brown menunjukkan kontribusi positif relatif yang meningkat. Visualisasi ini bukan segmentasi sel, bukan probabilitas per piksel, dan bukan diagnosis.

Implementasi mengikuti [contoh Grad-CAM Keras](https://keras.io/examples/vision/grad_cam/). Jika tidak ada aktivasi positif, aplikasi menampilkan citra tanpa sorotan dan menjelaskan kondisi tersebut.

## 6. Hasil dan analisis evaluasi

Metrik berikut dibaca dari `outputs/perbandingan.csv` dan merupakan hasil eksperimen pada data uji notebook.

| Model | Akurasi | Macro F1 | Parameter |
| --- | ---: | ---: | ---: |
| **CNN** | **89,79%** | **0,8996** | **390.884** |
| MobileNetV2 | 68,72% | 0,6831 | 2.263.108 |

CNN unggul **21,07 poin persentase** pada akurasi dan memiliki macro F1 lebih tinggi. Pada eksperimen ini, CNN juga memiliki parameter jauh lebih sedikit. Hasil tersebut menjelaskan mengapa CNN ditandai sebagai `BEST ACCURACY` pada halaman Analisis Sel. Angka ini hanya berlaku untuk eksperimen dan pembagian data yang digunakan; hasil tersebut tidak menyatakan bahwa CNN selalu lebih baik pada dataset lain.

Probabilitas pada halaman Analisis Sel adalah skor model untuk satu gambar baru. Probabilitas tersebut harus dibedakan dari akurasi dan macro F1 yang dihitung pada kumpulan data evaluasi.

### Artefak evaluasi

#### Confusion matrix

| CNN | MobileNetV2 |
| --- | --- |
| ![Confusion matrix CNN](outputs/cm_CNN.png) | ![Confusion matrix MobileNetV2](outputs/cm_MobileNetV2.png) |

Confusion matrix membantu melihat kelas mana yang benar dan kelas mana yang paling sering tertukar. Grafik di atas adalah artefak evaluasi yang disediakan notebook, bukan hasil inferensi gambar baru.

#### Learning curves

| CNN | MobileNetV2 |
| --- | --- |
| ![Learning curves CNN](outputs/kurva_CNN.png) | ![Learning curves MobileNetV2](outputs/kurva_MobileNetV2.png) |

Learning curves memperlihatkan perubahan akurasi dan loss selama pelatihan. Interpretasi grafik harus mempertimbangkan pembagian data, augmentasi, dan potensi perbedaan dataset.

#### Grad-CAM arsip notebook

![Grad-CAM arsip eksperimen](outputs/gradcam.png)

Gambar tersebut adalah arsip visualisasi dari notebook. Aplikasi sekarang menghitung Grad-CAM baru dari setiap unggahan pada halaman **Analisis Sel**.

## 7. Laporan PDF

Setelah prediksi selesai, aplikasi membuat laporan PDF satu halaman A4 di memori. Isi laporan:

- nama file dan ID analisis;
- waktu analisis dalam WIB;
- model yang dipilih;
- kelas prediksi dan tingkat keyakinan;
- probabilitas semua kelas;
- citra input model 224 × 224;
- overlay Grad-CAM untuk kelas prediksi;
- penjelasan batasan interpretasi.

PDF dibuat oleh `inference/report.py` dengan [ReportLab](https://docs.reportlab.com/reportlab/userguide/ch2_graphics/). Byte PDF dikirim bersama respons JSON dan diunduh dari browser tanpa inferensi ulang. Jika pembuatan PDF gagal, prediksi dan Grad-CAM tetap dapat ditampilkan dengan pesan error laporan.

## 8. Endpoint layanan

| Endpoint | Method | Keterangan |
| --- | --- | --- |
| `/health` | `GET` | Status layanan Python dan ketersediaan model. |
| `/predict` | `POST` | Menerima multipart `image`, `model`, dan nama file opsional; mengembalikan prediksi, Grad-CAM, dan PDF base64. |
| `/model-status` | `GET` | Proxy status layanan inferensi dari Laravel. |
| `/artifacts/{file}` | `GET` | Menyajikan artefak evaluasi yang masuk daftar aman. |

Contoh request langsung ke layanan Python:

```powershell
curl.exe -X POST http://127.0.0.1:5001/predict `
  -F "model=CNN" `
  -F "image=@C:\path\ke\gambar.png"
```

Respons berisi `label`, `confidence`, `probabilities`, `gradcam`, dan `report`. Field `report.content_base64` adalah PDF yang dapat diubah menjadi file `.pdf`; aplikasi web sudah menangani proses tersebut secara otomatis.

## 9. Pengujian dan verifikasi

Tes Laravel dijalankan dari folder `laravel`:

```powershell
Set-Location laravel
php artisan test
```

Smoke test model, Grad-CAM, dan PDF:

```powershell
.\.venv\Scripts\python.exe check_inference.py
```

Browser test memerlukan dua layanan aktif dan Chrome lokal:

```powershell
python check_browser.py
python check_e2e.py
```

Verifikasi terakhir proyek mencakup 8 tes Laravel dengan 47 assertion, inferensi model asli untuk CNN dan MobileNetV2, konsistensi probabilitas setelah Grad-CAM, PDF satu halaman yang valid, lightbox Grad-CAM, kecocokan PDF/JSON dengan hasil layar, responsif pada lebar 390/768/1440 piksel, serta penghapusan laporan lama saat input berubah. Input pada smoke test adalah gambar sintetis sehingga pengujian tersebut memverifikasi fungsi aplikasi, bukan mengukur ulang akurasi dataset.

### Mode deployment browser

Halaman Analisis sekarang menjalankan model TensorFlow.js langsung di browser. Artefak model berada di `laravel/public/models/` dalam bentuk `model.json` dan shard `.bin`. Model baru diunduh saat pertama kali dipilih, kemudian disimpan ke IndexedDB dengan cache key berversi. Analisis berikutnya pada perangkat yang sama menggunakan model tersimpan dan tidak mengirim gambar ke server.

TensorFlow.js dan jsPDF disertakan secara lokal di `laravel/public/vendor/`, sehingga deployment tidak bergantung pada CDN. Grad-CAM dan laporan PDF juga dibuat di browser. Layanan Flask di `app.py` tetap tersedia untuk pengujian lokal atau mode server lama, tetapi tidak diperlukan oleh halaman web browser.

Untuk Hostinger Premium, masuk ke `public_html`, upload seluruh isi folder `laravel` (bukan folder `laravel`-nya), lalu biarkan folder `public` tetap berada di dalamnya. Folder `outputs` dapat diletakkan di `public_html/outputs`; controller akan menemukannya otomatis. Folder `public/models` dan `public/vendor` wajib ikut di-upload. Tambahkan rewrite `public_html/.htaccess` menuju folder `public`, lalu tidak perlu menjalankan `app.py` atau memasang TensorFlow di hosting tersebut.

## 10. Repository GitHub dan live demo

### Repository

Seluruh kode aplikasi, notebook, model, artefak evaluasi, dan dokumentasi berada pada folder proyek ini. Buat repository baru di GitHub, misalnya `LeukoLab-UAP`, tanpa menambahkan README atau `.gitignore` kedua. Setelah repository dibuat, jalankan perintah berikut dari folder proyek:

```powershell
git init
git add README.md app.py inference models outputs laravel requirements.txt requirements-lock.txt requirements-dev.txt setup.ps1 start.ps1 check_inference.py check_browser.py check_e2e.py uap-klasifikasi-sel-darah-putih.ipynb
git commit -m "Document LeukoLab white blood cell classification project"
git branch -M main
git remote add origin https://github.com/<username>/LeukoLab-UAP.git
git push -u origin main
```

Ganti `<username>` dengan akun GitHub pemilik repository. Jika repository lokal sudah memiliki remote, gunakan `git remote set-url origin ...` alih-alih `git remote add origin ...`. Sebelum commit, periksa `git status` dan pastikan `.env`, kredensial, log pribadi, folder `.venv`, `laravel/vendor`, dan `laravel/node_modules` tidak ikut terunggah. File model dan artefak evaluasi dapat diunggah jika ukuran repository dan kebijakan kelas mengizinkannya.

URL repository yang akan dicantumkan pada laporan:

```text
GitHub repository: https://github.com/<username>/LeukoLab-UAP
```

### Live demo

- **Live demo:** [https://leukolab.arthabuanaprimacoal.com/](https://leukolab.arthabuanaprimacoal.com/)
- **Local demo:** [http://127.0.0.1:8000](http://127.0.0.1:8000)
- **Local inference health check:** [http://127.0.0.1:8000/model-status](http://127.0.0.1:8000/model-status)

## 11. Batasan dan pengembangan berikutnya

- Dataset asli tidak disertakan di workspace ini.
- Model selalu memilih satu dari empat kelas; gambar yang tidak relevan tetap dapat diberi label.
- Metrik yang ditampilkan berasal dari eksperimen notebook dan tidak menjamin performa pada kamera, mikroskop, atau dataset lain.
- Grad-CAM menunjukkan kontribusi visual relatif dan tidak membuktikan hubungan kausal.
- Inferensi berjalan lokal dan dapat lebih lambat pada prediksi pertama karena model perlu dimuat ke memori.
- Deployment publik, autentikasi pengguna, penyimpanan riwayat, dan pengujian klinis berada di luar ruang lingkup proyek ini.

Pengembangan lanjutan yang masuk akal adalah menambahkan dataset versioning, validasi eksternal, calibration probabilitas, penyimpanan laporan dengan persetujuan pengguna, dan deployment dengan HTTPS.

## 12. Lisensi dan referensi

Proyek ini dibuat untuk kebutuhan pembelajaran UAP Machine Learning. Periksa lisensi dataset dan dependensi sebelum redistribusi publik.

- Notebook proyek: `uap-klasifikasi-sel-darah-putih.ipynb`
- Contoh Grad-CAM Keras: <https://keras.io/examples/vision/grad_cam/>
- PBC dataset yang disebut notebook: <https://doi.org/10.17632/snkd93bnjr.1>
- ReportLab User Guide: <https://docs.reportlab.com/reportlab/userguide/ch2_graphics/>
