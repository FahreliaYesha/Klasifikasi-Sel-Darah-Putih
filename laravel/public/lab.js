const $ = (selector) => document.querySelector(selector);
if ($('#prediction-form')) {
const form = $('#prediction-form'), input = $('#image-input'), submit = $('#analyze-button');
let file = null, previewUrl = null, latestResult = null, reportUrl = null, busy = false;
const error = (message) => { $('#prediction-error').textContent = message; $('#prediction-error').hidden = !message; };
function resetResult() {
    latestResult = null;
    if (reportUrl) URL.revokeObjectURL(reportUrl);
    reportUrl = null;
    $('#result-content').hidden = true; $('#result-empty').hidden = false; $('#result-tag').textContent = 'MENUNGGU INPUT';
    $('#analysis-report').hidden = true; $('#download-report').disabled = true; $('#report-error').hidden = true;
    $('#result-gradcam').hidden = true; $('#gradcam-unavailable').hidden = true;
    for (const selector of ['#gradcam-input', '#gradcam-overlay']) $(selector).removeAttribute('src');
    for (const selector of ['#input-detail', '#gradcam-detail']) $(selector).dataset.lightbox = '';
    $('#dialog-image').removeAttribute('src');
}
function renderReport(payload) {
    $('#report-file').textContent = payload.filename || file.name;
    $('#report-date').textContent = payload.analyzed_at ? new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Jakarta'
    }).format(new Date(payload.analyzed_at)) + ' WIB' : '—';
    $('#report-model').textContent = payload.model;
    $('#report-prediction').textContent = `${payload.label} · ${(payload.confidence * 100).toFixed(2)}%`;
    $('#report-id').textContent = payload.analysis_id ? `ID analisis: ${payload.analysis_id}` : '';
    $('#analysis-report').hidden = false;
    try {
        if (payload.report?.status !== 'ready' || payload.report.mime_type !== 'application/pdf') {
            throw new Error(payload.report?.message || 'Laporan PDF belum tersedia. Mulai ulang layanan Python lalu analisis kembali.');
        }
        const bytes = Uint8Array.from(atob(payload.report.content_base64), c => c.charCodeAt(0));
        if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('Laporan PDF tidak valid. Coba analisis kembali.');
        reportUrl = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
        $('#download-report').disabled = false;
    } catch (e) {
        $('#report-error').textContent = e.message; $('#report-error').hidden = false;
    }
}
function selectFile(candidate) {
    if (busy || !candidate) return;
    error(''); resetResult(); file = null; submit.disabled = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    $('#image-preview').hidden = true; $('#file-label').hidden = true; $('#upload-placeholder').hidden = false;
    if (!['image/jpeg', 'image/png'].includes(candidate.type)) return error('Gunakan gambar JPG atau PNG.');
    if (candidate.size > 8 * 1024 * 1024) return error('Ukuran gambar maksimal 8 MB.');
    previewUrl = URL.createObjectURL(candidate);
    const preview = $('#image-preview');
    preview.onload = () => {
        if (preview.naturalWidth * preview.naturalHeight > 25000000 || Math.max(preview.naturalWidth, preview.naturalHeight) > 10000) {
            preview.hidden = true; $('#upload-placeholder').hidden = false; return error('Gunakan gambar maksimal 25 megapiksel dan 10.000 piksel per sisi.');
        }
        file = candidate; submit.disabled = false; preview.hidden = false; $('#upload-placeholder').hidden = true;
        $('#file-label').textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB · klik untuk mengganti`; $('#file-label').hidden = false;
    };
    preview.onerror = () => { error('File gambar tidak dapat dibaca.'); preview.hidden = true; $('#upload-placeholder').hidden = false; };
    preview.src = previewUrl;
}
input.addEventListener('change', () => selectFile(input.files[0]));
form.querySelectorAll('[name=model]').forEach(r => r.addEventListener('change', resetResult));
const dropzone = $('#dropzone');
['dragenter','dragover'].forEach(event => dropzone.addEventListener(event, e => { e.preventDefault(); if (!busy) dropzone.classList.add('dragging'); }));
['dragleave','drop'].forEach(event => dropzone.addEventListener(event, e => { e.preventDefault(); dropzone.classList.remove('dragging'); }));
dropzone.addEventListener('drop', e => selectFile(e.dataTransfer.files[0]));
form.addEventListener('submit', async e => {
    e.preventDefault(); if (!file || busy) return;
    busy = true; error(''); resetResult(); submit.disabled = true; input.disabled = true;
    form.querySelectorAll('[name=model]').forEach(r => r.disabled = true);
    submit.querySelector('span').textContent = 'Menyiapkan prediksi & Grad-CAM…'; $('#result-tag').textContent = 'MODEL SEDANG BEKERJA';
    const data = new FormData(); data.append('image', file); data.append('model', form.querySelector('[name=model]:checked').value);
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 190000);
    try {
        const response = await fetch('/predict', {method:'POST', body:data, headers:{'Accept':'application/json', 'X-CSRF-TOKEN':$('meta[name=csrf-token]').content}, signal:controller.signal});
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.errors ? Object.values(payload.errors).flat().join(' ') : payload.message || 'Prediksi gagal.');
        latestResult = payload;
        $('#prediction-label').textContent = payload.label;
        $('#prediction-meta').textContent = `${payload.model} · ${(payload.confidence * 100).toFixed(2)}% probabilitas · ${(payload.elapsed_ms / 1000).toFixed(2)} detik`;
        const container = $('#probability-bars'); container.replaceChildren();
        payload.probabilities.forEach(item => {
            const row = document.createElement('div'); row.className = 'probability-row' + (item.label === payload.label ? ' winner' : '');
            const heading = document.createElement('div'); heading.className = 'probability-heading';
            const name = document.createElement('span'); name.textContent = item.label;
            const value = document.createElement('strong'); value.textContent = `${(item.score * 100).toFixed(2)}%`; heading.append(name, value);
            const track = document.createElement('div'); track.className = 'probability-track';
            const fill = document.createElement('div'); fill.className = 'probability-fill'; fill.style.width = `${Math.max(0, Math.min(100, item.score * 100))}%`;
            track.append(fill); row.append(heading, track); container.append(row);
        });
        if (payload.gradcam?.input_image?.startsWith('data:image/png;base64,') && payload.gradcam?.overlay?.startsWith('data:image/png;base64,')) {
            $('#gradcam-input').src = payload.gradcam.input_image;
            $('#gradcam-overlay').src = payload.gradcam.overlay;
            $('#input-detail').dataset.lightbox = payload.gradcam.input_image;
            $('#gradcam-detail').dataset.lightbox = payload.gradcam.overlay;
            $('#gradcam-target').textContent = `${payload.gradcam.label} · ${payload.model} · lapisan ${payload.gradcam.layer}`;
            $('#gradcam-message').textContent = payload.gradcam.message;
            $('#gradcam-legend').hidden = payload.gradcam.status !== 'ready';
            $('#result-gradcam').hidden = false;
        } else { $('#gradcam-unavailable').hidden = false; }
        renderReport(payload);
        $('#result-empty').hidden = true; $('#result-content').hidden = false; $('#result-tag').textContent = 'ANALISIS SELESAI';
    } catch (e) { error(e.name === 'AbortError' ? 'Waktu prediksi habis. Periksa layanan model lalu coba kembali.' : e.message); $('#result-tag').textContent = 'ANALISIS GAGAL'; }
    finally { clearTimeout(timeout); busy = false; submit.disabled = !file; input.disabled = false; form.querySelectorAll('[name=model]').forEach(r => r.disabled = false); submit.querySelector('span').textContent = 'Analisis gambar'; }
});
$('#download-result').addEventListener('click', () => {
    if (!latestResult) return;
    // Keep the JSON export readable; PDF bytes already have their own download.
    const {report, ...result} = latestResult;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], {type:'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = `leukolab-${latestResult.model}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('#download-report').addEventListener('click', () => {
    if (!reportUrl || !latestResult) return;
    const a = document.createElement('a'); a.href = reportUrl;
    a.download = latestResult.report.filename; a.click();
});
}

document.querySelectorAll('[data-chart-model]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-chart-model]').forEach(b => { b.classList.toggle('selected', b === button); b.setAttribute('aria-pressed', String(b === button)); });
    document.querySelectorAll('[data-model]').forEach(chart => chart.hidden = chart.dataset.model !== button.dataset.chartModel);
    document.querySelectorAll('.chart-model-label').forEach(label => label.textContent = button.dataset.chartModel);
}));
const dialog = $('#image-dialog');
document.querySelectorAll('[data-lightbox]').forEach(button => button.addEventListener('click', () => { $('#dialog-image').src = button.dataset.lightbox; $('#dialog-image').alt = button.getAttribute('aria-label'); dialog.showModal(); }));
$('.dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
async function checkHealth() { try { const r = await fetch('/model-status'); const data = await r.json(); const ready = r.ok && data.status === 'online' && Object.values(data.models || {}).every(Boolean); $('#service-status').textContent = ready ? 'Layanan model terhubung' : 'Layanan model belum siap'; $('#service-status').classList.toggle('online', ready); } catch { $('#service-status').textContent = 'Layanan model offline'; } }
if ($('#service-status')) { checkHealth(); setInterval(checkHealth, 30000); }

const menuToggle = $('.menu-toggle'), mainNav = $('#main-nav');
function closeMenu() { menuToggle.setAttribute('aria-expanded', 'false'); mainNav.classList.remove('is-open'); }
menuToggle.addEventListener('click', () => {
    const expanded = menuToggle.getAttribute('aria-expanded') !== 'true';
    menuToggle.setAttribute('aria-expanded', String(expanded));
    mainNav.classList.toggle('is-open', expanded);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && mainNav.classList.contains('is-open')) { closeMenu(); menuToggle.focus(); } });
document.addEventListener('click', e => { if (!e.target.closest('.nav-container')) closeMenu(); });
matchMedia('(min-width: 901px)').addEventListener('change', e => { if (e.matches) closeMenu(); });
