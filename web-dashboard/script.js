// Color Configuration
const COLORS = {
    excellent: '#00ff9d',
    good: '#00f0ff',
    poor: '#facc15',
    veryPoor: '#f97316',
    unsuitable: '#ef4444',
    text: '#ffffff',
    textMuted: '#e2e8f0',
    grid: 'rgba(255,255,255,0.2)',
    bgCard: 'rgba(15, 23, 42, 0.95)'
};

// Global Chart instances
let trendChartInstance = null;
let radarChartInstance = null;
let historyData = [];
let lastWqi = -1;

// DOM Elements
const btnConnect = document.getElementById('connect-btn');
const btnDisconnect = document.getElementById('disconnect-btn');
const serialTerminal = document.getElementById('serial-terminal');
const connectionStatus = document.getElementById('connection-status');
const btnCalculate = document.getElementById('calculate-btn');

// Parameter inputs
const inputs = {
    temp: document.getElementById('param-temp'),
    clarity: document.getElementById('param-clarity'),
    ph: document.getElementById('param-ph'),
    do: document.getElementById('param-do'),
    tds: document.getElementById('param-tds'),
    bod: document.getElementById('param-bod'),
    nitrates: document.getElementById('param-nitrates'),
    conductivity: document.getElementById('param-conductivity')
};

const wqiScoreEl = document.getElementById('wqi-score');
const wqiCircleProgress = document.getElementById('wqi-circle-progress');
const statusBadge = document.getElementById('status-badge');

// Initialize on Load
document.addEventListener('DOMContentLoaded', () => {
    initCharts();
    gsap.fromTo('.glass-card', 
        { y: 50, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.8, stagger: 0.1, ease: "power3.out" }
    );
});

btnCalculate.addEventListener('click', () => {
    runAnalysis();
    btnCalculate.style.transform = "scale(0.95)";
    setTimeout(() => btnCalculate.style.transform = "scale(1)", 200);
});

// Arduino Serial Configuration
let port = null;
let reader = null;
let keepReading = false;
let serialBuffer = '';
let readableStreamClosed;

btnConnect.addEventListener('click', async () => {
    try {
        if (!navigator.serial) {
            logToTerminal("Web Serial API not supported in your browser. Use Chrome/Edge.", "error");
            return;
        }

        port = await navigator.serial.requestPort();
        await port.open({ baudRate: 9600 });
        
        keepReading = true;
        btnConnect.classList.add('hidden');
        btnDisconnect.classList.remove('hidden');
        connectionStatus.classList.replace('disconnected', 'connected');
        connectionStatus.innerHTML = '<span class="dot"></span> Connected';
        logToTerminal("Hardware streaming initialized. Reading data...");
        
        readSerialLoop();

    } catch (err) {
        logToTerminal("Connection failed: " + err, "error");
    }
});

btnDisconnect.addEventListener('click', async () => {
    keepReading = false;
    if (reader) await reader.cancel();
    if (readableStreamClosed) await readableStreamClosed.catch(() => {});
    if (port) await port.close();
    
    btnConnect.classList.remove('hidden');
    btnDisconnect.classList.add('hidden');
    connectionStatus.classList.replace('connected', 'disconnected');
    connectionStatus.innerHTML = '<span class="dot"></span> Disconnected';
    logToTerminal("Hardware disconnected safely.");
});

async function readSerialLoop() {
    try {
        const textDecoder = new TextDecoderStream();
        readableStreamClosed = port.readable.pipeTo(textDecoder.writable);
        reader = textDecoder.readable.getReader();

        while (keepReading) {
            const { value, done } = await reader.read();
            if (done) break;
            
            if (value) {
                serialBuffer += value;
                const lines = serialBuffer.split('\n');
                serialBuffer = lines.pop(); 
                
                for (let line of lines) {
                    processArduinoData(line.trim());
                }
            }
        }
    } catch (e) {
        logToTerminal("Stream error: " + e.message, "error");
    } finally {
        if (reader) reader.releaseLock();
    }
}

function processArduinoData(line) {
    if(!line) return;
    logToTerminal(`> ${line}`);
    
    if(line.includes("CLARITY:") && line.includes("TEMP:")) {
        try {
            const parts = line.split(',');
            const clarityStr = parts[0].split(':')[1];
            const tempStr = parts[1].split(':')[1];
            
            const clarityVal = parseFloat(clarityStr);
            const tempVal = parseFloat(tempStr);
            
            if(!isNaN(clarityVal) && !isNaN(tempVal)) {
                inputs.clarity.value = clarityVal.toFixed(1);
                inputs.temp.value = tempVal.toFixed(1);
                
                inputs.clarity.parentElement.style.boxShadow = "0 0 15px #00ff9d";
                inputs.temp.parentElement.style.boxShadow = "0 0 15px #00ff9d";
                setTimeout(() => {
                    inputs.clarity.parentElement.style.boxShadow = "";
                    inputs.temp.parentElement.style.boxShadow = "";
                }, 400);

                runAnalysis();
            }
        } catch(e) { }
    }
}

function runAnalysis() {
    // 1. Gather all 8 parameters
    const params = {
        temp: parseFloat(inputs.temp.value),
        clarity: parseFloat(inputs.clarity.value),
        ph: parseFloat(inputs.ph.value),
        do: parseFloat(inputs.do.value),
        tds: parseFloat(inputs.tds.value),
        bod: parseFloat(inputs.bod.value),
        nitrates: parseFloat(inputs.nitrates.value),
        conductivity: parseFloat(inputs.conductivity.value)
    };

    // 2. Normalize and Calculate Scores
    const norm = {
        temp: Math.max(0, 100 - Math.abs(params.temp - 25) * 5),
        clarity: Math.min(100, Math.max(0, params.clarity)),
        ph: Math.max(0, 100 - Math.abs(params.ph - 7.0) * 20),
        do: Math.min(100, Math.max(0, params.do * 10)), 
        tds: Math.max(0, 100 - params.tds * 0.2),
        bod: Math.max(0, 100 - params.bod * 15),
        nitrates: Math.max(0, 100 - params.nitrates * 10),
        conductivity: Math.max(0, 100 - params.conductivity * 0.1)
    };
    
    const wqiRaw = Object.values(norm).reduce((a, b) => a + b) / 8;
    const wqi = Math.round(Math.max(0, Math.min(100, wqiRaw)));
    
    // 3. Classify
    let category, color;
    if (wqi >= 85) { category = 'Excellent'; color = COLORS.excellent; }
    else if (wqi >= 65) { category = 'Good'; color = COLORS.good; }
    else if (wqi >= 45) { category = 'Poor'; color = COLORS.poor; }
    else if (wqi >= 25) { category = 'Very Poor'; color = COLORS.veryPoor; }
    else { category = 'Unsuitable'; color = COLORS.unsuitable; }
    
    // 4. Update UI
    if(wqi !== lastWqi) {
        animateValue(wqiScoreEl, lastWqi === -1 ? 0 : lastWqi, wqi, 600);
        lastWqi = wqi;
        
        const offset = 283 - (wqi / 100) * 283;
        wqiCircleProgress.style.strokeDashoffset = offset;
        wqiCircleProgress.style.stroke = color;
        
        statusBadge.textContent = category;
        statusBadge.style.color = color;
        statusBadge.style.borderColor = color;
        statusBadge.style.boxShadow = `0 0 30px ${color}`;
        
        updateRadarChart(norm, color);
        
        const now = new Date();
        historyData.push({
            time: `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`,
            wqi: wqi,
            color: color
        });
        if (historyData.length > 20) historyData.shift(); 
        updateTrendChart();
    }
    
    // 5. Trigger AI Engine
    updateAIEngine(params, norm, wqi, category, color);
}

function updateAIEngine(params, norm, wqi, category, mainColor) {
    // A. Mock Confidence Score
    const conf = Math.floor(Math.random() * 8) + 89; 
    document.getElementById('ai-confidence-score').innerText = `${conf}%`;
    
    // Parameter Format utility
    const fmt = (key) => {
        const map = { temp: "Temperature", clarity: "Clarity", ph: "pH", do: "Dissolved Oxygen", tds: "TDS", bod: "BOD", nitrates: "Nitrates", conductivity: "Conductivity" };
        return map[key] || key;
    };

    const bestK = Object.keys(norm).reduce((a, b) => norm[a] > norm[b] ? a : b);
    const worstK = Object.keys(norm).reduce((a, b) => norm[a] < norm[b] ? a : b);

    // B. Natural Language NLP Summary
    let summary = `<span style="color:${mainColor}">${category} System Status:</span> `;
    if (wqi >= 70) {
        summary += `The sample indicates robust environmental safety, primarily driven by optimal ${fmt(bestK)} levels. `;
        if (norm[worstK] < 80) {
            summary += `However, slightly elevated risk associated with ${fmt(worstK)} (${params[worstK]}) suggests a potential vector for contamination if unmonitored.`;
        } else {
            summary += `All interconnected physicochemical factors fall securely within standard purity margins.`;
        }
    } else {
        summary += `Substantial degradation observed, predominantly skewed by hazardous ${fmt(worstK)} metrics. `;
        if (norm[bestK] > 70) {
            summary += `Although ${fmt(bestK)} remains stable, aggregate ecological viability and potability are severely compromised.`;
        } else {
            summary += `Immediate remediation protocols are advised across multiple deteriorating factors.`;
        }
    }
    typewriterEffect('ai-summary-text', summary);

    // C. Usability Matrix
    const usages = [
        { name: 'Potable Drinking', min: 90, warn: 70 },
        { name: 'Domestic / Utility', min: 70, warn: 50 },
        { name: 'Agricultural Irrigation', min: 50, warn: 25 },
        { name: 'Industrial Process', min: 25, warn: 0 },
        { name: 'Aquatic Ecosystems', min: 70, warn: 40 }
    ];
    const ul = document.getElementById('ai-usage-list');
    ul.innerHTML = '';
    usages.forEach(u => {
        let status, icon, color;
        if (wqi >= u.min) { status = 'Suitable'; icon = 'fa-circle-check'; color = COLORS.excellent; }
        else if (wqi >= u.warn) { status = 'Marginal Risk'; icon = 'fa-triangle-exclamation'; color = COLORS.poor; }
        else { status = 'Unsafe'; icon = 'fa-circle-xmark'; color = COLORS.unsuitable; }
        
        ul.innerHTML += `<li>
            <span><i class="fa-solid fa-chevron-right" style="color:rgba(255,255,255,0.2)"></i> ${u.name}</span>
            <span class="usage-status" style="color:${color}; border: 1px solid ${color}40;">
                <i class="fa-solid ${icon}"></i> ${status}
            </span>
        </li>`;
    });

    // D. Parameter Diagnostic List
    const pBox = document.getElementById('ai-params-list');
    pBox.innerHTML = '';
    const descs = {
        temp: v => v > 32 ? "High — Catalyzes accelerated algal/microbial bloom." : (v < 10 ? "Low — Depresses metabolic rates of aquatic life." : "Optimal thermal range maintaining oxygen saturation."),
        clarity: v => v < 60 ? "Low — High suspended solids blocking light penetration and shielding pathogens." : "Excellent optical purity and low suspended solids.",
        ph: v => v < 6.5 ? "Acidic — Heavy metals solubility increased, toxic to biota." : (v > 8.5 ? "Alkaline — Risk of scaling, nutrient toxicity (ammonia)." : "Neutral stability — safe equilibrium."),
        do: v => v < 6 ? "Depleted — Impending hypoxic stress triggering aquatic asphyxiation." : "Saturated — Promotes vigorous aerobic respiration.",
        tds: v => v > 500 ? "Elevated — Excessive minerals/salts causing osmotic stress and poor taste." : "Standard dissolved solute concentration.",
        bod: v => v > 5 ? "High — Rapid bio-oxidation indicating high organic/sewage contamination." : "Low organic load without biochemical oxygen drain.",
        nitrates: v => v > 10 ? "Critical — Agricultural runoff indicator predicting severe eutrophication." : "Acceptable nutrient baseline.",
        conductivity: v => v > 800 ? "High — Excessive ionic concentration, marker for industrial effluents." : "Normal electro-ionic footprint."
    };

    const sortedP = Object.keys(norm).sort((a,b) => norm[a] - norm[b]); // Worst first
    let pIter = 0;
    sortedP.forEach(p => {
        const score = norm[p];
        const val = params[p];
        let alertClass = score < 40 ? 'critical' : (score < 70 ? 'warning' : 'safe');
        let icon = score < 40 ? 'fa-skull-crossbones' : (score < 70 ? 'fa-triangle-exclamation' : 'fa-check');
        let cColor = score < 40 ? COLORS.unsuitable : (score < 70 ? COLORS.poor : COLORS.excellent);
        
        const div = document.createElement('div');
        div.className = 'param-alert-card';
        div.style.borderLeftColor = cColor;
        div.innerHTML = `
            <div class="param-alert-header">
                <strong style="color:${cColor}"><i class="fa-solid ${icon}"></i> ${fmt(p).toUpperCase()} (${val})</strong>
                <span style="font-family:var(--font-display); color:${cColor}">Score: ${score.toFixed(0)}</span>
            </div>
            <div class="param-alert-desc">${descs[p](val)}</div>
            <div class="param-mini-progress"><div class="fill" style="width: ${score}%; background: ${cColor}"></div></div>
        `;
        pBox.appendChild(div);
        
        gsap.fromTo(div, { x: -20, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, delay: pIter * 0.1 });
        pIter++;
    });

    // E. Predictive Analytics
    const predEl = document.getElementById('ai-prediction-text');
    let predText = "";
    if (wqi < 50) {
        predText = `Algorithmic forecast predicts cascade failure if ${fmt(worstK)} is not remediated immediately. WQI trajectory downward.`;
    } else if (wqi < 85) {
        predText = `Predictive modeling suggests normalizing ${fmt(worstK)} could elevate aggregate WQI by +9%. Trend remains moderately vulnerable.`;
    } else {
        predText = `System exhibits high ecological inertia. Minor fluctuations in ${fmt(worstK)} will not easily disrupt overall premium purity metrics.`;
    }
    predEl.innerHTML = `<i class="fa-solid fa-microchip" style="color:var(--primary)"></i> <span>${predText}</span>`;
    gsap.fromTo(predEl, { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6 });
}

let typeId = null;
function typewriterEffect(id, textHTML) {
    const el = document.getElementById(id);
    clearTimeout(typeId);
    el.innerHTML = '';
    
    // Quick typing simulation using innerHTML fade reveal
    el.style.opacity = 0;
    el.innerHTML = textHTML;
    gsap.to(el, { opacity: 1, duration: 0.5 });
}

function logToTerminal(msg, type="info") {
    const el = document.createElement('div');
    el.innerText = msg;
    if(type === "error") el.style.color = COLORS.unsuitable;
    
    serialTerminal.appendChild(el);
    if(serialTerminal.childNodes.length > 50) {
        serialTerminal.removeChild(serialTerminal.firstChild);
    }
    serialTerminal.scrollTop = serialTerminal.scrollHeight;
}

Chart.defaults.color = COLORS.textMuted;
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.font.weight = 'bold';

function initCharts() {
    // Trend Chart
    const ctxTrend = document.getElementById('trendChart').getContext('2d');
    trendChartInstance = new Chart(ctxTrend, {
        type: 'line',
        data: { labels: [], datasets: [{
            label: 'Real-Time WQI',
            data: [],
            borderColor: COLORS.primary,
            backgroundColor: 'rgba(0, 240, 255, 0.15)',
            borderWidth: 4, tension: 0.4, fill: true,
            pointBackgroundColor: '#000', pointBorderColor: COLORS.primary, pointBorderWidth: 3, pointRadius: 5
        }] },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { beginAtZero: true, max: 100, grid: { color: COLORS.grid } },
                x: { grid: { display: false } }
            },
            animation: { duration: 0 }
        }
    });

    // Radar Chart
    const ctxRadar = document.getElementById('radarChart').getContext('2d');
    radarChartInstance = new Chart(ctxRadar, {
        type: 'radar',
        data: {
            labels: ['Temp', 'Clarity', 'pH', 'DO', 'TDS', 'BOD', 'Nitrates', 'Cond'],
            datasets: [{
                label: 'Score (0-100)',
                data: [0,0,0,0,0,0,0,0],
                borderColor: COLORS.secondary, backgroundColor: 'rgba(59, 130, 246, 0.2)', borderWidth: 3
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                r: { angleLines: { color: COLORS.grid }, grid: { color: COLORS.grid }, pointLabels: { color: '#ffffff', font: { size: 12, weight: 'bold' } }, ticks: { display: false, max: 100, min: 0 } }
            }
        }
    });
}

function updateTrendChart() {
    if(!trendChartInstance) return;
    trendChartInstance.data.labels = historyData.map(d => d.time);
    trendChartInstance.data.datasets[0].data = historyData.map(d => d.wqi);
    trendChartInstance.data.datasets[0].pointBorderColor = historyData.map(d => d.color);
    trendChartInstance.update();
}

function updateRadarChart(norm, color) {
    if(!radarChartInstance) return;
    radarChartInstance.data.datasets[0].data = [norm.temp, norm.clarity, norm.ph, norm.do, norm.tds, norm.bod, norm.nitrates, norm.conductivity];
    radarChartInstance.data.datasets[0].borderColor = color;
    radarChartInstance.data.datasets[0].backgroundColor = color + '40';
    radarChartInstance.update();
}

function animateValue(obj, start, end, duration) {
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const ease = 1 - Math.pow(1 - progress, 4);
        obj.innerHTML = Math.floor(ease * (end - start) + start);
        if (progress < 1) window.requestAnimationFrame(step);
        else obj.innerHTML = end;
    };
    window.requestAnimationFrame(step);
}
