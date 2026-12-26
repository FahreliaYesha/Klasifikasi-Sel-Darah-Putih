@extends('layouts.app')
@section('title', 'Analisis Sel')
@section('content')
<div class="page-heading inner-heading"><div><div class="eyebrow">LABORATORIUM DIGITAL</div><h1>Analisis sel darah putih<span>.</span></h1><p>Mulai dari satu citra mikroskopis. Jelajahi hasilnya bersama dua model.</p></div></div>
<section id="analysis" class="section-block"><div class="section-heading"><div><div class="eyebrow">UNGGAH &amp; PREDIKSI</div><h2>Kenali sel dalam gambarmu</h2><p>Unggah citra mikroskopis dan biarkan model mengenali polanya.</p></div><span class="service-status" id="service-status">Memeriksa layanan…</span></div><div class="analysis-grid">
<form class="panel upload-panel" id="prediction-form"><div class="panel-title"><span class="step-number">01</span><h3>Siapkan gambar</h3><span class="muted">JPG / PNG</span></div><label class="dropzone" id="dropzone" for="image-input"><input id="image-input" name="image" type="file" accept="image/jpeg,image/png"><div id="upload-placeholder"><span class="upload-icon"><svg><use href="#i-upload"/></svg></span><strong>Tarik gambar ke sini</strong><p>atau <span>pilih dari perangkat</span></p><small>JPG atau PNG · Maksimal 8 MB</small></div><img id="image-preview" alt="Pratinjau citra yang diunggah" hidden><span id="file-label" hidden></span></label>
<div class="model-label">Pilih model <span>Normalisasi otomatis</span></div><div class="model-options"><label><input type="radio" name="model" value="CNN" checked><span><strong>CNN <small>BEST ACCURACY</small></strong><em>Custom convolutional network</em></span></label><label><input type="radio" name="model" value="MobileNetV2"><span><strong>MobileNetV2</strong><em>Transfer learning</em></span></label></div><p class="error-message" id="prediction-error" role="alert" hidden></p><button class="analyze-button" type="submit" id="analyze-button" disabled><svg><use href="#i-scan"/></svg><span>Analisis gambar</span><svg><use href="#i-arrow"/></svg></button><div class="model-download-card" id="model-download-card" aria-live="polite" hidden><div class="model-download-head"><span class="model-download-icon" id="model-download-icon">↓</span><div><strong id="model-download-title">Model siap digunakan</strong><p id="model-download-detail"></p></div><span class="model-download-size" id="model-download-size"></span></div><div class="model-progress-track"><span id="model-progress-bar"></span></div></div><p class="privacy-note">Gambar diproses langsung di perangkat dan tidak dikirim ke server. Model diunduh satu kali lalu disimpan di cache perangkat.</p></form>
<div class="panel result-panel" aria-live="polite">
    <div class="panel-title"><span class="step-number">02</span><h3>Prediksi &amp; Grad-CAM</h3><span class="result-tag" id="result-tag">MENUNGGU INPUT</span></div>
    <div id="result-empty" class="result-empty">
        <div class="empty-cell"><svg><use href="#i-cell"/></svg><span>✧</span></div>
        <h3>Insight dimulai dari satu gambar.</h3>
        <p>Prediksi, sorotan Grad-CAM, dan laporan PDF<br>akan tersedia setelah analisis.</p>
        <div class="empty-labels"><span>Prediksi</span><span>Grad-CAM</span><span>Laporan PDF</span></div>
    </div>
    <div id="result-content" hidden>
        <div class="prediction-lead"><span class="eyebrow">KELAS DENGAN SKOR TERTINGGI</span><h3 id="prediction-label"></h3><p id="prediction-meta"></p></div>
        <div id="probability-bars"></div>
        <p class="result-note">Probabilitas adalah skor model untuk citra ini dan bukan ukuran akurasi keseluruhan.</p>
        <section class="result-gradcam" id="result-gradcam" aria-labelledby="gradcam-result-title" hidden>
            <div class="gradcam-heading"><h3 id="gradcam-result-title">Sorotan Grad-CAM</h3><span class="result-tag">DARI UNGGAHAN INI</span></div>
            <p id="gradcam-target" class="result-note"></p>
            <div class="gradcam-comparison">
                <figure><button type="button" id="input-detail" data-lightbox="" aria-label="Perbesar citra input model"><img id="gradcam-input" alt="Citra unggahan yang diproses model pada 224 kali 224 piksel"></button><figcaption>Citra input · 224 × 224</figcaption></figure>
                <figure><button type="button" id="gradcam-detail" data-lightbox="" aria-label="Perbesar Grad-CAM unggahan"><img id="gradcam-overlay" alt="Grad-CAM kelas prediksi pada citra unggahan"></button><figcaption>Grad-CAM · klik untuk detail</figcaption></figure>
            </div>
            <div id="gradcam-legend" class="gradcam-legend"><span>Kontribusi rendah</span><i aria-hidden="true"></i><span>Tinggi</span></div>
            <p id="gradcam-message" class="result-note"></p>
        </section>
        <p id="gradcam-unavailable" class="result-note" hidden>Grad-CAM belum tersedia pada perangkat ini.</p>
        <div class="result-actions"><a class="outline-button" href="#analysis-report">Lihat laporan <svg><use href="#i-arrow"/></svg></a><button type="button" id="download-result" class="outline-button">Unduh hasil JSON ↓</button></div>
    </div>
</div></div></section>
<section id="analysis-report" class="panel analysis-report" aria-labelledby="report-title" hidden>
    <div class="report-heading"><div><span class="eyebrow">03 / LAPORAN ANALISIS</span><h2 id="report-title">Simpan hasil eksplorasimu.</h2><p>Prediksi dan Grad-CAM dari analisis yang sama, dirangkum dalam satu PDF.</p></div><span class="report-format">PDF · A4</span></div>
    <dl class="report-details">
        <div><dt>Nama berkas</dt><dd id="report-file"></dd></div>
        <div><dt>Waktu analisis</dt><dd id="report-date"></dd></div>
        <div><dt>Model</dt><dd id="report-model"></dd></div>
        <div><dt>Prediksi</dt><dd id="report-prediction"></dd></div>
    </dl>
    <div class="report-bottom"><div><p id="report-id" class="result-note"></p><p class="result-note">Berisi citra input, prediksi, probabilitas empat kelas, dan Grad-CAM. Unduh sebelum meninggalkan halaman.</p></div><button type="button" id="download-report" class="report-download" disabled>Unduh laporan PDF ↓</button></div>
    <p id="report-error" class="error-message" role="alert" hidden></p>
</section>
<p class="page-note">Model mengenali empat kelas yang dilatih. Gunakan citra sel darah putih; gambar di luar kelas tetap dapat menghasilkan prediksi.</p>
@endsection
