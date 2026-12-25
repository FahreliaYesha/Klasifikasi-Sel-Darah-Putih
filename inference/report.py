"""Build a one-page PDF from the exact result returned to the browser, in memory."""
import base64
import io
from datetime import datetime, timedelta, timezone
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

GREEN = HexColor('#0A3323')
MOSS = HexColor('#839958')
BEIGE = HexColor('#F7F4D5')
ROSE = HexColor('#D3968C')
TEAL = HexColor('#105666')


def build_report(result):
    output = io.BytesIO()
    pdf = canvas.Canvas(output, pagesize=A4, pageCompression=1)
    width, height = A4
    pdf.setTitle('Laporan Analisis Sel - LeukoLab')
    pdf.setAuthor('LeukoLab')
    pdf.setSubject('Prediksi kelas sel darah putih dan Grad-CAM')

    def text(value, x, y, size=10, color=GREEN, bold=False):
        pdf.setFillColor(color)
        pdf.setFont('Helvetica-Bold' if bold else 'Helvetica', size)
        pdf.drawString(x, y, str(value))

    def paragraph(value, x, top, box_width, size=9, color=TEAL):
        style = ParagraphStyle('report', fontName='Helvetica', fontSize=size,
                               leading=size * 1.45, textColor=color, splitLongWords=True)
        # File names and model messages are text, never ReportLab markup.
        value = value.encode('cp1252', errors='replace').decode('cp1252')
        block = Paragraph(escape(value), style)
        _, block_height = block.wrap(box_width, height)
        block.drawOn(pdf, x, top - block_height)

    pdf.setFillColor(BEIGE)
    pdf.rect(0, 0, width, height, fill=1, stroke=0)
    pdf.setFillColor(GREEN)
    pdf.rect(0, height - 106, width, 106, fill=1, stroke=0)
    text('LeukoLab', 36, height - 40, 24, BEIGE, True)
    text('LAPORAN ANALISIS SEL DARAH PUTIH', 36, height - 64, 11, ROSE, True)
    text('Prediksi model dan visualisasi Grad-CAM', 36, height - 84, 10, BEIGE)

    timestamp = datetime.fromisoformat(result['analyzed_at']).astimezone(timezone(timedelta(hours=7)))
    text(timestamp.strftime('%d/%m/%Y %H:%M:%S WIB'), 36, 714, 9, TEAL)
    text('ID: ' + result['analysis_id'], 330, 714, 8, TEAL)
    paragraph('Berkas: ' + result['filename'], 36, 702, width - 72)

    pdf.setFillColor(MOSS)
    pdf.roundRect(36, 600, width - 72, 64, 9, fill=1, stroke=0)
    text('PREDIKSI KELAS', 50, 646, 8, GREEN, True)
    text(result['label'].capitalize(), 50, 620, 23, GREEN, True)
    text(f"{result['confidence'] * 100:.2f}% probabilitas", 325, 637, 14, GREEN, True)
    text(f"{result['model']} | {result['elapsed_ms'] / 1000:.2f} detik", 325, 619, 10)

    text('CITRA INPUT MODEL', 36, 578, 9, TEAL, True)
    text('GRAD-CAM KELAS PREDIKSI', 306, 578, 9, TEAL, True)
    gradcam = result['gradcam']
    for x, key in [(36, 'input_image'), (306, 'overlay')]:
        content = base64.b64decode(gradcam[key].split(',', 1)[1])
        pdf.drawImage(ImageReader(io.BytesIO(content)), x, 382, width=182, height=182)
    text('RGB, 224 x 224 piksel', 36, 366, 9, TEAL)
    text('Lapisan: ' + gradcam['layer'], 306, 366, 9, TEAL)
    paragraph(gradcam['message'], 36, 352, width - 72, size=9)

    text('PROBABILITAS EMPAT KELAS', 36, 294, 10, GREEN, True)
    for row, item in enumerate(result['probabilities']):
        y = 272 - row * 26
        text(item['label'].capitalize(), 36, y, 10, GREEN, item['label'] == result['label'])
        pdf.setFillColor(HexColor('#E1E0BA'))
        pdf.roundRect(165, y - 1, 302, 8, 4, fill=1, stroke=0)
        pdf.setFillColor(GREEN if item['label'] == result['label'] else MOSS)
        bar_width = 302 * max(0, min(1, item['score']))
        if bar_width > 0:
            pdf.rect(165, y - 1, bar_width, 8, fill=1, stroke=0)
        text(f"{item['score'] * 100:.2f}%", 492, y, 10)

    paragraph('Laporan ini menggunakan hasil analisis yang sama dengan tampilan aplikasi. '
              'Waktu proses mencakup prediksi dan Grad-CAM, termasuk pemuatan model bila diperlukan.',
              36, 166, width - 72, size=9)
    paragraph('Untuk eksplorasi akademik, bukan diagnosis medis. Probabilitas adalah skor model '
              'untuk gambar ini, bukan akurasi keseluruhan. Model selalu memilih satu dari empat '
              'kelas yang dilatih, termasuk untuk gambar di luar kelas.',
              36, 120, width - 72, size=9, color=GREEN)
    pdf.setStrokeColor(MOSS)
    pdf.line(36, 51, width - 36, 51)
    text('LeukoLab | UAP Machine Learning', 36, 34, 8, TEAL)
    text('1 / 1', width - 58, 34, 8, TEAL)
    pdf.save()
    return output.getvalue()
