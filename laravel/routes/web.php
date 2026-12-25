<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\LabController;

Route::get('/', [LabController::class, 'index'])->name('home');
Route::get('/analisis', [LabController::class, 'index'])->name('analysis');
Route::get('/evaluasi', [LabController::class, 'index'])->name('evaluation');
Route::get('/gradcam', [LabController::class, 'index'])->name('gradcam');
Route::get('/tentang', [LabController::class, 'index'])->name('about');
Route::get('/artifacts/{file}', [LabController::class, 'artifact'])->name('artifact');
Route::get('/model-status', [LabController::class, 'health']);
Route::post('/predict', [LabController::class, 'predict'])->middleware('throttle:20,1');
