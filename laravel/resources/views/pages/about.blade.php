@extends('layouts.app')
@section('title', 'Tentang')
@section('content')
<div class="page-heading inner-heading"><div><div class="eyebrow">CERITA DI BALIK LEUKOLAB</div><h1>Mengenal LeukoLab<span>.</span></h1><p>Ruang belajar untuk mengeksplorasi klasifikasi sel darah putih.</p></div></div>

<section class="about-intro"><span class="journey-icon"><svg><use href="#i-cell"/></svg></span><div><div class="eyebrow">UAP MACHINE LEARNING</div><h2>Sel kecil, ruang belajar yang luas.</h2><p>LeukoLab membantu mengeksplorasi klasifikasi empat jenis sel darah putih menggunakan CNN dan MobileNetV2. Dari citra mikroskopis, kamu dapat melihat prediksi model, membandingkan performanya, dan menjelajahi visualisasi eksperimen.</p></div></section>
<div class="info-grid"><article class="info-card"><span class="eyebrow">DUA PENDEKATAN</span><h3>CNN &amp; MobileNetV2</h3><p>CNN menggunakan jaringan konvolusional khusus, sedangkan MobileNetV2 menggunakan pendekatan transfer learning. Hasil kedua model dapat ditelusuri pada halaman Evaluasi Model.</p></article><article class="info-card"><span class="eyebrow">ALUR ANALISIS</span><h3>Unggah, pilih, lalu jelajahi</h3><p>Pilih citra JPG atau PNG maksimal 8 MB. Model memproses citra RGB berukuran 224 × 224 piksel dan menghasilkan skor untuk empat kelas. Gambar unggahan tidak disimpan secara permanen.</p></article></div>
<section class="class-strip" aria-label="Empat kelas model"><div><span class="eyebrow">MEET THE CELLS</span><h3>Empat kelas.<br> Karakter berbeda.</h3></div>@foreach(['Eosinophil','Lymphocyte','Monocyte','Neutrophil'] as $class)<div class="class-item"><span class="mini-cell cell-type-{{ $loop->index }}"><i></i></span><strong>{{ $class }}</strong><span>CLASS 0{{ $loop->iteration }}</span></div>@endforeach</section>

<div class="about-callout"><div><h3>Dibangun untuk eksplorasi akademik</h3><p>Hasil prediksi bukan diagnosis medis. Skor probabilitas satu gambar berbeda dengan akurasi model pada data uji.</p></div><a class="outline-button" href="{{ route('analysis') }}">Mulai analisis <svg><use href="#i-arrow"/></svg></a></div>

@endsection
