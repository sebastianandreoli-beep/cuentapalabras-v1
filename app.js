// ============================================================
//  CUENTA PALABRAS — app.js
//  Versión corregida para Android Chrome
//  Cambios: continuous:false, reinicio con delay, manejo
//  de errores 'aborted'/'network', try/catch en start()
// ============================================================

// ─── Estado de la aplicación ─────────────────────────────────
let recognition;
let startTime;
let timerInterval;
let isRecording = false;
let isStarting = false;                // Protege contra doble start()
let globalTranscript = '';
let activeSegmentFinal = '';
let globalWordCount = 0;
let sessionHistory = JSON.parse(localStorage.getItem('cuentapalabras-history') || '[]');
let chart;
let currentView = 'main';

// ─── Elementos del DOM ───────────────────────────────────────
const timerEl         = document.getElementById('timer');
const livePpmEl       = document.getElementById('live-ppm');
const micStatus       = document.getElementById('mic-status');
const micIcon         = document.getElementById('mic-icon');
const micWaves        = document.getElementById('mic-waves');
const micText         = document.getElementById('mic-text');
const transcriptBox   = document.getElementById('transcript-highlight');
const transcriptScroll= document.getElementById('transcript-box');
const statWords       = document.getElementById('stat-words');
const statWpm         = document.getElementById('stat-wpm');
const statTime        = document.getElementById('stat-time');
const btnStart        = document.getElementById('btn-start');
const btnFinish       = document.getElementById('btn-finish');
const historyList     = document.getElementById('history-list');

// ─── Inicializar ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    renderHistory();
    initChart();
    checkBrowserSupport();
});

// ─── Verificar soporte del navegador ─────────────────────────
function checkBrowserSupport() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        micText.textContent = '⚠️ Usá Google Chrome';
        micText.style.color = '#ef4444';
        btnStart.disabled = true;
        btnStart.textContent = 'No compatible';
    }
}

// ─── Web Speech API — versión corregida para Android ─────────
function initRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert('⚠️ Tu navegador no soporta reconocimiento de voz.\nPor favor, usá Google Chrome.');
        return null;
    }

    const rec = new SpeechRecognition();
    rec.lang            = 'es-ES';
    rec.continuous      = false;   // ← CLAVE: false es estable en Android Chrome
    rec.interimResults  = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
        isStarting = false;        // Ya arrancó, liberamos el flag
    };

    rec.onresult = (event) => {
        let interim      = '';
        let segmentFinal = '';

        for (let i = 0; i < event.results.length; i++) {
            const t = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
                segmentFinal += t + ' ';
            } else {
                interim += t;
            }
        }

        activeSegmentFinal = segmentFinal;
        renderTranscript(globalTranscript + segmentFinal + interim);
        updateLiveStats(interim);
    };

    rec.onerror = (e) => {
        console.warn('STT Error:', e.error);
        isStarting = false;

        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
            alert('🎙️ Permiso de micrófono denegado.\nAndroid: Configuración → Aplicaciones → Chrome → Permisos → Micrófono.');
            stopRecordingCleanup();
            return;
        }

        // 'aborted', 'network', 'no-speech', 'audio-capture' → reintentar
        if (isRecording) {
            scheduleRestart(rec);
        }
    };

    rec.onend = () => {
        isStarting = false;

        if (isRecording) {
            // Acumular lo que se reconoció en este segmento
            globalTranscript += activeSegmentFinal;
            globalWordCount  += countWords(activeSegmentFinal);
            activeSegmentFinal = '';
            scheduleRestart(rec);
        }
    };

    return rec;
}

// Reinicia el reconocimiento con un pequeño delay (crítico en Android)
function scheduleRestart(rec) {
    if (!isRecording || isStarting) return;
    isStarting = true;
    setTimeout(() => {
        if (!isRecording) { isStarting = false; return; }
        try {
            rec.start();
        } catch (err) {
            console.warn('Error al reiniciar STT:', err);
            isStarting = false;
            // Si falla, intentar de nuevo en 500ms más
            if (isRecording) setTimeout(() => scheduleRestart(rec), 500);
        }
    }, 300); // 300ms es suficiente para que Android libere el micrófono
}

function renderTranscript(text) {
    transcriptBox.textContent = text;
    transcriptScroll.scrollTop = transcriptScroll.scrollHeight;
}

// ─── Cronómetro ───────────────────────────────────────────────
function startTimer() {
    startTime = Date.now();
    timerInterval = setInterval(() => {
        timerEl.textContent = formatTime(Date.now() - startTime);
        updateTimerDisplay();
    }, 500);
}

function stopTimer() {
    clearInterval(timerInterval);
}

function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60).toString().padStart(2, '0');
    const s = (totalSec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

function updateTimerDisplay() {
    const elapsedSec       = (Date.now() - startTime) / 1000;
    const currentFinalWords = globalWordCount + countWords(activeSegmentFinal);
    statTime.textContent   = `${Math.floor(elapsedSec)}s`;

    if (elapsedSec > 2 && currentFinalWords > 0) {
        const ppm = Math.round((currentFinalWords / elapsedSec) * 60);
        statWpm.textContent  = ppm;
        livePpmEl.textContent = ppm;
    }
}

function updateLiveStats(interim = '') {
    const segmentFinalWords = countWords(activeSegmentFinal);
    const interimWords      = countWords(interim);
    const totalWords        = globalWordCount + segmentFinalWords + interimWords;
    const elapsedSec        = (Date.now() - startTime) / 1000;

    statWords.textContent = totalWords;
    statTime.textContent  = `${Math.floor(elapsedSec)}s`;

    const currentFinalWords = globalWordCount + segmentFinalWords;
    if (elapsedSec > 2 && currentFinalWords > 0) {
        const ppm = Math.round((currentFinalWords / elapsedSec) * 60);
        statWpm.textContent   = ppm;
        livePpmEl.textContent = ppm;
    }
}

function countWords(text) {
    return text.trim() ? text.trim().split(/\s+/).length : 0;
}

// ─── Inicio / Fin de sesión ───────────────────────────────────
function startSession() {
    // Re-crear el recognition en cada sesión evita bugs de estado en Android
    recognition = initRecognition();
    if (!recognition) return;

    isRecording        = true;
    isStarting         = false;
    globalTranscript   = '';
    activeSegmentFinal = '';
    globalWordCount    = 0;
    transcriptBox.textContent = '';
    statWords.textContent = '0';
    statWpm.textContent   = '0';
    statTime.textContent  = '0s';
    livePpmEl.textContent = '--';
    timerEl.textContent   = '00:00';

    try {
        recognition.start();
    } catch (err) {
        console.warn('Error al iniciar:', err);
        // Reintentar una vez si falla al iniciar
        setTimeout(() => {
            try { recognition.start(); } catch(e) { console.error('No se pudo iniciar STT', e); }
        }, 400);
    }

    startTimer();

    btnStart.disabled  = true;
    btnFinish.disabled = false;
    micIcon.textContent = '🔴';
    micText.textContent = 'Escuchando... ¡Lee en voz alta!';
    micWaves.classList.add('active');
    micStatus.classList.add('recording');
}

function finishSession() {
    stopRecordingCleanup();
    showResults();
}

function stopRecordingCleanup() {
    isRecording = false;
    isStarting  = false;

    if (recognition) {
        try { recognition.stop(); } catch(e) {}
        recognition = null;       // Liberar completamente en Android
    }
    stopTimer();

    btnStart.disabled  = false;
    btnFinish.disabled = true;
    micIcon.textContent = '🎙️';
    micText.textContent = 'Presiona Comenzar';
    micWaves.classList.remove('active');
    micStatus.classList.remove('recording');
}

// ─── Mostrar resultados finales ───────────────────────────────
function showResults() {
    const spokenText  = (globalTranscript + activeSegmentFinal).trim();
    const elapsedMs   = Date.now() - startTime;
    const elapsedSec  = elapsedMs / 1000;
    const words       = spokenText ? spokenText.split(/\s+/).length : 0;
    const ppm         = elapsedSec > 0 ? Math.round((words / elapsedSec) * 60) : 0;
    const now         = new Date();

    const entry = {
        id: now.getTime(),
        date: now.toLocaleString('es-AR'),
        words,
        timeSec: Math.floor(elapsedSec),
        ppm
    };
    sessionHistory.unshift(entry);
    if (sessionHistory.length > 20) sessionHistory.pop();
    localStorage.setItem('cuentapalabras-history', JSON.stringify(sessionHistory));

    document.getElementById('result-ppm').textContent   = ppm;
    document.getElementById('result-words').textContent = words;
    document.getElementById('result-time').textContent  = formatTimeSec(Math.floor(elapsedSec));
    document.getElementById('results-date').textContent = now.toLocaleString('es-AR');

    const pct = Math.min(Math.round((ppm / 200) * 100), 100);
    document.getElementById('ppm-bar-fill').style.width   = pct + '%';
    document.getElementById('ppm-level-text').textContent = getPpmLevel(ppm);

    document.getElementById('comp-transcript').textContent = spokenText || '(nada detectado)';

    showView('results');
    renderHistory();
    updateChart();
}

function formatTimeSec(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m > 0 ? `${m}min ${s}s` : `${s}s`;
}

function getPpmLevel(ppm) {
    if (ppm === 0)    return '🏁 Sin datos suficientes';
    if (ppm < 50)     return '🐢 Lector Principiante — ¡Sigue practicando!';
    if (ppm < 80)     return '🚶 Lector en Desarrollo — ¡Muy bien!';
    if (ppm < 120)    return '🏃 Lector Promedio — ¡Excelente!';
    if (ppm < 160)    return '⚡ Lector Fluido — ¡Impresionante!';
    return                    '🚀 ¡Super Lector! — ¡Eres increíble!';
}

// ─── Navegación entre vistas ──────────────────────────────────
function showView(v) {
    ['main', 'results', 'history'].forEach(name => {
        const el = document.getElementById(`view-${name}`);
        if (el) el.classList.toggle('hidden', name !== v);
    });
    currentView = v;
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function newSession() {
    showView('main');
    timerEl.textContent   = '00:00';
    transcriptBox.textContent = '';
    statWords.textContent = '0';
    statWpm.textContent   = '0';
    statTime.textContent  = '0s';
    livePpmEl.textContent = '--';
}

function toggleHistoryView() {
    currentView === 'history' ? showView('main') : showHistoryView();
}

function showHistoryView() {
    renderHistory();
    updateChart();
    showView('history');
}

function backToMain() { showView('main'); }

// ─── Historial ────────────────────────────────────────────────
function renderHistory() {
    if (!historyList) return;
    if (sessionHistory.length === 0) {
        historyList.innerHTML = '<p class="empty-msg">Aún no hay registros. ¡Haz tu primera lectura! 🎉</p>';
        return;
    }
    historyList.innerHTML = sessionHistory.map(item => `
        <div class="history-item">
            <div class="history-info">
                <span class="history-date">📅 ${item.date}</span>
                <span class="history-stats">${item.words} palabras · ${formatTimeSec(item.timeSec)}</span>
            </div>
            <div class="history-right">
                <span class="history-ppm">${item.ppm}<br><small>PPM</small></span>
                <button class="btn-delete" onclick="deleteEntry(${item.id})" title="Eliminar">🗑️</button>
            </div>
        </div>
    `).join('');
}

function deleteEntry(id) {
    if (confirm('¿Eliminar este registro?')) {
        sessionHistory = sessionHistory.filter(i => i.id !== id);
        localStorage.setItem('cuentapalabras-history', JSON.stringify(sessionHistory));
        renderHistory();
        updateChart();
    }
}

function clearHistory() {
    if (confirm('¿Borrar todo el historial? Esta acción no se puede deshacer.')) {
        sessionHistory = [];
        localStorage.removeItem('cuentapalabras-history');
        renderHistory();
        updateChart();
    }
}

// ─── Gráfico de evolución ─────────────────────────────────────
function initChart() {
    const ctx = document.getElementById('evolutionChart');
    if (!ctx) return;

    chart = new Chart(ctx.getContext('2d'), {
        type: 'line',
        data: {
            labels: [],
            datasets: [{
                label: 'PPM',
                data: [],
                borderColor: '#7c3aed',
                backgroundColor: 'rgba(124, 58, 237, 0.15)',
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#f59e0b',
                pointRadius: 6,
                pointHoverRadius: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => `${ctx.parsed.y} PPM` } }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(0,0,0,0.05)' },
                    ticks: { color: '#6b7280', font: { family: 'Nunito' } },
                    title: { display: true, text: 'Palabras por Minuto', color: '#6b7280', font: { family: 'Nunito' } }
                },
                x: { grid: { display: false }, ticks: { display: false } }
            }
        }
    });

    updateChart();
}

function updateChart() {
    if (!chart) return;
    const ordered = [...sessionHistory].reverse();
    chart.data.labels = ordered.map((_, i) => `Sesión ${i + 1}`);
    chart.data.datasets[0].data = ordered.map(i => i.ppm);
    chart.update();
}
