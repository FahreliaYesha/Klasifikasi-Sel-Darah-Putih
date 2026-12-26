<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

class LabController extends Controller
{
    private const FILES = ['cm_CNN.png','cm_MobileNetV2.png','kurva_CNN.png','kurva_MobileNetV2.png','gradcam.png','perbandingan.csv'];
    private function path(string $file): string {
        $candidates = [
            dirname(base_path()).'/outputs/'.$file,
            base_path('outputs/'.$file),
            public_path('outputs/'.$file),
        ];
        foreach ($candidates as $candidate) if (is_file($candidate)) return $candidate;
        return $candidates[1];
    }
    public function index(Request $request) {
        $metrics = [];
        if (is_file($this->path('perbandingan.csv')) && ($handle = fopen($this->path('perbandingan.csv'), 'r'))) {
            $header = fgetcsv($handle);
            while (($row = fgetcsv($handle)) !== false) {
                if (count($row) === count($header)) {
                    $record = array_combine($header, $row);
                    if (isset($record['model'], $record['accuracy'], $record['macro_f1'], $record['parameter'])) $metrics[] = $record;
                }
            }
            fclose($handle);
        }
        $artifacts = array_values(array_filter(self::FILES, fn ($f) => is_file($this->path($f))));
        return view('pages.'.$request->route()->getName(), compact('metrics', 'artifacts'));
    }
    public function artifact(string $file) {
        abort_unless(in_array($file, self::FILES, true) && is_file($this->path($file)), 404);
        return response()->file($this->path($file), ['X-Content-Type-Options' => 'nosniff']);
    }
    public function health() {
        try {
            $r = Http::timeout(3)->get(config('services.inference.url').'/health');
            if ($r->successful()) return response()->json($r->json());
        } catch (\Throwable $e) {}
        return response()->json(['status' => 'offline'], 503);
    }
    public function predict(Request $request) {
        $request->validate(['image' => 'required|file|image|mimes:jpg,jpeg,png|max:8192|dimensions:max_width=10000,max_height=10000', 'model' => 'required|in:CNN,MobileNetV2']);
        try {
            $r = Http::connectTimeout(5)->timeout(180)->attach('image', file_get_contents($request->file('image')->getRealPath()), 'upload.'.$request->file('image')->extension())->post(config('services.inference.url').'/predict', [
                'model' => $request->input('model'),
                'filename' => $request->file('image')->getClientOriginalName(),
            ]);
            if ($r->successful() && isset($r->json()['probabilities'])) return response()->json($r->json())->header('Cache-Control', 'no-store');
            return response()->json(['message' => $r->json('message') ?? 'Layanan prediksi gagal merespons.'], in_array($r->status(), [413, 422]) ? $r->status() : 503);
        } catch (\Throwable $e) {
            report($e);
            return response()->json(['message' => 'Layanan model belum terhubung. Jalankan layanan Python lalu coba kembali.'], 503);
        }
    }
}
