Pengujian diperbarui pada 25 Desember 2026 untuk prediksi, Grad-CAM unggahan, dan laporan PDF.

Laravel lulus 8 tes dengan 47 assertion, termasuk penerusan nama berkas, Grad-CAM, PDF, dan header no-store. Browser diuji pada lebar 390, 768, dan 1440 piksel; hasil prediksi, Grad-CAM, dan laporan tidak meluap horizontal. Tidak ada error JavaScript.

Kedua file model asli berhasil dimuat dengan TensorFlow 2.21.0 dan Keras 3.13.2. Pengujian memastikan urutan empat kelas, probabilitas valid, jumlah probabilitas mendekati satu, dan probabilitas tidak berubah setelah perhitungan Grad-CAM. Grad-CAM memakai `last_conv` pada CNN dan `out_relu` pada MobileNetV2. Input berbeda menghasilkan gambar penjelasan dan ID laporan berbeda. Model uji dengan gradien negatif dan bobot beku memastikan kondisi tanpa aktivasi positif ditampilkan tanpa sorotan palsu.

Pengujian browser hingga Laravel dan layanan Python berhasil untuk CNN serta MobileNetV2: Grad-CAM dapat diperbesar, JSON cocok dengan ID analisis, dan byte PDF unduhan sama persis dengan PDF dalam respons. PDF diperiksa sebagai satu halaman dengan gambar, nama berkas, model, ID, prediksi, dan seluruh probabilitas. Nama berkas yang mengandung tanda markup ditampilkan sebagai teks. Kegagalan pembuat PDF yang disimulasikan tidak membatalkan prediksi. Mengganti model/berkas dan memuat ulang halaman membersihkan laporan lama.

Input uji inferensi adalah gambar sintetis. Pengujian ini memverifikasi fungsi aplikasi, tidak mengukur ulang akurasi dataset. Nilai evaluasi pada dashboard tetap berasal dari `outputs/perbandingan.csv`. Halaman Grad-CAM tetap memuat arsip notebook, sedangkan halaman Analisis Sel menghitung Grad-CAM dari unggahan baru. PDF pratinjau pengujian tersimpan sebagai `preview-report-CNN.pdf` dan `preview-report-MobileNetV2.pdf`.

Proyek disimpan di `Documents\LeukoLab-UAP` karena Windows menolak penulisan pada `C:\Users\uap_machinelearning`. Model, output, dan notebook disalin ke lokasi proyek tersebut. Perubahan pada folder asli tidak otomatis tersalin ke proyek ini.
