<!DOCTYPE html>
<html lang="id"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="csrf-token" content="{{ csrf_token() }}">
<meta name="description" content="LeukoLab, eksplorasi klasifikasi sel darah putih dengan CNN dan MobileNetV2."><title>@yield('title') · LeukoLab</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' rx='12' fill='%230A3323'/%3E%3Ccircle cx='20' cy='20' r='11' fill='none' stroke='%23839958' stroke-width='3'/%3E%3Ccircle cx='20' cy='20' r='4' fill='%23F7F4D5'/%3E%3C/svg%3E">
<link rel="stylesheet" href="{{ asset('lab.css').'?v=2' }}"><link rel="stylesheet" href="{{ asset('pages.css').'?v=6' }}"><script src="{{ asset('vendor/jspdf.umd.min.js').'?v=1' }}" defer></script><script src="{{ asset('lab.js').'?v=19' }}" defer></script></head><body data-page="{{ request()->route()->getName() }}">
<svg class="svg-defs" xmlns="http://www.w3.org/2000/svg"><defs>
<symbol id="i-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></symbol>
<symbol id="i-scan" viewBox="0 0 24 24"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M3 12h18"/><circle cx="12" cy="12" r="5"/></symbol>
<symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 3v17h17M8 15v-4m5 4V7m5 8V4"/></symbol>
<symbol id="i-layers" viewBox="0 0 24 24"><path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 17l10 5 10-5"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14m-5-5 5 5-5 5"/></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6"/></symbol>
<symbol id="i-cell" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 10c0-5 8-3 8 1s-4 6-5 3-3-1-3-4Z"/></symbol>
<symbol id="i-book" viewBox="0 0 24 24"><path d="M12 5v16M12 5C8 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-4-2-7-1-10 1Z"/></symbol>
</defs></svg>

<a class="skip-link" href="#main-content">Lewati ke konten</a>
<header class="site-header">
    <div class="nav-container">
        <a class="brand" href="{{ route('home') }}" aria-label="LeukoLab — Beranda"><span class="brand-icon"><svg><use href="#i-cell"/></svg></span>Leuko<span>Lab</span><small>AI</small></a>
        <button class="menu-toggle" type="button" aria-controls="main-nav" aria-expanded="false"><span>Menu</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
        <nav id="main-nav" class="main-nav" aria-label="Navigasi utama">
            @foreach(['home' => 'Beranda', 'analysis' => 'Analisis Sel', 'evaluation' => 'Evaluasi Model', 'gradcam' => 'Grad-CAM', 'about' => 'Tentang'] as $name => $label)
                <a class="nav-link {{ request()->routeIs($name) ? 'active' : '' }}" href="{{ route($name) }}" @if(request()->routeIs($name)) aria-current="page" @endif>{{ $label }}</a>
            @endforeach
        </nav>
        <a class="header-action" href="{{ route('analysis') }}" aria-label="Mulai analisis gambar"><svg><use href="#i-arrow"/></svg></a>
    </div>
</header>
<main id="main-content" tabindex="-1">@yield('content')</main>
<footer class="site-footer">
    <div class="footer-inner">
        <div class="footer-invitation"><div><span class="eyebrow">MASIH ADA BANYAK HAL UNTUK DIKENALI</span><h2>Rasa ingin tahu, <em>bertemu wawasan.</em></h2></div><a class="footer-cta" href="{{ route('analysis') }}">Eksplorasi sel <svg><use href="#i-arrow"/></svg></a></div>
        <div class="footer-grid">
            <div class="footer-story"><a class="brand" href="{{ route('home') }}"><span class="brand-icon"><svg><use href="#i-cell"/></svg></span>Leuko<span>Lab</span></a><p>Melihat lebih dekat. Memahami lebih jauh.<br>Ruang eksplorasi klasifikasi sel darah putih melalui deep learning.</p><div class="footer-palette" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div>
            <nav class="footer-links" aria-label="Navigasi footer"><h3>Jelajahi LeukoLab</h3>@foreach(['home' => 'Beranda', 'analysis' => 'Analisis Sel', 'evaluation' => 'Evaluasi Model', 'gradcam' => 'Grad-CAM', 'about' => 'Tentang'] as $name => $label)<a href="{{ route($name) }}">{{ $label }} <span aria-hidden="true">↗</span></a>@endforeach</nav>
            <div class="footer-project"><h3>Tentang ruang ini</h3><p>Proyek UAP Machine Learning untuk mengeksplorasi CNN dan MobileNetV2 pada empat kelas sel darah putih.</p><span class="footer-badge"><i></i> Dibangun untuk belajar</span><p class="footer-disclaimer">Untuk eksplorasi akademik, bukan diagnosis medis.</p></div>
        </div>
        <div class="footer-bottom"><span>© {{ date('Y') }} LeukoLab. Setiap sel punya cerita.</span><a href="#main-content">Kembali ke atas ↑</a></div>
    </div>
</footer>
<dialog id="image-dialog"><button class="dialog-close" aria-label="Tutup gambar">×</button><img id="dialog-image" alt="Visualisasi evaluasi diperbesar"></dialog>
</body></html>
