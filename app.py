"""Local model service. Preprocessing follows the supplied training notebook."""
import io
import base64
import logging
import os
import threading
import time
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

os.environ.setdefault('TF_CPP_MIN_LOG_LEVEL', '2')
import numpy as np
from PIL import Image, UnidentifiedImageError
from flask import Flask, jsonify, request
from inference.gradcam import build_explainer, predict_and_explain
from inference.report import build_report

ROOT = Path(__file__).resolve().parent
CLASSES = ['eosinophil', 'lymphocyte', 'monocyte', 'neutrophil']
FILES = {'CNN': 'cnn.keras', 'MobileNetV2': 'mobilenetv2.keras'}
app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 9 * 1024 * 1024
models = {}
explainers = {}
lock = threading.Lock()

@app.after_request
def private_result(response):
    if request.path == '/predict':
        response.headers['Cache-Control'] = 'no-store'
    return response

@app.get('/health')
def health():
    return jsonify(status='online', models={k: (ROOT / 'models' / v).is_file() for k, v in FILES.items()}, loaded=list(models))

@app.errorhandler(413)
def too_large(error):
    return jsonify(message='Ukuran gambar maksimal 8 MB.'), 413

@app.post('/predict')
def predict():
    name = request.form.get('model', 'CNN')
    if name not in FILES:
        return jsonify(message='Model tidak tersedia.'), 422
    if 'image' not in request.files:
        return jsonify(message='Silakan unggah gambar.'), 422
    content = request.files['image'].read()
    if len(content) > 8 * 1024 * 1024:
        return jsonify(message='Ukuran gambar maksimal 8 MB.'), 413
    try:
        with Image.open(io.BytesIO(content)) as im:
            if im.format not in ('JPEG', 'PNG') or im.width * im.height > 25000000 or max(im.size) > 10000:
                return jsonify(message='Gunakan JPG/PNG maksimal 25 megapiksel dan 10.000 piksel per sisi.'), 422
            im.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        return jsonify(message='File gambar tidak valid.'), 422
    try:
        import tensorflow as tf
        import keras
        start = time.perf_counter()
        with lock:
            if name not in models:
                models[name] = keras.models.load_model(ROOT / 'models' / FILES[name], compile=False)
            if name not in explainers:
                explainers[name] = build_explainer(models[name], name)
            x = tf.io.decode_image(content, channels=3, expand_animations=False)
            x = tf.image.resize(x, (224, 224))
            probabilities, gradcam = predict_and_explain(models[name], explainers[name], x, name)
        if (probabilities.shape != (4,) or not np.isfinite(probabilities).all()
                or np.any(probabilities < 0) or np.any(probabilities > 1)
                or not np.isclose(probabilities.sum(), 1, atol=1e-5)):
            raise ValueError('Invalid model output')
        index = int(np.argmax(probabilities))
        gradcam['label'] = CLASSES[index]
        filename = (request.form.get('filename') or request.files['image'].filename or 'gambar')
        filename = filename.replace('\\', '/').rsplit('/', 1)[-1]
        filename = ''.join(c for c in filename if c.isprintable())[:120] or 'gambar'
        result = dict(model=name, label=CLASSES[index], confidence=float(probabilities[index]),
                      probabilities=[{'label': label, 'score': float(score)} for label, score in zip(CLASSES, probabilities)],
                      elapsed_ms=round((time.perf_counter() - start) * 1000), input_size=[224, 224],
                      analysis_id=uuid4().hex[:16], analyzed_at=datetime.now(timezone.utc).isoformat(),
                      filename=filename, gradcam=gradcam)
        try:
            report = build_report(result)
            result['report'] = {'status': 'ready', 'mime_type': 'application/pdf',
                                'filename': f"leukolab-{name}-{result['analysis_id']}.pdf",
                                'content_base64': base64.b64encode(report).decode('ascii')}
        except Exception:
            logging.exception('PDF generation failed')
            result['report'] = {'status': 'unavailable', 'message': 'Laporan PDF belum dapat dibuat. Coba analisis kembali.'}
        return jsonify(result)
    except Exception:
        logging.exception('Prediction failed')
        return jsonify(message='Model belum dapat dijalankan. Periksa dependensi dan log layanan Python.'), 503

if __name__ == '__main__':
    from waitress import serve
    serve(app, host='127.0.0.1', port=int(os.environ.get('INFERENCE_PORT', 5001)), threads=4)
