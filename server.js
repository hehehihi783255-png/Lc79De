/* ==================================================================
   DENIUS AI API - server.js
   Chạy:  node server.js     (cần Node 18 trở lên, không cần cài thêm gói)
   Cổng:  process.env.PORT hoặc 3000

   Endpoint:
     GET /api/taixiu   -> [ phiên vừa chấm (có KetQua), phiên đang dự đoán ]
     GET /api/lichsu   -> 50 phiên đã chấm gần nhất
     GET /             -> chữ hướng dẫn
================================================================== */

"use strict";

const http = require("http");

const ADMIN = "@DENIUS09";

/* ==================================================================
   THUẬT TOÁN — DENIUS TTOAN QUANTUM TX (chép nguyên văn từ file Denius.html)
   Input: lịch sử T/X theo thứ tự cũ -> mới.
   Output: direction = "T" (TÀI) | "X" (XỈU) | null (CHỜ)
================================================================== */

/* ===== ENGINE:BEGIN ===== */

const DENIUS_TTOAN = (() => {

    const VERSION = "QUANTUM-1.0";
    const MIN_HISTORY = 12;
    const MAX_HISTORY = 10000;
    const ALPHA = 1;

    const OTHER = "UNKNOWN";

    // ========================================================
    // 01. DATA NORMALIZATION
    // ========================================================

    function normalize(input) {
        let data = input;

        if (typeof input === "string") {
            data = input
                .split(/[\s,;|]+/)
                .filter(Boolean);
        }

        if (!Array.isArray(data)) {
            throw new TypeError("History must be an array or string");
        }

        const result = [];

        for (const item of data.slice(-MAX_HISTORY)) {
            let value = item;

            if (item && typeof item === "object") {
                value =
                    item.result ??
                    item.ketqua ??
                    item.value ??
                    item.outcome;
            }

            if (typeof value === "number") {
                if (value === 1) value = "T";
                else if (value === 0) value = "X";
                else continue;
            }

            if (typeof value !== "string") continue;

            const v = value.trim().toUpperCase();

            if (["T", "TAI", "TÀI", "BIG"].includes(v)) {
                result.push("T");
            } else if (
                ["X", "XIU", "XỈU", "SMALL"].includes(v)
            ) {
                result.push("X");
            }
        }

        return result;
    }

    // ========================================================
    // 02. BASIC UTILITIES
    // ========================================================

    function clamp(n, min, max) {
        return Math.max(min, Math.min(max, n));
    }

    function round(n, digits = 2) {
        const p = 10 ** digits;
        return Math.round(n * p) / p;
    }

    function count(arr, value) {
        return arr.filter(x => x === value).length;
    }

    function entropy(arr) {
        if (!arr.length) return 0;

        let h = 0;

        for (const v of ["T", "X"]) {
            const p = count(arr, v) / arr.length;

            if (p > 0) {
                h -= p * Math.log2(p);
            }
        }

        return h;
    }

    function balance(arr) {
        if (!arr.length) return 0;

        return round(
            Math.abs(count(arr, "T") - count(arr, "X"))
            / arr.length * 100
        );
    }

    function majority(arr) {
        const t = count(arr, "T");
        const x = count(arr, "X");

        if (t === x) return null;
        return t > x ? "T" : "X";
    }

    function opposite(v) {
        return v === "T" ? "X" : "T";
    }

    // ========================================================
    // 03. RUN-LENGTH ENGINE
    // ========================================================

    function getRuns(history) {
        const runs = [];

        for (const value of history) {
            const last = runs[runs.length - 1];

            if (last && last.side === value) {
                last.length++;
                last.end++;
            } else {
                runs.push({
                    side: value,
                    length: 1,
                    start: runs.length ? runs[runs.length - 1].end + 1 : 0,
                    end: runs.length ? runs[runs.length - 1].end + 1 : 0
                });
            }
        }

        return runs;
    }

    function runAnalysis(history) {
        const runs = getRuns(history);
        const current = runs[runs.length - 1];

        const distribution = {};

        for (const run of runs) {
            distribution[run.length] =
                (distribution[run.length] || 0) + 1;
        }

        const sameSideRuns = runs.filter(
            r => r.side === current?.side
        );

        const historicalLengths = sameSideRuns
            .slice(0, -1)
            .map(r => r.length);

        const average = historicalLengths.length
            ? historicalLengths.reduce((a, b) => a + b, 0)
              / historicalLengths.length
            : 0;

        const completed = runs.slice(0, -1);
        const similar = completed.filter(
            r => r.side === current?.side &&
                 r.length === current?.length
        );

        const continuationRate = similar.length
            ? similar.filter((r, i) => {
                const next = completed[
                    completed.indexOf(r) + 1
                ];
                return next && next.side === r.side;
            }).length / similar.length
            : null;

        return {
            runs,
            current: current || null,
            distribution,
            averageHistoricalLength: round(average),
            similarOccurrences: similar.length,
            continuationRate: continuationRate === null
                ? null
                : round(continuationRate * 100)
        };
    }

    // ========================================================
    // 04. PATTERN REGISTRY
    // ========================================================

    function patternAnalysis(history) {
        const patterns = [];
        const seen = new Set();

        function add(type, name, detail, signal, strength, evidence) {
            const signature = `${type}:${signal}:${detail}`;

            if (seen.has(signature)) return;
            seen.add(signature);

            patterns.push({
                type,
                name,
                detail,
                signal,
                strength: round(strength),
                evidence
            });
        }

        // A. BỆT
        const runs = getRuns(history);
        const current = runs[runs.length - 1];

        if (current && current.length >= 2) {
            add(
                "STREAK",
                "Cầu bệt",
                `${current.side} x ${current.length}`,
                current.side,
                clamp(current.length * 9, 10, 80),
                `Current streak length ${current.length}`
            );
        }

        // B. ĐẢO 1-1
        const last = history.slice(-12);

        if (last.length >= 6) {
            const alternating = last.every(
                (v, i) => i === 0 || v !== last[i - 1]
            );

            if (alternating) {
                add(
                    "ALTERNATING",
                    "Cầu 1-1",
                    "Luân phiên liên tục",
                    opposite(last[last.length - 1]),
                    65,
                    `${last.length} alternating outcomes`
                );
            }
        }

        // C. CẦU KÉP 2-2
        function blockPattern(size, window = 16) {
            const a = history.slice(-window);

            if (a.length < size * 3) return false;

            const blocks = [];

            for (let i = 0; i + size <= a.length; i += size) {
                const chunk = a.slice(i, i + size);

                if (chunk.every(v => v === chunk[0])) {
                    blocks.push(chunk[0]);
                } else {
                    return false;
                }
            }

            return blocks.length >= 3 &&
                blocks.every(
                    (v, i) => i === 0 || v !== blocks[i - 1]
                );
        }

        for (const size of [2, 3, 4]) {
            if (blockPattern(size)) {
                const tail = history.slice(-size);

                add(
                    "BLOCK",
                    `Cầu ${size}-${size}`,
                    `Đổi bên theo nhóm ${size}`,
                    opposite(tail[0]),
                    58,
                    "Repeated alternating block structure"
                );
            }
        }

        // D. CẦU LẶP CHU KỲ
        for (let period = 2; period <= 12; period++) {
            if (history.length < period * 3) continue;

            const tail = history.slice(-period * 3);
            let matches = 0;
            let total = 0;

            for (let i = period; i < tail.length; i++) {
                total++;
                if (tail[i] === tail[i - period]) matches++;
            }

            const rate = matches / total;

            if (rate >= 0.85) {
                add(
                    "PERIODIC",
                    "Cầu chu kỳ",
                    `Chu kỳ ${period}`,
                    tail[tail.length - period],
                    rate * 75,
                    `Period match ${(rate * 100).toFixed(1)}%`
                );
            }
        }

        // E. CẦU PHỨC HỢP / N-GRAM
        for (let size = 2; size <= 8; size++) {
            if (history.length < size + 5) continue;

            const key = history.slice(-size).join("");
            let t = 0;
            let x = 0;
            let occurrences = 0;

            for (let i = 0; i + size < history.length; i++) {
                const part = history.slice(i, i + size).join("");

                if (part === key) {
                    const next = history[i + size];

                    if (next === "T") t++;
                    else x++;

                    occurrences++;
                }
            }

            if (occurrences >= 3) {
                const next = t > x ? "T" : "X";
                const rate = Math.max(t, x) / occurrences;

                add(
                    "NGRAM",
                    `Mẫu lịch sử ${size}`,
                    key,
                    next,
                    rate * Math.min(75, occurrences * 10),
                    `${occurrences} occurrences; T=${t}, X=${x}`
                );
            }
        }

        // F. CẦU ĐỘ DÀI BỆT
        const lengths = runs.slice(0, -1).map(r => r.length);

        if (lengths.length >= 5) {
            const lastLengths = lengths.slice(-8);
            const avg = lastLengths.reduce((a, b) => a + b, 0)
                / lastLengths.length;

            const currentLength = current?.length || 0;

            add(
                "RUN_LENGTH",
                "Phân tích độ dài bệt",
                `Hiện tại ${currentLength}; trung bình ${round(avg)}`,
                current?.side || null,
                clamp(30 + Math.abs(currentLength - avg) * 8, 10, 65),
                "Historical run-length comparison"
            );
        }

        // G. CẦU BIẾN ĐỘNG
        if (history.length >= 20) {
            const short = history.slice(-10);
            const long = history.slice(-30, -10);

            const diff = entropy(short) - entropy(long);

            if (Math.abs(diff) >= 0.25) {
                add(
                    "VOLATILITY",
                    "Cầu biến động",
                    diff > 0 ? "Độ hỗn loạn tăng" : "Độ hỗn loạn giảm",
                    null,
                    clamp(Math.abs(diff) * 70, 10, 60),
                    `Entropy difference ${round(diff)}`
                );
            }
        }

        return patterns.sort(
            (a, b) => b.strength - a.strength
        );
    }

    // ========================================================
    // 05. TRANSITION MATRIX
    // ========================================================

    function transitionAnalysis(history) {
        const matrix = {
            T: { T: 0, X: 0 },
            X: { T: 0, X: 0 }
        };

        for (let i = 1; i < history.length; i++) {
            matrix[history[i - 1]][history[i]]++;
        }

        function probability(row, next) {
            const total = row.T + row.X;

            return (row[next] + ALPHA) /
                (total + 2 * ALPHA);
        }

        const last = history[history.length - 1];

        if (!last) return null;

        const row = matrix[last];

        return {
            matrix,
            currentSide: last,
            next: {
                T: round(probability(row, "T") * 100),
                X: round(probability(row, "X") * 100)
            },
            samples: row.T + row.X
        };
    }

    // ========================================================
    // 06. VARIABLE ORDER MARKOV ANALYSIS
    // ========================================================

    function markovAnalysis(history) {
        const models = [];

        for (let order = 1; order <= 8; order++) {
            if (history.length <= order + 4) continue;

            const context = history.slice(-order).join("");
            let t = 0;
            let x = 0;

            for (let i = 0; i + order < history.length; i++) {
                if (
                    history.slice(i, i + order).join("") === context
                ) {
                    if (history[i + order] === "T") t++;
                    else x++;
                }
            }

            const total = t + x;

            models.push({
                order,
                context,
                samples: total,
                T: round((t + 1) / (total + 2) * 100),
                X: round((x + 1) / (total + 2) * 100)
            });
        }

        const valid = models.filter(m => m.samples >= 3);

        return {
            models,
            best: valid.sort(
                (a, b) => b.samples - a.samples
            )[0] || null
        };
    }

    // ========================================================
    // 07. WINDOW MULTI-SCALE
    // ========================================================

    function windowAnalysis(history) {
        const sizes = [5, 8, 10, 15, 20, 30, 50, 100];

        return sizes
            .filter(n => history.length >= n)
            .map(n => {
                const part = history.slice(-n);
                const t = count(part, "T");
                const x = count(part, "X");

                return {
                    window: n,
                    T: t,
                    X: x,
                    TPercent: round(t / n * 100),
                    XPercent: round(x / n * 100),
                    entropy: round(entropy(part), 3),
                    imbalance: balance(part)
                };
            });
    }

    // ========================================================
    // 08. CHANGE POINT DETECTION
    // ========================================================

    function regimeAnalysis(history) {
        if (history.length < 20) {
            return {
                regime: "INSUFFICIENT_DATA",
                changes: []
            };
        }

        const changes = [];
        const window = 8;

        for (
            let i = window;
            i <= history.length - window;
            i++
        ) {
            const before = history.slice(i - window, i);
            const after = history.slice(i, i + window);

            const difference = Math.abs(
                count(before, "T") / window -
                count(after, "T") / window
            );

            const entropyDifference = Math.abs(
                entropy(before) - entropy(after)
            );

            if (
                difference >= 0.5 ||
                entropyDifference >= 0.6
            ) {
                changes.push({
                    index: i,
                    probabilityShift: round(difference * 100),
                    entropyShift: round(entropyDifference, 3)
                });
            }
        }

        const recent = changes.filter(
            c => c.index >= history.length - 20
        );

        return {
            regime: recent.length >= 2
                ? "UNSTABLE"
                : "NO_STRONG_CHANGE_DETECTED",
            changes: changes.slice(-10)
        };
    }

    // ========================================================
    // 09. BAYESIAN PROBABILITY
    // ========================================================

    function bayesianAnalysis(history) {
        const windows = [10, 20, 40, 80]
            .filter(n => history.length >= n);

        const models = windows.map(n => {
            const part = history.slice(-n);

            const t = count(part, "T");
            const x = count(part, "X");

            return {
                window: n,
                T: (t + 1) / (n + 2),
                X: (x + 1) / (n + 2),
                samples: n
            };
        });

        if (!models.length) {
            return null;
        }

        const weighted = models.reduce(
            (acc, m) => {
                const w = Math.sqrt(m.samples);
                acc.T += m.T * w;
                acc.X += m.X * w;
                acc.weight += w;
                return acc;
            },
            { T: 0, X: 0, weight: 0 }
        );

        return {
            T: round(weighted.T / weighted.weight * 100),
            X: round(weighted.X / weighted.weight * 100),
            models
        };
    }

    // ========================================================
    // 10. SIGNAL CONSENSUS
    // ========================================================

    function signalAnalysis(history, patterns, markov, bayes) {
        const evidence = {
            T: [],
            X: []
        };

        if (markov.best) {
            evidence.T.push({
                source: "MARKOV",
                value: markov.best.T,
                weight: 1
            });

            evidence.X.push({
                source: "MARKOV",
                value: markov.best.X,
                weight: 1
            });
        }

        if (bayes) {
            evidence.T.push({
                source: "BAYES",
                value: bayes.T,
                weight: 1.2
            });

            evidence.X.push({
                source: "BAYES",
                value: bayes.X,
                weight: 1.2
            });
        }

        for (const p of patterns) {
            if (!p.signal) continue;

            const target = p.signal;

            evidence[target].push({
                source: p.type,
                value: 50 + p.strength / 2,
                weight: 0.35
            });
        }

        function combine(list) {
            if (!list.length) return 50;

            const total = list.reduce(
                (s, x) => s + x.value * x.weight, 0
            );

            const weights = list.reduce(
                (s, x) => s + x.weight, 0
            );

            return round(total / weights);
        }

        const tScore = combine(evidence.T);
        const xScore = combine(evidence.X);

        const difference = Math.abs(tScore - xScore);

        const direction = difference < 8
            ? null
            : tScore > xScore ? "T" : "X";

        const support = direction
            ? evidence[direction].length
            : 0;

        const disagreement = direction
            ? evidence[opposite(direction)].length
            : 0;

        let decision = "WAIT";

        if (
            history.length >= MIN_HISTORY &&
            direction &&
            difference >= 15 &&
            support >= 2 &&
            disagreement === 0
        ) {
            decision = "WATCH_SIGNAL";
        }

        if (
            history.length >= 40 &&
            direction &&
            difference >= 25 &&
            support >= 3 &&
            disagreement === 0
        ) {
            decision = "STRONGER_SIGNAL";
        }

        return {
            scores: {
                T: tScore,
                X: xScore
            },
            direction,
            difference: round(difference),
            supportingModels: support,
            conflictingModels: disagreement,
            decision,
            evidence
        };
    }

    // ========================================================
    // 11. RISK MANAGEMENT
    // ========================================================

    function riskAnalysis(history, signal, regime) {
        const h = entropy(history.slice(-20));
        const conflict = signal.conflictingModels;
        const difference = signal.difference;

        let risk = 50;

        risk += h * 15;
        risk += conflict * 8;
        risk -= difference * 0.35;

        if (regime.regime === "UNSTABLE") {
            risk += 15;
        }

        if (history.length < 20) {
            risk += 20;
        }

        risk = clamp(risk, 0, 100);

        let level = "MEDIUM";

        if (risk >= 75) level = "VERY_HIGH";
        else if (risk >= 60) level = "HIGH";
        else if (risk < 35) level = "LOW";

        return {
            score: round(risk),
            level,
            action: risk >= 60
                ? "WAIT_OR_OBSERVE"
                : "CONTINUE_ANALYSIS"
        };
    }

    // ========================================================
    // 12. MASTER ENGINE
    // ========================================================

    function analyze(input) {
        const history = normalize(input);

        if (!history.length) {
            throw new Error("No valid T/X outcomes");
        }

        const runs = runAnalysis(history);
        const patterns = patternAnalysis(history);
        const transitions = transitionAnalysis(history);
        const markov = markovAnalysis(history);
        const windows = windowAnalysis(history);
        const regime = regimeAnalysis(history);
        const bayes = bayesianAnalysis(history);

        const signal = signalAnalysis(
            history,
            patterns,
            markov,
            bayes
        );

        const risk = riskAnalysis(
            history,
            signal,
            regime
        );

        const current = history[history.length - 1];

        return {
            engine: "DENIUS TTOAN QUANTUM TX",
            version: VERSION,
            timestamp: new Date().toISOString(),

            dataset: {
                total: history.length,
                T: count(history, "T"),
                X: count(history, "X"),
                lastResult: current,
                history
            },

            intelligence: {
                runAnalysis: runs,
                patternAnalysis: patterns,
                transitionAnalysis: transitions,
                markovAnalysis: markov,
                multiWindow: windows,
                regimeAnalysis: regime,
                bayesianAnalysis: bayes
            },

            decision: {
                signal,
                risk,
                recommendation:
                    signal.decision === "STRONGER_SIGNAL"
                        && risk.score < 60
                        ? "THEORETICAL_SIGNAL_ONLY"
                        : "WAIT_FOR_MORE_EVIDENCE"
            }
        };
    }

    return Object.freeze({
        version: VERSION,
        normalize,
        analyze
    });

})();


/* ===== ENGINE:END ===== */


/* ==================================================================
   LẤY DỮ LIỆU — cùng nguồn với file gốc, 2 giây / lần
================================================================== */

const CFG = {
    sessionsApi: "https://wtxmd52.tele68.com/v1/txmd5/sessions",
    pollMs: 2000,
    timeoutMs: 5000,
    historyKeep: 200
};

/* 1 = TÀI, 0 = XỈU, -1 = không đọc được */
function resultOf(row) {
    const v = String((row && row.resultTruyenThong != null) ? row.resultTruyenThong : "").trim().toUpperCase();
    if (v === "TAI" || v === "TÀI") return 1;
    if (v === "XIU" || v === "XỈU") return 0;
    return -1;
}

/* API trả mới nhất trước -> đảo lại thành cũ -> mới cho engine */
function historyFromList(list) {
    const out = [];
    for (let i = list.length - 1; i >= 0; i--) {
        const r = resultOf(list[i]);
        if (r !== -1) out.push(r === 1 ? "T" : "X");
    }
    return out;
}

async function fetchSessions() {
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, CFG.timeoutMs);
    try {
        const res = await fetch(CFG.sessionsApi, {
            cache: "no-store",
            signal: ctl.signal,
            headers: {
                "accept": "application/json",
                "user-agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"
            }
        });
        if (!res.ok) return null;
        const j = await res.json();
        if (j && Array.isArray(j.list) && j.list.length) return j;
    } catch (e) {
        /* giữ trạng thái cũ, vòng sau thử lại */
    } finally {
        clearTimeout(timer);
    }
    return null;
}

/* ==================================================================
   VÒNG LẶP CHÍNH (cùng quy trình file gốc)
   Có phiên mới -> chấm ĐÚNG/SAI phiên đã dự đoán -> dự đoán phiên (id + 1)
================================================================== */

const GAME = {
    lastPhien: 0,
    history: [],
    pending: null,      // { session, pred (1|0|null), pct }
    evaluated: [],      // các phiên đã chấm, mới nhất ở cuối
    updatedAt: null
};

let inFlight = false;

function label(pred) {
    return pred === 1 ? "Tài" : pred === 0 ? "Xỉu" : "CHỜ";
}

function formatPending(p) {
    return {
        Phien: p.session,
        Du_doan: label(p.pred),
        Do_tin_cay: p.pred === null ? "--" : p.pct + "%",
        ADMIN: ADMIN
    };
}

function formatEvaluated(e) {
    return {
        Phien: e.session,
        Du_doan: label(e.pred),
        Do_tin_cay: e.pct + "%",
        KetQua: e.win ? "ĐÚNG ✅" : "SAI ❌",
        ADMIN: ADMIN
    };
}

async function tick() {
    if (inFlight) return;
    inFlight = true;
    try {
        const res = await fetchSessions();
        if (!res) return;

        const latest = res.list.find(function (r) { return resultOf(r) !== -1; });
        if (!latest) return;
        const latestId = Number(latest.id);
        if (!Number.isFinite(latestId)) return;

        if (latestId <= GAME.lastPhien) return;

        /* chấm phiên đã dự đoán trước đó */
        if (GAME.lastPhien !== 0 && GAME.pending &&
            GAME.pending.pred !== null && GAME.pending.session === latestId) {
            GAME.evaluated.push({
                session: latestId,
                pred: GAME.pending.pred,
                pct: GAME.pending.pct,
                win: resultOf(latest) === GAME.pending.pred
            });
            if (GAME.evaluated.length > CFG.historyKeep) GAME.evaluated.shift();
        }

        GAME.lastPhien = latestId;
        GAME.history = historyFromList(res.list);

        let next = null;
        try {
            const result = DENIUS_TTOAN.analyze(GAME.history);
            const sig = result.decision.signal;
            const dir = sig.direction;
            next = {
                session: latestId + 1,
                pred: dir === "T" ? 1 : (dir === "X" ? 0 : null),
                pct: dir ? Math.round(Math.max(sig.scores.T, sig.scores.X)) : null
            };
        } catch (e) {
            next = null;
        }

        GAME.pending = next;
        GAME.updatedAt = new Date().toISOString();
    } catch (e) {
        /* giữ nguyên, vòng sau thử lại */
    } finally {
        inFlight = false;
    }
}

/* ==================================================================
   HTTP SERVER
================================================================== */

function sendJson(res, status, body) {
    const text = JSON.stringify(body, null, 2);
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store"
    });
    res.end(text);
}

function sendText(res, status, text) {
    res.writeHead(status, {
        "Content-Type": "text/plain; charset=utf-8",
        "Access-Control-Allow-Origin": "*"
    });
    res.end(text);
}

const server = http.createServer(function (req, res) {
    const path = (req.url || "/").split("?")[0].replace(/\/+$/, "") || "/";

    if (req.method === "OPTIONS") {
        res.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "*"
        });
        return res.end();
    }

    if (path === "/api/taixiu") {
        if (!GAME.pending) {
            return sendJson(res, 503, {
                loi: "Đang lấy dữ liệu phiên, thử lại sau vài giây",
                ADMIN: ADMIN
            });
        }
        const out = [];
        const last = GAME.evaluated[GAME.evaluated.length - 1];
        if (last) out.push(formatEvaluated(last));
        out.push(formatPending(GAME.pending));
        return sendJson(res, 200, out);
    }

    if (path === "/api/lichsu") {
        const list = GAME.evaluated.slice(-50).reverse().map(formatEvaluated);
        return sendJson(res, 200, list);
    }

    if (path === "/") {
        return sendText(res,
            200,
            "DENIUS AI API - " + ADMIN + "\n\n" +
            "GET /api/taixiu  -> phiên vừa chấm + phiên đang dự đoán\n" +
            "GET /api/lichsu  -> 50 phiên đã chấm gần nhất\n"
        );
    }

    sendText(res, 404, "Không tìm thấy\n");
});

const PORT = Number(process.env.PORT) || 3000;

server.listen(PORT, function () {
    console.log("DENIUS AI API chạy tại cổng " + PORT);
});

tick();
setInterval(tick, CFG.pollMs);
