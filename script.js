const GEMINI_PROXY_URL = "nuclear-gemini-proxy.caochenkai12kai.workers.dev";

function calcXi(A) {
    if (A <= 1) return 1;
    const num = Math.pow(A - 1, 2);
    const den = 2 * A;
    return 1 + (num / den) * Math.log((A - 1) / (A + 1));
}

const MODERATORS = {
    H1: { name: "氫 ¹H（輕水）", A: 1, xi: 1.0 },
    H2: { name: "氘 ²H（重水）", A: 2, xi: calcXi(2) },
    He4: { name: "氦 ⁴He", A: 4, xi: calcXi(4) },
    C12: { name: "碳 ¹²C（石墨）", A: 12, xi: calcXi(12) },
    O16: { name: "氧 ¹⁶O", A: 16, xi: calcXi(16) },
    U238: { name: "鈾-238 ²³⁸U", A: 238, xi: calcXi(238) },
};

const TOOLS = {
    decay: {
        title: "放射性衰變曲線",
        xLabel: "時間 t (天)",
        yLabel: "活度 A (Bq)",
        xRange: (p) => [0, p.tMax],
        params: [
            { key: "a0", label: "初始活度 A₀ (Bq)", value: 500 },
            { key: "halfLife", label: "半衰期 T₁/₂ (天)", value: 8 },
            { key: "tMax", label: "模擬總時間 (天)", value: 40 },
        ],
        preset: { a0: 800, halfLife: 8.02, tMax: 48 },
        fn: (t, p) => p.a0 * Math.pow(0.5, t / p.halfLife),
        invFn: (a, p) => (a > 0 && p.a0 > 0 ? -p.halfLife * Math.log2(a / p.a0) : NaN),
        summary: (p) => {
            const endA = p.a0 * Math.pow(0.5, p.tMax / p.halfLife);
            const ratio = p.a0 > 0 ? (endA / p.a0) * 100 : 0;
            return `經過 ${formatDisplayNumber(p.tMax)} 天後，剩餘活度為 <strong>${formatDisplayNumber(endA)} Bq</strong>（約初始值的 <strong>${ratio.toFixed(2)}%</strong>）。`;
        },
    },

    moderation: {
        title: "中子碰撞減速",
        xLabel: "碰撞次數 n",
        yLabel: "中子能量 E (eV)",
        xRange: (p) => {
            const nAvg =
                p.e0 > 0 && p.eTarget > 0 && p.e0 > p.eTarget && p.xi > 0
                    ? Math.log(p.e0 / p.eTarget) / p.xi
                    : 20;
            return [0, Math.max(5, Math.ceil(nAvg * 1.25))];
        },
        params: [
            { key: "e0", label: "原始能量 E₀ (eV)", value: 2e6 },
            { key: "eTarget", label: "目標能量 E (eV)", value: 0.0253 },
            { key: "xi", label: "減速參數 ξ（可微調）", value: calcXi(12) },
        ],
        preset: { e0: 2e6, eTarget: 0.0253, xi: 1.0, modKey: "H1" },
        defaultModKey: "C12",
        fn: (n, p) => p.e0 * Math.exp(-p.xi * n),
        invFn: (e, p) => (e > 0 && p.e0 > 0 && p.xi > 0 ? Math.log(p.e0 / e) / p.xi : NaN),
        summary: (p) => {
            if (!(p.e0 > 0 && p.eTarget > 0 && p.xi > 0)) {
                return "請輸入大於 0 的原始能量、目標能量與 ξ。";
            }
            const nAvg = Math.log(p.e0 / p.eTarget) / p.xi;
            return `靶核 ξ = <strong>${p.xi.toFixed(4)}</strong>；從 ${formatDisplayNumber(p.e0)} eV 減速至 ${formatDisplayNumber(p.eTarget)} eV，平均需 <strong>${formatDisplayNumber(nAvg)}</strong> 次碰撞。`;
        },
    },
};

const UNIT_CATS = {
    activity: {
        note: "基準：1 Ci = 3.7 × 10¹⁰ Bq（精確定義）。",
        units: {
            Bq: 1,
            kBq: 1e3,
            MBq: 1e6,
            GBq: 1e9,
            TBq: 1e12,
            pCi: 0.037,
            nCi: 37,
            uCi: 3.7e4,
            mCi: 3.7e7,
            Ci: 3.7e10,
        },
        defaultFrom: "MBq",
        defaultTo: "mCi",
    },
    dose: {
        note: "劑量與劑量率共用同比例換算（Sv/rem 等價；輻射加權因子 w_R 需另計）。",
        units: {
            nSv: 1e-9,
            uSv: 1e-6,
            mSv: 1e-3,
            Sv: 1,
            mrem: 1e-5,
            rem: 1e-2,
            "uSv/h": 1e-6,
            "mSv/h": 1e-3,
            "Sv/h": 1,
            "mrem/h": 1e-5,
            "rem/h": 1e-2,
        },
        defaultFrom: "mSv",
        defaultTo: "mrem",
    },
};

const homeView = document.getElementById("homeView");
const toolView = document.getElementById("toolView");
const converterView = document.getElementById("converterView");
const geminiView = document.getElementById("geminiView");
const backBtn = document.getElementById("backBtn");
const presetBtn = document.getElementById("presetBtn");
const pageTitle = document.getElementById("pageTitle");
const controlsEl = document.getElementById("controls");
const logToggle = document.getElementById("logScaleToggle");
const canvas = document.getElementById("plotCanvas");
const ctx = canvas ? canvas.getContext("2d") : null;
const readoutEl = document.getElementById("readout");
const summaryEl = document.getElementById("summary");

const calcX = document.getElementById("calcX");
const calcY = document.getElementById("calcY");
const calcXLabel = document.getElementById("calcXLabel");
const calcYLabel = document.getElementById("calcYLabel");
const clearLookupBtn = document.getElementById("clearLookupBtn");
const lookupHint = document.getElementById("lookupHint");

const convFromVal = document.getElementById("convFromVal");
const convToVal = document.getElementById("convToVal");
const convFromUnit = document.getElementById("convFromUnit");
const convToUnit = document.getElementById("convToUnit");
const convNote = document.getElementById("convNote");

const geminiAtomInput = document.getElementById("geminiAtomInput");
const geminiParamSelect = document.getElementById("geminiParamSelect");
const geminiAskBtn = document.getElementById("geminiAskBtn");
const geminiResult = document.getElementById("geminiResult");

let currentKey = null;
let currentParams = {};
let currentModKey = "C12";
let lastBounds = null;
let lookupPoint = null;
let isSyncingLookup = false;

let currentCat = "activity";
let isConvSyncing = false;

function setHidden(el, value) {
    if (el) el.hidden = value;
}

function setHashSafe(hash) {
    try {
        history.replaceState(null, "", hash ? `#${hash}` : location.pathname + location.search);
    } catch (_) {
        location.hash = hash || "";
    }
}

function openHome() {
    currentKey = null;
    lookupPoint = null;
    setHidden(homeView, false);
    setHidden(toolView, true);
    setHidden(converterView, true);
    setHidden(geminiView, true);
    setHidden(backBtn, true);
    setHidden(presetBtn, true);
    if (pageTitle) pageTitle.textContent = "核工與輻安計算中心";
    setHashSafe("");
}

function clearLookup() {
    lookupPoint = null;
    isSyncingLookup = true;
    if (calcX) calcX.value = "";
    if (calcY) calcY.value = "";
    isSyncingLookup = false;
    if (lookupHint) lookupHint.textContent = "";
    draw();
}

function syncCalcLabels() {
    if (!currentKey || !calcXLabel || !calcYLabel) return;
    const tool = TOOLS[currentKey];
    calcXLabel.textContent = tool.xLabel;
    calcYLabel.textContent = tool.yLabel;
    clearLookup();
}

function openTool(key) {
    const tool = TOOLS[key];
    if (!tool) return;
    currentKey = key;
    currentParams = {};
    tool.params.forEach((item) => {
        currentParams[item.key] = item.value;
    });
    if (key === "moderation") {
        currentModKey = tool.defaultModKey || "C12";
        currentParams.xi = MODERATORS[currentModKey].xi;
    }

    setHidden(homeView, true);
    setHidden(toolView, false);
    setHidden(converterView, true);
    setHidden(geminiView, true);
    setHidden(backBtn, false);
    setHidden(presetBtn, false);
    if (pageTitle) pageTitle.textContent = tool.title;
    if (logToggle) logToggle.checked = key === "moderation";
    setHashSafe(key);

    renderControls(tool);
    syncCalcLabels();
    draw();
}

function populateUnits(catKey) {
    const cat = UNIT_CATS[catKey];
    if (!cat || !convFromUnit || !convToUnit) return;
    const keys = Object.keys(cat.units);
    convFromUnit.innerHTML = keys.map((u) => `<option value="${u}">${u}</option>`).join("");
    convToUnit.innerHTML = keys.map((u) => `<option value="${u}">${u}</option>`).join("");
    convFromUnit.value = cat.defaultFrom;
    convToUnit.value = cat.defaultTo;
    if (convNote) convNote.textContent = cat.note;
}

function convertValue(direction) {
    if (isConvSyncing || !converterView || !convFromUnit || !convToUnit) return;
    const factors = UNIT_CATS[currentCat]?.units;
    if (!factors) return;
    const fFrom = factors[convFromUnit.value];
    const fTo = factors[convToUnit.value];

    isConvSyncing = true;
    if (direction === "to") {
        const v = parseFloat(convFromVal?.value ?? "");
        if (convToVal) {
            convToVal.value = Number.isFinite(v) ? Number(((v * fFrom) / fTo).toPrecision(6)) : "";
        }
    } else {
        const v = parseFloat(convToVal?.value ?? "");
        if (convFromVal) {
            convFromVal.value = Number.isFinite(v) ? Number(((v * fTo) / fFrom).toPrecision(6)) : "";
        }
    }
    isConvSyncing = false;
}

function openConverter() {
    currentKey = null;
    lookupPoint = null;
    setHidden(homeView, true);
    setHidden(toolView, true);
    setHidden(converterView, false);
    setHidden(geminiView, true);
    setHidden(backBtn, false);
    setHidden(presetBtn, true);
    if (pageTitle) pageTitle.textContent = "單位換算";
    setHashSafe("converter");

    populateUnits(currentCat);
    if (convFromVal) convFromVal.value = "1";
    convertValue("to");
}

function openGemini() {
    currentKey = null;
    lookupPoint = null;
    setHidden(homeView, true);
    setHidden(toolView, true);
    setHidden(converterView, true);
    setHidden(geminiView, false);
    setHidden(backBtn, false);
    setHidden(presetBtn, true);
    if (pageTitle) pageTitle.textContent = "原子數據查詢";
    setHashSafe("gemini");
}

async function askGemini() {
    const atom = (geminiAtomInput?.value || "").trim();
    const option = geminiParamSelect?.value || "原子質量";

    if (!atom) {
        if (geminiResult) geminiResult.textContent = "請先輸入原子類別（例如 U-235、I-131、Co-60）。";
        return;
    }
    if (!GEMINI_API_KEY) {
        if (geminiResult) {
            geminiResult.textContent = "尚未設定 config.local.js 的 window.GEMINI_API_KEY。";
        }
        return;
    }

    if (geminiAskBtn) geminiAskBtn.disabled = true;
    if (geminiResult) geminiResult.textContent = `查詢中：${atom}（${option}）...`;

    try {
        const prompt = `請針對原子類別「${atom}」提供「${option}」的數據。不須解釋只要數據。`;
        const res = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": GEMINI_API_KEY,
                },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }],
                }),
            }
        );

        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`HTTP ${res.status}：${errText.slice(0, 200)}`);
        }

        const data = await res.json();
        const text =
            data?.candidates?.[0]?.content?.parts
                ?.map((part) => part.text || "")
                .join("")
                .trim() || "未收到回覆內容。";

        if (geminiResult) geminiResult.textContent = text;
    } catch (err) {
        if (geminiResult) geminiResult.textContent = `查詢失敗：${err.message}`;
    } finally {
        if (geminiAskBtn) geminiAskBtn.disabled = false;
    }
}

function renderControls(tool) {
    if (!controlsEl) return;
    controlsEl.innerHTML = "";
    const inputRefs = {};

    if (currentKey === "moderation") {
        const modGroup = document.createElement("div");
        modGroup.className = "control-group";

        const modLabel = document.createElement("label");
        modLabel.textContent = "撞擊核種／減速劑";

        const select = document.createElement("select");
        Object.entries(MODERATORS).forEach(([key, mod]) => {
            const opt = document.createElement("option");
            opt.value = key;
            opt.textContent = `${mod.name}（ξ = ${mod.xi.toFixed(3)}）`;
            select.appendChild(opt);
        });
        select.value = currentModKey;

        select.addEventListener("change", (e) => {
            currentModKey = e.target.value;
            const mod = MODERATORS[currentModKey];
            if (!mod) return;
            currentParams.xi = mod.xi;
            if (inputRefs.xi) inputRefs.xi.value = Number(mod.xi.toFixed(6));
            syncLookupAfterParamChange();
            draw();
        });

        modGroup.appendChild(modLabel);
        modGroup.appendChild(select);
        controlsEl.appendChild(modGroup);
    }

    tool.params.forEach((item) => {
        const group = document.createElement("div");
        group.className = "control-group";

        const label = document.createElement("label");
        label.innerHTML = `<span>${item.label}</span>`;

        const num = document.createElement("input");
        num.type = "number";
        num.step = "any";
        num.value = currentParams[item.key];
        inputRefs[item.key] = num;

        num.addEventListener("input", (e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isFinite(parsed)) return;
            if (
                (item.key === "halfLife" ||
                    item.key === "tMax" ||
                    item.key === "e0" ||
                    item.key === "eTarget" ||
                    item.key === "xi") &&
                parsed <= 0
            ) {
                return;
            }
            currentParams[item.key] = parsed;
            syncLookupAfterParamChange();
            draw();
        });

        group.appendChild(label);
        group.appendChild(num);
        controlsEl.appendChild(group);
    });
}

function syncLookupAfterParamChange() {
    if (!lookupPoint || !calcX || !calcY || !currentKey) return;
    const y = TOOLS[currentKey].fn(lookupPoint.x, currentParams);
    lookupPoint.y = y;
    isSyncingLookup = true;
    calcY.value = Number.isFinite(y) ? Number(y.toPrecision(6)) : "";
    isSyncingLookup = false;
}

function formatDisplayNumber(v) {
    if (!Number.isFinite(v)) return "無定義";
    if (v === 0) return "0";
    const abs = Math.abs(v);
    if (abs >= 1e9 || abs < 1e-4) {
        return v.toExponential(3);
    }
    return Number(v.toPrecision(6)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

function formatTickNumber(v) {
    if (!Number.isFinite(v)) return "";
    if (v === 0) return "0";
    const abs = Math.abs(v);
    if (abs >= 1e9 || abs < 1e-4) {
        return v.toExponential(1);
    }
    return Number(v.toPrecision(4)).toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function niceStep(range, targetCount = 6) {
    const rough = range / Math.max(targetCount, 1);
    const exp = Math.floor(Math.log10(Math.max(rough, 1e-12)));
    const pow10 = Math.pow(10, exp);
    const frac = rough / pow10;

    let niceFrac = 1;
    if (frac <= 1) niceFrac = 1;
    else if (frac <= 2) niceFrac = 2;
    else if (frac <= 5) niceFrac = 5;
    else niceFrac = 10;

    return niceFrac * pow10;
}

function buildLinearTicks(minVal, maxVal, targetCount = 6, forceZeroMin = false) {
    let lo = forceZeroMin ? 0 : minVal;
    let hi = maxVal;
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) {
        lo = 0;
        hi = 10;
    }

    const step = niceStep(hi - lo, targetCount);
    const start = forceZeroMin ? 0 : Math.floor(lo / step) * step;
    const end = Math.ceil(hi / step) * step;

    const ticks = [];
    let count = 0;
    for (let v = start; v <= end + step * 1e-9 && count < 200; v += step, count++) {
        const clean = Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(10));
        ticks.push(clean);
    }

    return { min: start, max: end, step, ticks };
}

function buildLogTicks(positiveVals, maxDecades = 8) {
    const minPos = positiveVals.length ? Math.min(...positiveVals) : 1;
    const maxPos = positiveVals.length ? Math.max(...positiveVals) : 10;

    const expMax = Math.ceil(Math.log10(Math.max(maxPos, 1e-300)));
    const rawExpMin = Math.floor(Math.log10(Math.max(minPos, 1e-300)));
    const expMin = Math.max(rawExpMin, expMax - maxDecades);
    const safeExpMax = expMin === expMax ? expMax + 1 : expMax;

    const majorTicks = [];
    for (let e = expMin; e <= safeExpMax; e++) {
        majorTicks.push(e);
    }

    const minorTicks = [];
    for (let e = expMin; e < safeExpMax; e++) {
        for (let m = 2; m <= 9; m++) {
            minorTicks.push(Math.log10(m * Math.pow(10, e)));
        }
    }

    return { min: expMin, max: safeExpMax, majorTicks, minorTicks };
}

function drawLogTickLabel(exp, x, y) {
    if (!ctx) return;
    ctx.save();
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#475569";

    const expText = String(exp);
    ctx.font = "10px sans-serif";
    const expWidth = ctx.measureText(expText).width;

    ctx.font = "12px sans-serif";
    const baseText = "10";
    const baseWidth = ctx.measureText(baseText).width;

    const totalWidth = baseWidth + expWidth;
    ctx.fillText(baseText, x - expWidth, y);

    ctx.textAlign = "left";
    ctx.font = "10px sans-serif";
    ctx.fillText(expText, x - totalWidth + baseWidth, y - 4);
    ctx.restore();
}

function drawLookupOverlay(toCanvasX, toCanvasY, pad, plotW, plotH, useLog) {
    if (!ctx || !lookupPoint) return;
    const { x, y } = lookupPoint;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const mappedY = useLog ? (y > 0 ? Math.log10(y) : NaN) : y;
    if (!Number.isFinite(mappedY)) return;

    const cx = toCanvasX(x);
    const cy = toCanvasY(mappedY);

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, plotW, plotH);
    ctx.clip();

    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = "#ea580c";
    ctx.lineWidth = 1.5;

    if (cx >= pad.left && cx <= pad.left + plotW) {
        ctx.beginPath();
        ctx.moveTo(cx, pad.top);
        ctx.lineTo(cx, pad.top + plotH);
        ctx.stroke();
    }
    if (cy >= pad.top && cy <= pad.top + plotH) {
        ctx.beginPath();
        ctx.moveTo(pad.left, cy);
        ctx.lineTo(pad.left + plotW, cy);
        ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function draw() {
    if (!currentKey || !canvas || !ctx) return;
    const tool = TOOLS[currentKey];
    const [rawXMin, rawXMax] = tool.xRange(currentParams);
    const useLog = Boolean(logToggle && logToggle.checked);

    const samples = 300;
    const rawPoints = [];
    let rawYMin = Infinity;
    let rawYMax = -Infinity;

    for (let i = 0; i <= samples; i++) {
        const x = rawXMin + (i / samples) * (rawXMax - rawXMin);
        const rawY = tool.fn(x, currentParams);
        rawPoints.push({ x, rawY });
        if (Number.isFinite(rawY)) {
            if (rawY < rawYMin) rawYMin = rawY;
            if (rawY > rawYMax) rawYMax = rawY;
        }
    }

    const xAxis = buildLinearTicks(rawXMin, rawXMax, 6, currentKey === "decay" || currentKey === "moderation");
    const xMin = xAxis.min;
    const xMax = xAxis.max;

    let yMin;
    let yMax;
    let yLinearTicks = null;
    let yLogData = null;

    if (useLog) {
        const positiveVals = rawPoints.map((p) => p.rawY).filter((v) => Number.isFinite(v) && v > 0);
        yLogData = buildLogTicks(positiveVals, 8);
        yMin = yLogData.min;
        yMax = yLogData.max;
    } else {
        const forceZero = rawYMin >= 0 && rawYMax > 0 && rawYMin / rawYMax <= 0.25;
        yLinearTicks = buildLinearTicks(rawYMin, rawYMax, 6, forceZero);
        yMin = yLinearTicks.min;
        yMax = yLinearTicks.max;
    }

    const W = canvas.width;
    const H = canvas.height;
    const pad = { top: 28, right: 24, bottom: 48, left: 82 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const toCanvasX = (x) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
    const toCanvasY = (y) => pad.top + ((yMax - y) / (yMax - yMin)) * plotH;

    lastBounds = { xMin, xMax, yMin, yMax, pad, plotW, plotH, useLog };

    ctx.clearRect(0, 0, W, H);
    ctx.font = "12px sans-serif";

    xAxis.ticks.forEach((xv) => {
        const gx = toCanvasX(xv);
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, pad.top);
        ctx.lineTo(gx, H - pad.bottom);
        ctx.stroke();

        ctx.fillStyle = "#64748b";
        ctx.textAlign = "center";
        ctx.fillText(formatTickNumber(xv), gx, H - pad.bottom + 18);
    });

    if (useLog && yLogData) {
        ctx.strokeStyle = "#f1f5f9";
        ctx.lineWidth = 1;
        yLogData.minorTicks.forEach((ly) => {
            if (ly < yMin || ly > yMax) return;
            const gy = toCanvasY(ly);
            ctx.beginPath();
            ctx.moveTo(pad.left, gy);
            ctx.lineTo(W - pad.right, gy);
            ctx.stroke();
        });

        yLogData.majorTicks.forEach((exp) => {
            const gy = toCanvasY(exp);
            ctx.strokeStyle = "#cbd5e1";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(pad.left, gy);
            ctx.lineTo(W - pad.right, gy);
            ctx.stroke();

            drawLogTickLabel(exp, pad.left - 10, gy);
        });
    } else if (yLinearTicks) {
        yLinearTicks.ticks.forEach((yv) => {
            const gy = toCanvasY(yv);
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(pad.left, gy);
            ctx.lineTo(W - pad.right, gy);
            ctx.stroke();

            ctx.fillStyle = "#64748b";
            ctx.textAlign = "right";
            ctx.fillText(formatTickNumber(yv), pad.left - 10, gy + 4);
        });
    }

    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, plotW, plotH);
    ctx.clip();

    ctx.strokeStyle = "#0f766e";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let started = false;

    for (let i = 0; i <= samples; i++) {
        const x = xMin + (i / samples) * (xMax - xMin);
        const rawY = tool.fn(x, currentParams);
        let y;
        if (useLog) {
            if (!Number.isFinite(rawY) || rawY <= 0) {
                started = false;
                continue;
            }
            y = Math.log10(rawY);
        } else {
            if (!Number.isFinite(rawY)) {
                started = false;
                continue;
            }
            y = rawY;
        }

        const cx = toCanvasX(x);
        const cy = toCanvasY(y);
        if (!started) {
            ctx.moveTo(cx, cy);
            started = true;
        } else {
            ctx.lineTo(cx, cy);
        }
    }
    ctx.stroke();
    ctx.restore();

    drawLookupOverlay(toCanvasX, toCanvasY, pad, plotW, plotH, useLog);

    ctx.fillStyle = "#1e293b";
    ctx.font = "13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tool.xLabel, pad.left + plotW / 2, H - 12);

    ctx.save();
    ctx.translate(18, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(useLog ? `log₁₀(${tool.yLabel})` : tool.yLabel, 0, 0);
    ctx.restore();

    if (summaryEl) summaryEl.innerHTML = tool.summary(currentParams);
}

canvas?.addEventListener("mousemove", (e) => {
    if (!currentKey || !lastBounds || !readoutEl) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const mx = (e.clientX - rect.left) * scaleX;
    const { xMin, xMax, pad, plotW } = lastBounds;

    if (mx < pad.left || mx > pad.left + plotW) {
        readoutEl.textContent = "移動滑鼠到圖表上可讀取座標數值";
        return;
    }

    const x = xMin + ((mx - pad.left) / plotW) * (xMax - xMin);
    const y = TOOLS[currentKey].fn(x, currentParams);
    readoutEl.textContent = `游標讀值 → x = ${formatDisplayNumber(x)}，y = ${formatDisplayNumber(y)}`;
});

if (calcX && calcY) {
    calcX.addEventListener("input", () => {
        if (isSyncingLookup || !currentKey) return;
        const raw = calcX.value.trim();
        if (raw === "") {
            clearLookup();
            return;
        }
        const x = parseFloat(raw);
        if (!Number.isFinite(x)) return;

        const y = TOOLS[currentKey].fn(x, currentParams);
        isSyncingLookup = true;
        calcY.value = Number.isFinite(y) ? Number(y.toPrecision(6)) : "";
        isSyncingLookup = false;

        lookupPoint = { x, y };
        if (lookupHint) {
            lookupHint.textContent = Number.isFinite(y) ? "已定位於曲線" : "超出定義域";
        }
        draw();
    });

    calcY.addEventListener("input", () => {
        if (isSyncingLookup || !currentKey) return;
        const raw = calcY.value.trim();
        if (raw === "") {
            clearLookup();
            return;
        }
        const y = parseFloat(raw);
        if (!Number.isFinite(y)) return;

        const x = TOOLS[currentKey].invFn(y, currentParams);
        isSyncingLookup = true;
        calcX.value = Number.isFinite(x) ? Number(x.toPrecision(6)) : "";
        isSyncingLookup = false;

        if (Number.isFinite(x)) {
            lookupPoint = { x, y };
            if (lookupHint) lookupHint.textContent = "已反算並定位";
        } else {
            lookupPoint = null;
            if (lookupHint) lookupHint.textContent = "此目標值無實數解";
        }
        draw();
    });
}

clearLookupBtn?.addEventListener("click", clearLookup);

document.querySelectorAll(".cat-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".cat-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        currentCat = btn.dataset.cat;
        populateUnits(currentCat);
        convertValue("to");
    });
});

convFromVal?.addEventListener("input", () => convertValue("to"));
convToVal?.addEventListener("input", () => convertValue("from"));
convFromUnit?.addEventListener("change", () => convertValue("to"));
convToUnit?.addEventListener("change", () => convertValue("to"));

geminiAskBtn?.addEventListener("click", askGemini);
geminiAtomInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") askGemini();
});

homeView?.addEventListener("click", (e) => {
    const card = e.target.closest(".card");
    if (!card) return;
    const key = card.dataset.tool;
    if (key === "converter") openConverter();
    else if (key === "gemini") openGemini();
    else openTool(key);
});

backBtn?.addEventListener("click", openHome);
logToggle?.addEventListener("change", draw);

presetBtn?.addEventListener("click", () => {
    if (!currentKey) return;
    const tool = TOOLS[currentKey];
    currentParams = { ...tool.preset };
    if (currentKey === "moderation" && tool.preset.modKey) {
        currentModKey = tool.preset.modKey;
        currentParams.xi = MODERATORS[currentModKey].xi;
    }
    renderControls(tool);
    syncCalcLabels();
    draw();
});

window.addEventListener("DOMContentLoaded", () => {
    try {
        const hash = location.hash.replace("#", "");
        if (hash === "converter") openConverter();
        else if (hash === "gemini") openGemini();
        else if (hash && TOOLS[hash]) openTool(hash);
        else openHome();
    } catch (err) {
        console.error(err);
        document.body.innerHTML = `<pre style="padding:20px;color:#b91c1c;">啟動失敗：${err.message}</pre>`;
    }
});