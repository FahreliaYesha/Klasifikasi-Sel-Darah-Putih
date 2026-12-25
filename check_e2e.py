"""Full browser -> Laravel -> real TensorFlow smoke test with synthetic input."""
import io
import base64
import json
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parent
sample = io.BytesIO()
Image.new('RGB', (224, 224), (180, 140, 160)).save(sample, format='PNG')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe', headless=True)
    page = browser.new_page(viewport={'width':1440,'height':1000})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:8000/analisis', wait_until='networkidle')
    page.wait_for_function("document.querySelector('#service-status').classList.contains('online')")
    page.locator('#image-input').set_input_files({'name':'synthetic-test.png','mimeType':'image/png','buffer':sample.getvalue()})
    for model in ['CNN','MobileNetV2']:
        page.locator(f'input[name=model][value="{model}"]').check()
        with page.expect_response(lambda r: r.url.endswith('/predict'), timeout=190000) as result:
            page.locator('#analyze-button').click()
        response = result.value
        assert response.status == 200, response.text()
        payload = response.json()
        assert payload['model'] == model and len(payload['probabilities']) == 4
        page.wait_for_function("document.querySelector('#result-tag').textContent === 'ANALISIS SELESAI'")
        assert page.locator('.probability-row').count() == 4
        assert page.locator('#result-gradcam').is_visible()
        assert page.locator('#gradcam-target').inner_text().startswith(payload['label'])
        assert page.locator('#report-file').inner_text() == 'synthetic-test.png'
        assert page.locator('#report-model').inner_text() == model
        assert page.locator('#download-report').is_enabled()
        page.wait_for_function('document.querySelector("#gradcam-overlay").naturalWidth === 224')
        page.locator('#gradcam-detail').click()
        assert page.locator('dialog').is_visible()
        assert page.locator('#dialog-image').get_attribute('src') == payload['gradcam']['overlay']
        page.keyboard.press('Escape')
        with page.expect_download() as report_download:
            page.locator('#download-report').click()
        assert report_download.value.suggested_filename == payload['report']['filename']
        report_bytes = Path(report_download.value.path()).read_bytes()
        assert report_bytes.startswith(b'%PDF-') and b'%%EOF' in report_bytes[-20:]
        assert report_bytes == base64.b64decode(payload['report']['content_base64'])
        (ROOT / f'preview-report-{model}.pdf').write_bytes(report_bytes)
        with page.expect_download() as download:
            page.locator('#download-result').click()
        assert download.value.suggested_filename == f'leukolab-{model}.json'
        exported = json.loads(Path(download.value.path()).read_text())
        assert exported['analysis_id'] == payload['analysis_id'] and 'report' not in exported
        for width in [390, 768, 1440]:
            page.set_viewport_size({'width': width, 'height': 1000})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Result overflow at {width}px'
        page.evaluate("document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); document.activeElement.blur()")
        page.wait_for_function('window.scrollY === 0')
        page.screenshot(path=str(ROOT / f'preview-result-{model}.png'), full_page=True)
        page.set_viewport_size({'width':390,'height':844})
        page.screenshot(path=str(ROOT / f'preview-result-{model}-mobile.png'), full_page=True)
        page.set_viewport_size({'width':1440,'height':1000})
        print(f'PASS {model}: live Grad-CAM, lightbox, matching PDF/JSON, result layout at 390/768/1440px', flush=True)
    # Changing the model or image must invalidate the previous report and images.
    page.locator('input[name=model][value="CNN"]').check()
    assert page.locator('#analysis-report').is_hidden()
    assert page.locator('#result-content').is_hidden()
    assert page.locator('#download-report').is_disabled()
    page.locator('#image-input').set_input_files({'name':'invalid.txt','mimeType':'text/plain','buffer':b'invalid'})
    assert page.locator('#analysis-report').is_hidden()
    assert page.locator('#analyze-button').is_disabled()
    page.reload(wait_until='networkidle')
    page.locator('img').evaluate_all("images => images.forEach(i => i.loading = 'eager')")
    page.wait_for_function('Array.from(document.images).every(i => i.complete)')
    page.screenshot(path=str(ROOT/'preview-analysis-desktop.png'), full_page=True)
    page.set_viewport_size({'width':390,'height':844})
    page.screenshot(path=str(ROOT/'preview-analysis-mobile.png'), full_page=True)
    assert page.locator('#analysis-report').is_hidden()
    assert not errors, errors
    print('PASS stale report cleared on model/file changes and reload; no JavaScript errors', flush=True)
    browser.close()
