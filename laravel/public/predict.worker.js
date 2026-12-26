const MODEL_CONFIG = {
    CNN: {url: '/models/cnn/model.json', cache: 'indexeddb://leukolab-cnn-v1', layer: 'last_conv'},
    MobileNetV2: {url: '/models/mobilenetv2-q8/model.json', cache: 'indexeddb://leukolab-mobilenetv2-q8-v1', layer: 'out_relu'},
};

const models = new Map();
const modelLoads = new Map();

let bootstrapError = null;
try {
    importScripts('/vendor/tf.min.js');
} catch (error) {
    bootstrapError = error;
}

function sendStatus(requestId, state, fraction = 0) {
    self.postMessage({type: 'status', requestId, state, fraction});
}

async function loadModel(name, requestId) {
    if (models.has(name)) return {...models.get(name), source: 'memori worker'};
    if (modelLoads.has(name)) return modelLoads.get(name);

    const load = (async () => {
        if (bootstrapError) throw new Error(`TensorFlow.js tidak dapat dimuat di Worker: ${bootstrapError.message || bootstrapError}`);
        if (!self.tf) throw new Error('TensorFlow.js tidak ditemukan. Pastikan /vendor/tf.min.js bisa dibuka.');
        await tf.setBackend('cpu');
        await tf.ready();
        const config = MODEL_CONFIG[name];
        sendStatus(requestId, 'checking', 0);
        const saved = await tf.io.listModels();
        let model;
        let source = 'unduhan pertama';

        if (saved[config.cache]) {
            try {
                model = await tf.loadLayersModel(config.cache);
                source = 'cache perangkat';
                sendStatus(requestId, 'cached', 1);
            } catch (error) {
                console.warn('Cache model worker rusak, mengunduh ulang:', error);
                try { await tf.io.removeModel(config.cache); } catch (removeError) { console.warn(removeError); }
                model = await tf.loadLayersModel(config.url, {
                    onProgress: (fraction) => sendStatus(requestId, 'downloading', fraction),
                });
                source = 'unduhan ulang';
            }
        } else {
            model = await tf.loadLayersModel(config.url, {
                onProgress: (fraction) => sendStatus(requestId, 'downloading', fraction),
            });
            // Do not make the first prediction wait for IndexedDB. Saving the
            // cache can be slow on some browsers, while the loaded model is
            // already ready for inference.
            model.save(config.cache).catch((error) => console.warn('Cache IndexedDB worker tidak tersedia:', error));
        }

        model.trainable = false;
        const convLayer = model.getLayer(config.layer);
        const classifier = model.layers[model.layers.length - 1];
        const convIndex = model.layers.indexOf(convLayer);
        const [kernel, bias] = classifier.getWeights();
        const entry = {
            model,
            before: model.layers.slice(1, convIndex),
            convLayer,
            after: model.layers.slice(convIndex + 1, -1),
            kernel,
            bias,
            layer: config.layer,
            source,
        };
        models.set(name, entry);
        sendStatus(requestId, source === 'cache perangkat' ? 'cached' : 'ready', 1);
        return entry;
    })();

    modelLoads.set(name, load);
    try { return await load; } finally { modelLoads.delete(name); }
}

function makeInput(buffer) {
    const rgba = new Uint8Array(buffer);
    return tf.tidy(() => tf.tensor3d(rgba, [224, 224, 4], 'int32').slice([0, 0, 0], [224, 224, 3]).toFloat().expandDims(0));
}

function makeGradcam(entry, inputTensor, index) {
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
        return {
            status: peak > 0 ? 'ready' : 'no_positive_signal',
            layer: entry.layer,
            class_index: index,
            heatmap: Array.from(resized.dataSync()),
            message: peak > 0
                ? 'Sorotan menunjukkan kontribusi positif relatif untuk kelas prediksi. Warna rosy brown menandai kontribusi lebih tinggi; ini bukan segmentasi sel.'
                : 'Tidak ada aktivasi positif untuk kelas prediksi. Citra ditampilkan tanpa sorotan; hal ini tidak berarti gambar bebas kelainan.',
        };
    });
}

self.addEventListener('message', async (event) => {
    const {requestId, name, pixels} = event.data || {};
    if (!requestId || !MODEL_CONFIG[name]) return;

    let inputTensor;
    let predictionTensor;
    try {
        const entry = await loadModel(name, requestId);
        inputTensor = makeInput(pixels);
        predictionTensor = entry.model.predict(inputTensor);
        const scores = Array.from(await predictionTensor.data());
        const index = scores.indexOf(Math.max(...scores));
        self.postMessage({type: 'prediction', requestId, scores, index});

        const gradcam = makeGradcam(entry, inputTensor, index);
        self.postMessage({type: 'gradcam', requestId, gradcam});
    } catch (error) {
        self.postMessage({type: 'error', requestId, message: error?.message || String(error), stack: error?.stack || ''});
    } finally {
        predictionTensor?.dispose();
        inputTensor?.dispose();
    }
});
