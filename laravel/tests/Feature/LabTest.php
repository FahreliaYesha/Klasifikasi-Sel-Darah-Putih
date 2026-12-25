<?php
namespace Tests\Feature;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LabTest extends TestCase
{
    public function test_dashboard_displays_real_metrics(): void {
        $this->get('/')->assertOk()->assertSee('LeukoLab')->assertSee('89,79')->assertSee('68,72');
    }
    public function test_pages_have_separate_content_and_active_navigation(): void {
        foreach (['/' => 'Beranda', '/analisis' => 'Analisis Sel', '/evaluasi' => 'Evaluasi Model', '/gradcam' => 'Grad-CAM', '/tentang' => 'Tentang'] as $path => $title) {
            $this->get($path)->assertOk()->assertSee($title.' · LeukoLab')->assertSee('aria-current="page"', false);
        }
        $this->get('/')->assertDontSee('id="prediction-form"', false)->assertDontSee('data-chart-model', false);
        $this->get('/analisis')->assertSee('id="prediction-form"', false)->assertDontSee('data-chart-model', false);
        $this->get('/evaluasi')->assertSee('data-chart-model', false)->assertDontSee('id="prediction-form"', false);
        $this->get('/gradcam')->assertSee('Arsip eksperimen')->assertDontSee('id="prediction-form"', false);
    }
    public function test_artifacts_are_allowlisted(): void {
        $this->get('/artifacts/cm_CNN.png')->assertOk();
        $this->get('/artifacts/perbandingan.csv')->assertOk();
        $this->get('/artifacts/.env')->assertNotFound();
        $this->get('/artifacts/cnn.keras')->assertNotFound();
    }
    public function test_prediction_requires_image_and_known_model(): void {
        $this->postJson('/predict', ['model' => 'unknown'])->assertUnprocessable()->assertJsonValidationErrors(['image','model']);
        $this->postJson('/predict', ['model' => 'CNN', 'image' => UploadedFile::fake()->create('test.txt', 1, 'text/plain')])->assertUnprocessable();
    }
    public function test_prediction_forwards_image_and_returns_model_response(): void {
        Http::fake(['*/predict' => Http::response(['model' => 'CNN', 'label' => 'neutrophil', 'confidence' => 0.8, 'probabilities' => [['label' => 'neutrophil','score' => 0.8]],
            'gradcam' => ['status' => 'ready', 'label' => 'neutrophil', 'overlay' => 'data:image/png;base64,test'],
            'report' => ['status' => 'ready', 'mime_type' => 'application/pdf', 'content_base64' => 'JVBERi0=']])]);
        $file = new UploadedFile(dirname(base_path()).'/outputs/cm_CNN.png', 'sample.png', 'image/png', null, true);
        $response = $this->postJson('/predict', ['model' => 'CNN', 'image' => $file]);
        $response->assertOk()->assertJsonPath('label', 'neutrophil')
            ->assertJsonPath('gradcam.overlay', 'data:image/png;base64,test')
            ->assertJsonPath('report.content_base64', 'JVBERi0=');
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        Http::assertSent(fn ($r) => $r->url() === 'http://127.0.0.1:5001/predict' && collect($r->data())->contains(fn ($part) => is_array($part) && ($part['name'] ?? '') === 'model' && ($part['contents'] ?? '') === 'CNN'));
        Http::assertSent(fn ($r) => collect($r->data())->contains(fn ($part) => is_array($part) && ($part['name'] ?? '') === 'filename' && ($part['contents'] ?? '') === 'sample.png'));
    }
    public function test_offline_model_service_has_a_useful_error(): void {
        Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('offline'));
        $this->get('/model-status')->assertStatus(503)->assertJsonPath('status', 'offline');
    }
}
