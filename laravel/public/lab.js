const $ = (selector) => document.querySelector(selector);

const MODEL_CONFIG = {
    CNN: { url: '/models/cnn/model.json', cache: 'indexeddb://leukolab-cnn-v1', layer: 'last_conv', size: 1574757 },
    MobileNetV2: { url: '/models/mobilenetv2/model.json', cache: 'indexeddb://leukolab-mobilenetv2-original-v1', layer: 'out_relu', size: 9162917 },
};
const CLASSES = ['eosinophil', 'lymphocyte', 'monocyte', 'neutrophil'];
const browserModels = new Map();
const modelLoads = new Map();

function formatModelSize(bytes) {
    return `${(bytes / 1024 / 1024).toFixed(2).replace('.', ',')} MB`;
}

function updateModelDownload(name, state, fraction = 0) {
    const card = $('#model-download-card');
    if (!card) return;
    const config = MODEL_CONFIG[name];
    const percent = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    const title = $('#model-download-title');
    const detail = $('#model-download-detail');
    const icon = $('#model-download-icon');
    const size = $('#model-download-size');
    const bar = $('#model-progress-bar');
    card.hidden = false;
    size.textContent = formatModelSize(config.size);
    bar.style.width = `${state === 'checking' ? 18 : percent}%`;
    card.dataset.state = state;
    if (state === 'checking') {
        icon.textContent = '…'; title.textContent = `Memeriksa model ${name}`; detail.textContent = 'Mengecek apakah model sudah tersimpan di perangkat.';
    } else if (state === 'downloading') {
        icon.textContent = '↓'; title.textContent = `Mengunduh model ${name}`; detail.textContent = `${percent}% · sekitar ${formatModelSize(config.size)} sekali unduh`;
    } else if (state === 'preparing') {
        icon.textContent = '...'; title.textContent = `Menyiapkan model ${name}`; detail.textContent = 'Model sudah terunduh, menyiapkan mesin prediksi.';
    } else if (state === 'cached') {
        icon.textContent = '✓'; title.textContent = `Model ${name} siap dari cache`; detail.textContent = `Tidak mengunduh ulang · ${formatModelSize(config.size)} sudah tersimpan di perangkat.`;
    } else if (state === 'error') {
        icon.textContent = '!'; title.textContent = `Model ${name} belum siap`; detail.textContent = 'Periksa koneksi lalu coba analisis kembali.';
    } else {
        icon.textContent = '✓'; title.textContent = `Model ${name} berhasil disimpan`; detail.textContent = `${formatModelSize(config.size)} sudah tersimpan di cache perangkat.`;
    }
}

function setServiceStatus(message, online = true) {
    const status = $('#service-status');
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('online', online);
}

async function loadBrowserModel(name, onProgress = () => {}) {
    if (browserModels.has(name)) return {...browserModels.get(name), source: 'memori perangkat'};
    if (modelLoads.has(name)) return modelLoads.get(name);
    const load = (async () => {
        if (!window.tf) throw new Error('Library model belum selesai dimuat. Muat ulang halaman lalu coba kembali.');
        // WebGL is considerably faster for MobileNetV2 than the CPU backend.
        // Keep CPU as a fallback for devices without usable WebGL support.
        try {
            if (tf.findBackend?.('webgl')) await tf.setBackend('webgl');
        } catch (e) {
            console.warn('WebGL tidak tersedia, memakai backend default:', e);
        }
        await tf.ready();
        window.__tfBackend = tf.getBackend();
        const config = MODEL_CONFIG[name];
        window.__modelStep = 'tf-ready';
        const saved = await tf.io.listModels();
        let model;
        let source = 'unduhan pertama';
        if (saved[config.cache]) {
            try {
                model = await tf.loadLayersModel(config.cache);
                source = 'cache perangkat';
            } catch (e) {
                console.warn('Cache model rusak, mengunduh ulang:', e);
                try { await tf.io.removeModel(config.cache); } catch (removeError) { console.warn(removeError); }
                onProgress(0);
                model = await tf.loadLayersModel(config.url, {onProgress});
                source = 'unduhan ulang';
            }
        } else {
            model = await tf.loadLayersModel(config.url, {onProgress});
            try { await model.save(config.cache); } catch (e) { console.warn('Cache IndexedDB tidak tersedia:', e); }
        }
        window.__modelStep = 'model-loaded';
        model.trainable = false;
        const convLayer = model.getLayer(config.layer);
        const classifier = model.layers[model.layers.length - 1];
        const convIndex = model.layers.indexOf(convLayer);
        window.__modelStep = `layers-${model.layers.length}-conv-${convIndex}`;
        const [kernel, bias] = classifier.getWeights();
        const entry = {model, before: model.layers.slice(1, convIndex), convLayer, after: model.layers.slice(convIndex + 1, -1), kernel, bias, layer: config.layer, source};
        browserModels.set(name, entry);
        return entry;
    })();
    modelLoads.set(name, load);
    try { return await load; } finally { modelLoads.delete(name); }
}

function imageDataUrl(image) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 224;
    canvas.getContext('2d').drawImage(image, 0, 0, 224, 224);
    return canvas.toDataURL('image/png');
}

function heatmapDataUrl(inputImage, heatmapTensor, hasSignal = true) {
    const heatmap = Array.isArray(heatmapTensor) ? heatmapTensor : heatmapTensor.dataSync();
    const source = document.createElement('canvas');
    source.width = source.height = 224;
    const sourceContext = source.getContext('2d');
    sourceContext.drawImage(inputImage, 0, 0, 224, 224);
    const original = sourceContext.getImageData(0, 0, 224, 224);
    const output = new ImageData(224, 224);
    for (let i = 0; i < heatmap.length; i++) {
        const value = Math.max(0, Math.min(1, heatmap[i]));
        const stops = [[0, 0, 96], [0, 35, 255], [0, 225, 255], [255, 240, 0], [230, 0, 0]];
        const segment = Math.min(3, Math.floor(value * 4));
        const stop = value * 4 - segment;
        const left = stops[segment];
        const right = stops[segment + 1];
        const alpha = hasSignal ? 0.55 : 0;
        const pixel = i * 4;
        for (let c = 0; c < 3; c++) {
            const color = left[c] + (right[c] - left[c]) * stop;
            output.data[pixel + c] = Math.round(original.data[pixel + c] * (1 - alpha) + color * alpha);
        }
        output.data[pixel + 3] = 255;
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 224;
    canvas.getContext('2d').putImageData(output, 0, 0);
    return canvas.toDataURL('image/png');
}

function makeGradcam(entry, inputTensor, index, image) {
    return tf.tidy(() => {
        let activations = inputTensor;
        for (const layer of entry.before) activations = layer.apply(activations, {training: false});
        activations = entry.convLayer.apply(activations, {training: false});
        const score = (activation) => {
            let features = activation;
            for (const layer of entry.after) features = layer.apply(features, {training: false});
            return features.matMul(entry.kernel).add(entry.bias).slice([0, index], [1, 1]).squeeze();
        };
        const gradients = tf.grad(score)(activations);
        const weights = gradients.mean([1, 2]);
        const weighted = activations.mul(weights.expandDims(1).expandDims(1)).sum(3).relu().squeeze();
        const peak = weighted.max().dataSync()[0];
        const heatmap = peak > 0 ? weighted.div(peak).expandDims(-1) : weighted.expandDims(-1);
        const resized = tf.image.resizeBilinear(heatmap, [224, 224]).squeeze();
        const inputImage = imageDataUrl(image);
        const overlay = heatmapDataUrl(image, resized);
        return {
            status: peak > 0 ? 'ready' : 'no_positive_signal',
            layer: entry.layer,
            class_index: index,
            input_image: inputImage,
            overlay,
            heatmap: overlay,
            message: peak > 0
                ? 'Sorotan menunjukkan kontribusi positif relatif untuk kelas prediksi. Warna rosy brown menandai kontribusi lebih tinggi; ini bukan segmentasi sel.'
                : 'Tidak ada aktivasi positif untuk kelas prediksi. Citra ditampilkan tanpa sorotan; hal ini tidak berarti gambar bebas kelainan.',
        };
    });
}

// MobileNetV2 runs in a dedicated worker so TensorFlow and Grad-CAM never
// block the page's main thread. The worker also owns its IndexedDB model cache.
let inferenceWorker = null;
let workerRequestId = 0;
const workerJobs = new Map();

function getInferenceWorker() {
    if (inferenceWorker) return inferenceWorker;
    inferenceWorker = new Worker('/build/predict.worker.js?v=7', {type: 'module'});
    inferenceWorker.addEventListener('message', (event) => {
        const message = event.data || {};
        const job = workerJobs.get(message.requestId);
        if (!job) return;
        if (message.type === 'status') {
            job.onStatus(message.state, message.fraction);
        } else if (message.type === 'prediction') {
            job.predictionResolve(message);
        } else if (message.type === 'gradcam') {
            workerJobs.delete(message.requestId);
            job.gradcamResolve(message.gradcam);
        } else if (message.type === 'gradcam_error') {
            workerJobs.delete(message.requestId);
            job.gradcamReject(new Error(message.message || 'Grad-CAM tidak tersedia.'));
        } else if (message.type === 'error') {
            workerJobs.delete(message.requestId);
            const error = new Error(message.message || 'Worker model gagal memproses gambar.');
            error.stack = message.stack || error.stack;
            job.predictionReject(error);
            job.gradcamReject(error);
        }
    });
    inferenceWorker.addEventListener('error', (event) => {
        const location = event.filename ? ` (${event.filename}:${event.lineno || 0}:${event.colno || 0})` : '';
        const error = new Error(`${event.message || 'Worker model tidak dapat dijalankan.'}${location}`);
        for (const job of workerJobs.values()) {
            job.predictionReject(error);
            job.gradcamReject(error);
        }
        workerJobs.clear();
        inferenceWorker = null;
    });
    return inferenceWorker;
}

function runWorkerInference(name, image, onStatus) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 224;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.drawImage(image, 0, 0, 224, 224);
    const pixels = context.getImageData(0, 0, 224, 224).data.slice().buffer;
    const requestId = ++workerRequestId;
    let predictionResolve, predictionReject, gradcamResolve, gradcamReject;
    const prediction = new Promise((resolve, reject) => { predictionResolve = resolve; predictionReject = reject; });
    const gradcam = new Promise((resolve, reject) => { gradcamResolve = resolve; gradcamReject = reject; });
    // Prevent an unhandled rejection if the worker fails before the caller
    // has attached the background Grad-CAM handler.
    gradcam.catch(() => {});
    workerJobs.set(requestId, {onStatus, predictionResolve, predictionReject, gradcamResolve, gradcamReject});
    getInferenceWorker().postMessage({requestId, name, pixels}, [pixels]);
    return {prediction, gradcam};
}

function renderWorkerGradcam(payload, image) {
    const inputImage = imageDataUrl(image);
    const overlay = heatmapDataUrl(image, payload.heatmap, payload.status === 'ready');
    return {...payload, input_image: inputImage, overlay, heatmap: overlay};
}

function predictionSummary(name, scores) {
    const index = scores.indexOf(Math.max(...scores));
    const probabilities = CLASSES.map((label, i) => ({label, score: scores[i]}));
    const container = $('#probability-bars');
    container.replaceChildren();
    $('#prediction-label').textContent = CLASSES[index];
    $('#prediction-meta').textContent = `${name} - ${(scores[index] * 100).toFixed(2)}% probabilitas - Grad-CAM sedang dihitung...`;
    probabilities.forEach(item => {
        const row = document.createElement('div'); row.className = 'probability-row' + (item.label === CLASSES[index] ? ' winner' : '');
        const heading = document.createElement('div'); heading.className = 'probability-heading';
        const label = document.createElement('span'); label.textContent = item.label;
        const value = document.createElement('strong'); value.textContent = `${(item.score * 100).toFixed(2)}%`;
        heading.append(label, value);
        const track = document.createElement('div'); track.className = 'probability-track';
        const fill = document.createElement('div'); fill.className = 'probability-fill'; fill.style.width = `${Math.max(0, Math.min(100, item.score * 100))}%`;
        track.append(fill); row.append(heading, track); container.append(row);
    });
    $('#result-empty').hidden = true;
    $('#result-content').hidden = false;
    $('#result-tag').textContent = 'PREDIKSI SIAP';
    return {index, probabilities};
}

function createClientReport(result) {
    if (!window.jspdf?.jsPDF) throw new Error('Library laporan PDF belum tersedia.');
    const pdf = new window.jspdf.jsPDF({unit: 'pt', format: 'a4'});
    const width = pdf.internal.pageSize.getWidth();
    const height = pdf.internal.pageSize.getHeight();
    pdf.setFillColor('#F7F4D5'); pdf.rect(0, 0, width, height, 'F');
    pdf.setFillColor('#0A3323'); pdf.rect(0, 0, width, 106, 'F');
    pdf.setTextColor('#F7F4D5'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(24); pdf.text('LeukoLab', 36, 40);
    pdf.setTextColor('#D3968C'); pdf.setFontSize(11); pdf.text('LAPORAN ANALISIS SEL DARAH PUTIH', 36, 64);
    pdf.setTextColor('#F7F4D5'); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.text('Prediksi model dan visualisasi Grad-CAM', 36, 84);
    pdf.setTextColor('#105666'); pdf.setFontSize(9); pdf.text(new Intl.DateTimeFormat('id-ID', {dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Jakarta'}).format(new Date(result.analyzed_at)) + ' WIB', 36, 714);
    pdf.text('ID: ' + result.analysis_id, 330, 714); pdf.text('Berkas: ' + result.filename, 36, 702);
    pdf.setFillColor('#839958'); pdf.roundedRect(36, 600, width - 72, 64, 9, 9, 'F');
    pdf.setTextColor('#0A3323'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text('PREDIKSI KELAS', 50, 646);
    pdf.setFontSize(23); pdf.text(result.label[0].toUpperCase() + result.label.slice(1), 50, 620);
    pdf.setFontSize(14); pdf.text(`${(result.confidence * 100).toFixed(2)}% probabilitas`, 325, 637);
    pdf.setFontSize(10); pdf.text(`${result.model} | ${(result.elapsed_ms / 1000).toFixed(2)} detik`, 325, 619);
    pdf.setTextColor('#105666'); pdf.setFontSize(9); pdf.text('CITRA INPUT MODEL', 36, 578); pdf.text('GRAD-CAM KELAS PREDIKSI', 306, 578);
    pdf.addImage(result.gradcam.input_image, 'PNG', 36, 382, 182, 182); pdf.addImage(result.gradcam.overlay, 'PNG', 306, 382, 182, 182);
    pdf.text('RGB, 224 x 224 piksel', 36, 366); pdf.text('Lapisan: ' + result.gradcam.layer, 306, 366);
    pdf.text('PROBABILITAS EMPAT KELAS', 36, 294); pdf.setFont('helvetica', 'normal');
    result.probabilities.forEach((item, row) => {
        const y = 272 - row * 26; pdf.setTextColor('#0A3323'); pdf.text(item.label[0].toUpperCase() + item.label.slice(1), 36, y);
        pdf.setFillColor('#E1E0BA'); pdf.roundedRect(165, y - 7, 302, 8, 4, 4, 'F');
        pdf.setFillColor(item.label === result.label ? '#0A3323' : '#839958'); pdf.rect(165, y - 7, 302 * item.score, 8, 'F');
        pdf.text(`${(item.score * 100).toFixed(2)}%`, 492, y);
    });
    pdf.setTextColor('#105666'); pdf.setFontSize(9); pdf.text('Untuk eksplorasi akademik, bukan diagnosis medis.', 36, 120);
    pdf.save(result.report.filename);
}

if ($('#prediction-form')) {
    const form = $('#prediction-form'), input = $('#image-input'), submit = $('#analyze-button');
    let file = null, previewUrl = null, latestResult = null, busy = false;
    const error = (message) => { $('#prediction-error').textContent = message; $('#prediction-error').hidden = !message; };
    function resetResult() {
        latestResult = null;
        $('#result-content').hidden = true; $('#result-empty').hidden = false; $('#result-tag').textContent = 'MENUNGGU INPUT';
        $('#analysis-report').hidden = true; $('#download-report').disabled = true; $('#report-error').hidden = true;
        $('#result-gradcam').hidden = true; $('#gradcam-unavailable').hidden = true;
        for (const selector of ['#gradcam-input', '#gradcam-overlay']) $(selector).removeAttribute('src');
        for (const selector of ['#input-detail', '#gradcam-detail']) $(selector).dataset.lightbox = '';
        $('#dialog-image').removeAttribute('src');
    }
    function renderReport(payload) {
        $('#report-file').textContent = payload.filename || file.name;
        $('#report-date').textContent = new Intl.DateTimeFormat('id-ID', {dateStyle: 'long', timeStyle: 'medium', timeZone: 'Asia/Jakarta'}).format(new Date(payload.analyzed_at)) + ' WIB';
        $('#report-model').textContent = payload.model; $('#report-prediction').textContent = `${payload.label} · ${(payload.confidence * 100).toFixed(2)}%`;
        $('#report-id').textContent = `ID analisis: ${payload.analysis_id}`; $('#analysis-report').hidden = false; $('#report-error').hidden = true; $('#download-report').disabled = false;
    }
    function selectFile(candidate) {
        if (busy || !candidate) return;
        error(''); resetResult(); file = null; submit.disabled = true;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        $('#image-preview').hidden = true; $('#file-label').hidden = true; $('#upload-placeholder').hidden = false;
        if (!['image/jpeg', 'image/png'].includes(candidate.type)) return error('Gunakan gambar JPG atau PNG.');
        if (candidate.size > 8 * 1024 * 1024) return error('Ukuran gambar maksimal 8 MB.');
        previewUrl = URL.createObjectURL(candidate); const preview = $('#image-preview');
        preview.onload = () => {
            if (preview.naturalWidth * preview.naturalHeight > 25000000 || Math.max(preview.naturalWidth, preview.naturalHeight) > 10000) {
                preview.hidden = true; $('#upload-placeholder').hidden = false; return error('Gunakan gambar maksimal 25 megapiksel dan 10.000 piksel per sisi.');
            }
            file = candidate; submit.disabled = false; preview.hidden = false; $('#upload-placeholder').hidden = true;
            $('#file-label').textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB · klik untuk mengganti`; $('#file-label').hidden = false;
        };
        preview.onerror = () => { error('File gambar tidak dapat dibaca.'); preview.hidden = true; $('#upload-placeholder').hidden = false; }; preview.src = previewUrl;
    }
    input.addEventListener('change', () => selectFile(input.files[0]));
    form.querySelectorAll('[name=model]').forEach(r => r.addEventListener('change', resetResult));
    const dropzone = $('#dropzone');
    ['dragenter', 'dragover'].forEach(event => dropzone.addEventListener(event, e => { e.preventDefault(); if (!busy) dropzone.classList.add('dragging'); }));
    ['dragleave', 'drop'].forEach(event => dropzone.addEventListener(event, e => { e.preventDefault(); dropzone.classList.remove('dragging'); }));
    dropzone.addEventListener('drop', e => selectFile(e.dataTransfer.files[0]));
    form.addEventListener('submit', async e => {
        e.preventDefault(); if (!file || busy) return;
        busy = true; error(''); resetResult(); submit.disabled = true; input.disabled = true; form.querySelectorAll('[name=model]').forEach(r => r.disabled = true);
        const name = form.querySelector('[name=model]:checked').value; const started = performance.now();
        updateModelDownload(name, 'checking'); submit.querySelector('span').textContent = 'Memuat model di perangkat…'; $('#result-tag').textContent = 'MODEL SEDANG DIMUAT';
        const temporaryTensors = [];
        try {
            if (MODEL_CONFIG[name]) {
                const task = runWorkerInference(name, $('#image-preview'), (state, fraction) => {
                    if (state === 'checking') updateModelDownload(name, 'checking');
                    else if (state === 'downloading') updateModelDownload(name, 'downloading', fraction);
                    else if (state === 'preparing') updateModelDownload(name, 'preparing', fraction);
                    else if (state === 'cached') updateModelDownload(name, 'cached', 1);
                    else if (state === 'ready') updateModelDownload(name, 'ready', 1);
                });
                const prediction = await task.prediction;
                updateModelDownload(name, 'cached', 1);
                const {scores, index} = prediction;
                const summary = predictionSummary(name, scores);
                const analysisId = window.crypto?.randomUUID ? crypto.randomUUID().replaceAll('-', '').slice(0, 16) : `${Date.now()}${Math.random().toString(16).slice(2, 8)}`;
                const inputSnapshot = imageDataUrl($('#image-preview'));
                latestResult = {
                    model: name,
                    label: CLASSES[index],
                    confidence: scores[index],
                    probabilities: summary.probabilities,
                    elapsed_ms: Math.round(performance.now() - started),
                    input_size: [224, 224],
                    analysis_id: analysisId,
                    analyzed_at: new Date().toISOString(),
                    filename: file.name,
                    gradcam: {status: 'pending', layer: MODEL_CONFIG[name].layer, input_image: inputSnapshot, overlay: inputSnapshot, heatmap: inputSnapshot, message: 'Grad-CAM sedang dihitung.'},
                    report: {status: 'ready', mime_type: 'application/pdf', filename: `leukolab-${name}-${Date.now()}.pdf`},
                };
                $('#result-tag').textContent = 'ANALISIS SELESAI';
                $('#gradcam-unavailable').textContent = 'Prediksi sudah siap. Grad-CAM sedang diproses di latar belakang...';
                $('#gradcam-unavailable').hidden = false;
                renderReport(latestResult);
                submit.querySelector('span').textContent = 'Analisis gambar lagi';

                task.gradcam.then(payload => {
                    if (!latestResult || latestResult.analysis_id !== analysisId) return;
                    const gradcam = renderWorkerGradcam(payload, $('#image-preview'));
                    latestResult.gradcam = gradcam;
                    latestResult.elapsed_ms = Math.round(performance.now() - started);
                    latestResult.report.status = 'ready';
                    $('#prediction-meta').textContent = `${latestResult.model} - ${(latestResult.confidence * 100).toFixed(2)}% probabilitas - ${(latestResult.elapsed_ms / 1000).toFixed(2)} detik`;
                    $('#gradcam-input').src = gradcam.input_image;
                    $('#gradcam-overlay').src = gradcam.overlay;
                    $('#input-detail').dataset.lightbox = gradcam.input_image;
                    $('#gradcam-detail').dataset.lightbox = gradcam.overlay;
                    $('#gradcam-target').textContent = `${latestResult.label} - ${name} - lapisan ${gradcam.layer}`;
                    $('#gradcam-message').textContent = gradcam.message;
                    $('#gradcam-legend').hidden = gradcam.status !== 'ready';
                    $('#gradcam-unavailable').hidden = true;
                    $('#result-gradcam').hidden = false;
                    renderReport(latestResult);
                }).catch(gradcamError => {
                    console.error(gradcamError);
                    if (latestResult && latestResult.analysis_id === analysisId) {
                        const fallbackImage = imageDataUrl($('#image-preview'));
                        latestResult.gradcam = {status: 'unavailable', layer: MODEL_CONFIG[name].layer, input_image: fallbackImage, overlay: fallbackImage, heatmap: fallbackImage, message: 'Grad-CAM tidak tersedia pada perangkat ini.'};
                        latestResult.report.status = 'ready';
                        $('#gradcam-unavailable').textContent = 'Prediksi berhasil, tetapi Grad-CAM tidak dapat dihitung pada perangkat ini.';
                        $('#gradcam-unavailable').hidden = false;
                        renderReport(latestResult);
                    }
                });
                return;
            }
            const entry = await loadBrowserModel(name, fraction => updateModelDownload(name, 'downloading', fraction));
            updateModelDownload(name, ['cache perangkat', 'memori perangkat'].includes(entry.source) ? 'cached' : 'ready', 1);
            const inputTensor = tf.tidy(() => tf.browser.fromPixels($('#image-preview')).resizeBilinear([224, 224]).toFloat().expandDims(0));
            const predictionTensor = entry.model.predict(inputTensor);
            temporaryTensors.push(inputTensor, predictionTensor);
            const scores = Array.from(await predictionTensor.data());
            const index = scores.indexOf(Math.max(...scores)); const probabilities = CLASSES.map((label, i) => ({label, score: scores[i]}));
            // Paint the fast prediction before the more expensive explanation.
            $('#prediction-label').textContent = CLASSES[index];
            $('#prediction-meta').textContent = `${name} - ${(scores[index] * 100).toFixed(2)}% probabilitas - Grad-CAM sedang dihitung...`;
            $('#prediction-meta').textContent = `${name} Â· ${(scores[index] * 100).toFixed(2)}% probabilitas Â· Grad-CAM sedang dihitungâ€¦`;
            $('#prediction-meta').textContent = `${name} - ${(scores[index] * 100).toFixed(2)}% probabilitas - Grad-CAM sedang dihitung...`;
            const quickContainer = $('#probability-bars'); quickContainer.replaceChildren();
            probabilities.forEach(item => { const row = document.createElement('div'); row.className = 'probability-row' + (item.label === CLASSES[index] ? ' winner' : ''); const heading = document.createElement('div'); heading.className = 'probability-heading'; const label = document.createElement('span'); label.textContent = item.label; const value = document.createElement('strong'); value.textContent = `${(item.score * 100).toFixed(2)}%`; heading.append(label, value); const track = document.createElement('div'); track.className = 'probability-track'; const fill = document.createElement('div'); fill.className = 'probability-fill'; fill.style.width = `${Math.max(0, Math.min(100, item.score * 100))}%`; track.append(fill); row.append(heading, track); quickContainer.append(row); });
            $('#result-empty').hidden = true; $('#result-content').hidden = false; $('#result-tag').textContent = 'PREDIKSI SIAP'; submit.querySelector('span').textContent = 'Membuat Grad-CAMâ€¦';
            submit.querySelector('span').textContent = 'Membuat Grad-CAM...';
            if (name === 'MobileNetV2') {
                const analysisId = window.crypto?.randomUUID ? crypto.randomUUID().replaceAll('-', '').slice(0, 16) : `${Date.now()}${Math.random().toString(16).slice(2, 8)}`;
                const filename = file.name;
                latestResult = {model: name, label: CLASSES[index], confidence: scores[index], probabilities, elapsed_ms: Math.round(performance.now() - started), input_size: [224, 224], analysis_id: analysisId, analyzed_at: new Date().toISOString(), filename, gradcam: {status: 'pending', layer: entry.layer, message: 'Grad-CAM sedang dihitung.'}, report: {status: 'pending', mime_type: 'application/pdf', filename: `leukolab-${name}-${Date.now()}.pdf`}};
                $('#result-tag').textContent = 'ANALISIS SELESAI'; $('#gradcam-unavailable').textContent = 'Prediksi sudah siap. Grad-CAM sedang diproses di latar belakang...'; $('#gradcam-unavailable').hidden = false;
                setTimeout(async () => {
                    try {
                        const gradcam = makeGradcam(entry, inputTensor, index, $('#image-preview'));
                        if (!latestResult || latestResult.analysis_id !== analysisId) return;
                        latestResult.gradcam = gradcam; latestResult.elapsed_ms = Math.round(performance.now() - started); latestResult.report.status = 'ready'; $('#prediction-meta').textContent = `${latestResult.model} - ${(latestResult.confidence * 100).toFixed(2)}% probabilitas - ${(latestResult.elapsed_ms / 1000).toFixed(2)} detik`;
                        $('#gradcam-input').src = gradcam.input_image; $('#gradcam-overlay').src = gradcam.overlay; $('#input-detail').dataset.lightbox = gradcam.input_image; $('#gradcam-detail').dataset.lightbox = gradcam.overlay; $('#gradcam-target').textContent = `${latestResult.label} Â· ${name} Â· lapisan ${gradcam.layer}`; $('#gradcam-message').textContent = gradcam.message; $('#gradcam-legend').hidden = gradcam.status !== 'ready'; $('#gradcam-unavailable').hidden = true; $('#result-gradcam').hidden = false; renderReport(latestResult);
                    } catch (gradcamError) {
                        console.error(gradcamError);
                        if (latestResult && latestResult.analysis_id === analysisId) { latestResult.gradcam = {status: 'unavailable', layer: entry.layer, message: 'Grad-CAM tidak tersedia pada perangkat ini.'}; $('#gradcam-unavailable').textContent = 'Prediksi berhasil, tetapi Grad-CAM tidak dapat dihitung pada perangkat ini.'; $('#gradcam-unavailable').hidden = false; }
                    } finally { temporaryTensors.forEach(tensor => tensor.dispose()); temporaryTensors.length = 0; }
                }, 0);
                return;
            }
            await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
            const gradcam = makeGradcam(entry, inputTensor, index, $('#image-preview'));
            temporaryTensors.forEach(tensor => tensor.dispose()); temporaryTensors.length = 0;
            const analysisId = window.crypto?.randomUUID ? crypto.randomUUID().replaceAll('-', '').slice(0, 16) : `${Date.now()}${Math.random().toString(16).slice(2, 8)}`;
            latestResult = {model: name, label: CLASSES[index], confidence: scores[index], probabilities, elapsed_ms: Math.round(performance.now() - started), input_size: [224, 224], analysis_id: analysisId, analyzed_at: new Date().toISOString(), filename: file.name, gradcam, report: {status: 'ready', mime_type: 'application/pdf', filename: `leukolab-${name}-${Date.now()}.pdf`}};
            $('#prediction-label').textContent = latestResult.label; $('#prediction-meta').textContent = `${latestResult.model} · ${(latestResult.confidence * 100).toFixed(2)}% probabilitas · ${(latestResult.elapsed_ms / 1000).toFixed(2)} detik`;
            const container = $('#probability-bars'); container.replaceChildren();
            probabilities.forEach(item => { const row = document.createElement('div'); row.className = 'probability-row' + (item.label === latestResult.label ? ' winner' : ''); const heading = document.createElement('div'); heading.className = 'probability-heading'; const label = document.createElement('span'); label.textContent = item.label; const value = document.createElement('strong'); value.textContent = `${(item.score * 100).toFixed(2)}%`; heading.append(label, value); const track = document.createElement('div'); track.className = 'probability-track'; const fill = document.createElement('div'); fill.className = 'probability-fill'; fill.style.width = `${Math.max(0, Math.min(100, item.score * 100))}%`; track.append(fill); row.append(heading, track); container.append(row); });
            $('#gradcam-input').src = gradcam.input_image; $('#gradcam-overlay').src = gradcam.overlay; $('#input-detail').dataset.lightbox = gradcam.input_image; $('#gradcam-detail').dataset.lightbox = gradcam.overlay; $('#gradcam-target').textContent = `${latestResult.label} · ${name} · lapisan ${gradcam.layer}`; $('#gradcam-message').textContent = gradcam.message; $('#gradcam-legend').hidden = gradcam.status !== 'ready'; $('#result-gradcam').hidden = false;
            renderReport(latestResult); $('#result-empty').hidden = true; $('#result-content').hidden = false; $('#result-tag').textContent = 'ANALISIS SELESAI'; submit.querySelector('span').textContent = 'Analisis gambar lagi';
        } catch (e) { temporaryTensors.forEach(tensor => tensor.dispose()); temporaryTensors.length = 0; updateModelDownload(name, 'error'); window.__lastInferenceError = e.stack || String(e); console.error(e); error(e.message || 'Prediksi browser gagal.'); $('#result-tag').textContent = 'ANALISIS GAGAL'; }
        finally { busy = false; submit.disabled = !file; input.disabled = false; form.querySelectorAll('[name=model]').forEach(r => r.disabled = false); if ($('#result-tag').textContent !== 'ANALISIS SELESAI') submit.querySelector('span').textContent = 'Analisis gambar'; }
    });
    $('#download-result').addEventListener('click', () => { if (!latestResult) return; const {report, ...result} = latestResult; const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'})); const a = document.createElement('a'); a.href = url; a.download = `leukolab-${latestResult.model}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
    $('#download-report').addEventListener('click', () => { if (!latestResult) return; try { createClientReport(latestResult); } catch (e) { $('#report-error').textContent = e.message; $('#report-error').hidden = false; } });
}

document.querySelectorAll('[data-chart-model]').forEach(button => button.addEventListener('click', () => { document.querySelectorAll('[data-chart-model]').forEach(b => { b.classList.toggle('selected', b === button); b.setAttribute('aria-pressed', String(b === button)); }); document.querySelectorAll('[data-model]').forEach(chart => chart.hidden = chart.dataset.model !== button.dataset.chartModel); document.querySelectorAll('.chart-model-label').forEach(label => label.textContent = button.dataset.chartModel); }));
const dialog = $('#image-dialog');
document.querySelectorAll('[data-lightbox]').forEach(button => button.addEventListener('click', () => { $('#dialog-image').src = button.dataset.lightbox; $('#dialog-image').alt = button.getAttribute('aria-label'); dialog.showModal(); }));
$('.dialog-close').addEventListener('click', () => dialog.close()); dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
if ($('#service-status')) setServiceStatus('Model browser siap · dimuat saat analisis');
const menuToggle = $('.menu-toggle'), mainNav = $('#main-nav');
function closeMenu() { menuToggle.setAttribute('aria-expanded', 'false'); mainNav.classList.remove('is-open'); }
menuToggle.addEventListener('click', () => { const expanded = menuToggle.getAttribute('aria-expanded') !== 'true'; menuToggle.setAttribute('aria-expanded', String(expanded)); mainNav.classList.toggle('is-open', expanded); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && mainNav.classList.contains('is-open')) { closeMenu(); menuToggle.focus(); } });
document.addEventListener('click', e => { if (!e.target.closest('.nav-container')) closeMenu(); });
matchMedia('(min-width: 901px)').addEventListener('change', e => { if (e.matches) closeMenu(); });
