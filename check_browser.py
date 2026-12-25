from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:8000'
PAGES = {'/': 'Beranda', '/analisis': 'Analisis Sel', '/evaluasi': 'Evaluasi Model', '/gradcam': 'Grad-CAM', '/tentang': 'Tentang'}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe', headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    for width in [390, 768, 1440]:
        page.set_viewport_size({'width': width, 'height': 900})
        for path, title in PAGES.items():
            response = page.goto(BASE + path, wait_until='networkidle')
            assert response.status == 200, path
            assert page.title() == title + ' · LeukoLab'
            assert page.locator('h1').count() == 1
            assert page.locator('.footer-links a').count() == 5
            assert page.locator('.footer-invitation').is_visible()
            assert page.locator('[aria-current="page"]').inner_text() == title
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Overflow: {path} at {width}'
            if width < 901:
                assert not page.locator('#main-nav').is_visible()
                page.get_by_role('button', name='Menu', exact=True).click()
                assert page.locator('#main-nav').is_visible()
                page.keyboard.press('Escape')
                assert not page.locator('#main-nav').is_visible()
            if path == '/' and width in [390, 1440]:
                page.screenshot(path=str(ROOT / ('preview-mobile.png' if width == 390 else 'preview-desktop.png')), full_page=True)
        print(f'PASS all five pages, active navigation, and layout at {width}px', flush=True)

    page.goto(BASE, wait_until='networkidle')
    page.get_by_role('navigation', name='Navigasi utama', exact=True).get_by_role('link', name='Analisis Sel', exact=True).click()
    assert page.url == BASE + '/analisis'
    page.locator('#image-input').set_input_files({'name': 'invalid.txt', 'mimeType': 'text/plain', 'buffer': b'not an image'})
    assert page.locator('#prediction-error').is_visible()
    assert page.locator('#analyze-button').is_disabled()
    page.locator('#image-input').set_input_files(str(ROOT / 'outputs/cm_CNN.png'))
    page.wait_for_function('!document.querySelector("#analyze-button").disabled')
    assert page.locator('#image-preview').is_visible()
    page.screenshot(path=str(ROOT / 'preview-analysis.png'), full_page=True)

    page.get_by_role('navigation', name='Navigasi utama', exact=True).get_by_role('link', name='Evaluasi Model', exact=True).click()
    page.locator('[data-chart-model="MobileNetV2"]').click()
    assert page.locator('[data-model="MobileNetV2"]:visible').count() == 2
    page.locator('[data-lightbox]:visible').first.click()
    assert page.locator('dialog').is_visible()
    page.keyboard.press('Escape')
    page.locator('img').evaluate_all("images => images.forEach(i => i.loading = 'eager')")
    page.wait_for_function('Array.from(document.querySelectorAll(".chart-image img")).every(i => i.complete && i.naturalWidth > 0)')
    page.screenshot(path=str(ROOT / 'preview-evaluation.png'), full_page=True)
    page.get_by_role('navigation', name='Navigasi utama', exact=True).get_by_role('link', name='Grad-CAM', exact=True).click()
    page.locator('[data-lightbox]').click()
    assert page.locator('dialog').is_visible()
    page.keyboard.press('Escape')

    page.set_viewport_size({'width': 390, 'height': 844})
    page.get_by_role('button', name='Menu', exact=True).click()
    page.get_by_role('navigation', name='Navigasi utama', exact=True).get_by_role('link', name='Beranda', exact=True).click()
    assert page.url == BASE + '/'
    assert not page.locator('#main-nav').is_visible()
    assert not errors, errors
    print('PASS page navigation, mobile menu, upload validation, preview, chart switching, dialogs, no JavaScript errors', flush=True)
    browser.close()
