import * as tf from '@tensorflow/tfjs-core';
import {loadLayersModel, model as layersModel} from '@tensorflow/tfjs-layers';
import '@tensorflow/tfjs-backend-cpu';

const MODEL_CONFIG = {
    CNN: {url: '/models/cnn/model.json', layer: 'last_conv'},
    MobileNetV2: {url: '/models/mobilenetv2/model.json?v=2', layer: 'out_relu'},
};

const models = new Map();
const modelLoads = new Map();

function status(requestId, state, fraction = 0) {
    self.postMessage({type: 'status', requestId, state, fraction});
}

async function loadModel(name, requestId) {
    if (models.has(name)) return models.get(name);
    if (modelLoads.has(name)) return modelLoads.get(name);

    const load = (async () => {
        status(requestId, 'checking', 0);
        const config = MODEL_CONFIG[name];
        const manifestResponse = await fetch(config.url);
        if (!manifestResponse.ok) throw new Error(`Model JSON HTTP ${manifestResponse.status}`);
        const manifest = await manifestResponse.json();
        const [{paths, weights}] = manifest.weightsManifest;
        const directory = config.url.slice(0, config.url.lastIndexOf('/') + 1);
        const buffers = [];
        for (const [i, path] of paths.entries()) {
            const response = await fetch(directory + path);
            if (!response.ok) throw new Error(`${path} HTTP ${response.status}`);
            buffers.push(await response.arrayBuffer());
            status(requestId, 'downloading', (i + 1) / paths.length);
        }
        status(requestId, 'preparing', 1);
        const weightBytes = new Uint8Array(buffers.reduce((sum, item) => sum + item.byteLength, 0));
        let offset = 0;
        for (const item of buffers) {
            weightBytes.set(new Uint8Array(item), offset);
            offset += item.byteLength;
        }
        const model = await loadLayersModel({load: async () => ({
            modelTopology: manifest.modelTopology,
            weightSpecs: weights,
            weightData: weightBytes.buffer,
        })});
        model.trainable = false;
        const convLayer = model.getLayer(config.layer);
        const classifier = model.layers[model.layers.length - 1];
        const [kernel, bias] = classifier.getWeights();
        const entry = {
            model,
            featureModel: layersModel({inputs: model.inputs, outputs: convLayer.output}),
            convLayer,
            kernel,
            bias,
            layer: config.layer,
        };
        models.set(name, entry);
        status(requestId, 'ready', 1);
        return entry;
    })();
    modelLoads.set(name, load);
    try { return await load; } finally { modelLoads.delete(name); }
}

function makeInput(buffer) {
    const rgba = new Uint8Array(buffer);
    const rgb = new Float32Array(224 * 224 * 3);
    for (let source = 0, target = 0; target < rgb.length; source += 4, target += 3) {
        rgb[target] = rgba[source];
        rgb[target + 1] = rgba[source + 1];
        rgb[target + 2] = rgba[source + 2];
    }
    return tf.tensor4d(rgb, [1, 224, 224, 3]);
}

function makeGradcam(entry, inputTensor, index) {
    return tf.tidy(() => {
        const activations = entry.featureModel.predict(inputTensor);
        // Both models end with GlobalAveragePooling2D -> Dense. Calculate the
        // CAM directly from activation values and Dense weights so the visual
        // overlay works on CPU/WASM implementations without tf.grad().
        const [, height, width, channels] = activations.shape;
        const activationValues = activations.dataSync();
        const kernelValues = entry.kernel.dataSync();
        const map = new Float32Array(height * width);
        let peak = 0;
        for (let pixel = 0; pixel < map.length; pixel++) {
            let score = 0;
            for (let channel = 0; channel < channels; channel++) {
                score += activationValues[pixel * channels + channel] * kernelValues[channel * entry.kernel.shape[1] + index];
            }
            map[pixel] = Math.max(0, score);
            peak = Math.max(peak, map[pixel]);
        }
        const resized = new Float32Array(224 * 224);
        for (let y = 0; y < 224; y++) {
            const sourceY = height === 1 ? 0 : (y / 223) * (height - 1);
            const y0 = Math.floor(sourceY), y1 = Math.min(height - 1, y0 + 1), yWeight = sourceY - y0;
            for (let x = 0; x < 224; x++) {
                const sourceX = width === 1 ? 0 : (x / 223) * (width - 1);
                const x0 = Math.floor(sourceX), x1 = Math.min(width - 1, x0 + 1), xWeight = sourceX - x0;
                const top = map[y0 * width + x0] * (1 - xWeight) + map[y0 * width + x1] * xWeight;
                const bottom = map[y1 * width + x0] * (1 - xWeight) + map[y1 * width + x1] * xWeight;
                const value = top * (1 - yWeight) + bottom * yWeight;
                resized[y * 224 + x] = peak > 0 ? value / peak : 0;
            }
        }
        return {
            status: peak > 0 ? 'ready' : 'no_positive_signal',
            layer: entry.layer,
            class_index: index,
            heatmap: Array.from(resized),
            message: peak > 0
                ? 'Sorotan menunjukkan kontribusi positif relatif untuk kelas prediksi. Warna merah menandai kontribusi lebih tinggi; ini bukan segmentasi sel.'
                : 'Tidak ada aktivasi positif untuk kelas prediksi. Citra ditampilkan tanpa sorotan; hal ini tidak berarti gambar bebas kelainan.',
        };
    });
}

self.addEventListener('message', async ({data}) => {
    const {requestId, name, pixels} = data || {};
    if (!requestId || !MODEL_CONFIG[name]) return;
    let inputTensor;
    let predictionTensor;
    try {
        self.postMessage({type: 'status', requestId, state: 'starting', fraction: 0});
        // CPU is the reliable baseline on shared hosting. WASM threaded mode
        // can wait forever when the host does not provide cross-origin
        // isolation headers; the Worker still keeps the page responsive.
        await tf.setBackend('cpu');
        await tf.ready();
        const entry = await loadModel(name, requestId);
        inputTensor = makeInput(pixels);
        predictionTensor = entry.model.predict(inputTensor);
        const scores = Array.from(await predictionTensor.data());
        const index = scores.indexOf(Math.max(...scores));
        self.postMessage({type: 'prediction', requestId, scores, index});
        try {
            self.postMessage({type: 'gradcam', requestId, gradcam: makeGradcam(entry, inputTensor, index)});
        } catch (error) {
            self.postMessage({type: 'gradcam_error', requestId, message: error?.message || String(error)});
        }
    } catch (error) {
        self.postMessage({type: 'error', requestId, message: error?.message || String(error), stack: error?.stack || ''});
    } finally {
        predictionTensor?.dispose();
        inputTensor?.dispose();
    }
});
