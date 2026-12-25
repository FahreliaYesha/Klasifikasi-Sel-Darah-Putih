"""Integration smoke tests use a synthetic image, not accuracy evaluation."""
import io
import base64
from unittest.mock import patch
import numpy as np
from PIL import Image
from pypdf import PdfReader
from app import app, CLASSES, models


def decode_png(url):
    assert url.startswith('data:image/png;base64,')
    with Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))) as image:
        assert image.size == (224, 224) and image.mode == 'RGB'
        return np.asarray(image)

client = app.test_client()
assert client.get('/health').status_code == 200
assert client.post('/predict', data={'model':'unknown'}).status_code == 422
assert client.post('/predict', data={'model':'CNN'}).status_code == 422
assert client.post('/predict', data={'model':'CNN','image':(io.BytesIO(b'invalid'),'bad.png')}).status_code == 422
image = io.BytesIO()
Image.new('RGB', (256, 256), (180, 140, 160)).save(image, format='PNG')
for name in ['CNN', 'MobileNetV2']:
    response = client.post('/predict', data={'model':name,'filename':'synthetic <test>.png','image':(io.BytesIO(image.getvalue()),'synthetic.png')})
    assert response.status_code == 200, response.json
    data = response.json
    assert data['label'] in CLASSES
    assert [p['label'] for p in data['probabilities']] == CLASSES
    assert abs(sum(p['score'] for p in data['probabilities']) - 1) < 1e-5
    assert all(0 <= p['score'] <= 1 for p in data['probabilities'])
    assert response.headers['Cache-Control'] == 'no-store'
    gradcam = data['gradcam']
    assert gradcam['label'] == data['label']
    assert gradcam['class_index'] == CLASSES.index(data['label'])
    assert gradcam['layer'] == ('last_conv' if name == 'CNN' else 'out_relu')
    original = decode_png(gradcam['input_image'])
    overlay = decode_png(gradcam['overlay'])
    decode_png(gradcam['heatmap'])
    if gradcam['status'] == 'ready':
        assert not np.array_equal(original, overlay)
    else:
        assert gradcam['status'] == 'no_positive_signal'
        np.testing.assert_array_equal(original, overlay)
    # Computing Grad-CAM must not alter softmax probabilities or model weights.
    baseline = np.asarray(models[name](original.astype(np.float32)[None], training=False))[0]
    np.testing.assert_allclose([p['score'] for p in data['probabilities']], baseline, atol=1e-6)
    assert data['report']['status'] == 'ready'
    pdf_bytes = base64.b64decode(data['report']['content_base64'])
    assert pdf_bytes.startswith(b'%PDF-')
    pdf = PdfReader(io.BytesIO(pdf_bytes))
    assert len(pdf.pages) == 1
    text = pdf.pages[0].extract_text()
    for expected in [name, data['label'].capitalize(), data['analysis_id'], 'Grad-CAM',
                     'synthetic <test>.png', 'bukan diagnosis medis']:
        assert expected in text, expected
    for item in data['probabilities']:
        assert f"{item['score'] * 100:.2f}%" in text
    assert len(pdf.pages[0].images) >= 1
    print(f"PASS {name}: unchanged predictions, live Grad-CAM, valid one-page PDF, {data['elapsed_ms']} ms", flush=True)

# A second upload must produce a new input, explanation and report identity.
other = io.BytesIO()
rng = np.random.default_rng(42)
Image.fromarray(rng.integers(0, 256, (224, 224, 3), dtype=np.uint8)).save(other, format='PNG')
second = client.post('/predict', data={'model':'MobileNetV2','image':(io.BytesIO(other.getvalue()),'other.png')}).json
assert second['analysis_id'] != data['analysis_id']
assert second['gradcam']['input_image'] != data['gradcam']['input_image']
assert second['gradcam']['overlay'] != data['gradcam']['overlay']

# No positive gradient should yield an honest empty map, never a fabricated focus.
import keras
from inference.gradcam import build_explainer, predict_and_explain
input_tensor = keras.Input(shape=(224, 224, 3))
features = keras.layers.Conv2D(1, 1, kernel_initializer='ones', use_bias=False)(input_tensor)
features = keras.layers.ReLU(name='last_conv')(features)
features = keras.layers.GlobalAveragePooling2D()(features)
output = keras.layers.Dense(4, activation='softmax', use_bias=False)(features)
toy = keras.Model(input_tensor, output)
toy.layers[-1].set_weights([np.array([[-1, -2, -3, -4]], dtype=np.float32)])
toy.trainable = False
_, empty = predict_and_explain(toy, build_explainer(toy, 'CNN'), np.ones((224, 224, 3), np.float32), 'CNN')
assert empty['status'] == 'no_positive_signal'
np.testing.assert_array_equal(decode_png(empty['input_image']), decode_png(empty['overlay']))

# A PDF renderer failure must not discard the successful prediction.
with patch('app.build_report', side_effect=RuntimeError('simulated PDF failure')):
    response = client.post('/predict', data={'model':'CNN','image':(io.BytesIO(image.getvalue()),'synthetic.png')})
    assert response.status_code == 200
    assert response.json['label'] in CLASSES
    assert response.json['report']['status'] == 'unavailable'
print('PASS changed input, zero-activation Grad-CAM, frozen gradients, and PDF failure recovery', flush=True)
