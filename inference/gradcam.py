"""Grad-CAM for the two supplied classifiers, without changing their weights.

Method reference: https://keras.io/examples/vision/grad_cam/
The class logit is used for gradients, while probabilities retain softmax.
"""
import base64
import io

import numpy as np
from PIL import Image

LAYERS = {'CNN': 'last_conv', 'MobileNetV2': 'out_relu'}


def png_bytes(array):
    output = io.BytesIO()
    Image.fromarray(np.asarray(array, dtype=np.uint8)).save(output, format='PNG')
    return output.getvalue()


def image_url(content):
    return 'data:image/png;base64,' + base64.b64encode(content).decode('ascii')


def build_explainer(model, name):
    import keras

    classifier = model.layers[-1]
    return keras.Model(model.inputs, [model.get_layer(LAYERS[name]).output,
                                     classifier.input, model.output])


def predict_and_explain(model, explainer, image, name):
    import tensorflow as tf

    batch = tf.convert_to_tensor(image[None], dtype=tf.float32)
    classifier = model.layers[-1]
    # Watching the input also records a frozen MobileNetV2 backbone.
    with tf.GradientTape() as tape:
        tape.watch(batch)
        activations, features, predictions = explainer(batch, training=False)
        index = tf.argmax(predictions[0])
        logits = tf.linalg.matmul(features, classifier.kernel)
        if classifier.use_bias:
            logits = logits + classifier.bias
        score = logits[0, index]
    gradients = tape.gradient(score, activations)
    if gradients is None:
        raise ValueError('Grad-CAM graph is disconnected')
    weights = tf.reduce_mean(gradients, axis=(0, 1, 2))
    heatmap = tf.nn.relu(tf.reduce_sum(activations[0] * weights, axis=-1))
    if not bool(tf.reduce_all(tf.math.is_finite(heatmap))):
        raise ValueError('Non-finite Grad-CAM')
    peak = float(tf.reduce_max(heatmap))
    has_signal = peak > 0
    heatmap = tf.math.divide_no_nan(heatmap, tf.reduce_max(heatmap))
    heatmap = tf.image.resize(heatmap[..., None], (224, 224))[..., 0].numpy()
    original = np.clip(np.asarray(image), 0, 255).astype(np.uint8)
    # Teal -> moss -> rose; alpha increases with positive contribution.
    stops = np.array([[16, 86, 102], [131, 153, 88], [211, 150, 140]], dtype=float)
    colors = np.stack([np.interp(heatmap, [0, .5, 1], stops[:, c]) for c in range(3)], axis=-1)
    alpha = (.65 * heatmap)[..., None]
    overlay = np.clip(original * (1 - alpha) + colors * alpha, 0, 255).astype(np.uint8)
    return np.asarray(predictions)[0], {
        'status': 'ready' if has_signal else 'no_positive_signal',
        'layer': LAYERS[name],
        'class_index': int(index),
        'input_image': image_url(png_bytes(original)),
        'overlay': image_url(png_bytes(overlay)),
        'heatmap': image_url(png_bytes(colors)),
        'message': ('Sorotan menunjukkan kontribusi positif relatif untuk kelas prediksi. '
                    'Warna rosy brown menandai kontribusi lebih tinggi; ini bukan segmentasi sel.'
                    if has_signal else
                    'Tidak ada aktivasi positif untuk kelas prediksi. Citra ditampilkan tanpa sorotan; '
                    'hal ini tidak berarti gambar bebas kelainan.'),
    }
