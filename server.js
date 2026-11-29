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
   THUẬT TOÁN — DENIUS TTOAN QUANTUM OMEGA
   ULTIMATE MULTI-PATTERN STATISTICAL ENGINE
   Version: OMEGA-ULTIMATE
   Runtime: Browser / Node.js
   Dependencies: NONE
================================================================== */

/* ===== ENGINE:BEGIN ===== */

const DENIUS_OMEGA = (() => {

    const CONFIG = Object.freeze({
        VERSION: "OMEGA-ULTIMATE",
        MAX_HISTORY: 10000,
        MIN_HISTORY: 30,
        MIN_MATCHES: 4,
        MAX_ORDER: 12,
        BACKTEST_LIMIT: 1200,
        SMOOTHING: 1,
        MIN_SIGNAL_EDGE: 0.08,
        MIN_MODEL_ACCURACY: 0.50,
        MAX_FEATURES_PER_FAMILY: 3
    });

    const SIDES = ["T", "X"];

    const opposite = s => s === "T" ? "X" : "T";
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const round = (v, n = 4) =>
        Number(v.toFixed(n));

    const mean = arr =>
        arr.length
            ? arr.reduce((a, b) => a + b, 0) / arr.length
            : 0;

    const variance = arr => {
        if (arr.length < 2) return 0;
        const m = mean(arr);
        return mean(arr.map(x => (x - m) ** 2));
    };

    const entropy = arr => {
        if (!arr.length) return 0;
        let h = 0;

        for (const s of SIDES) {
            const p = arr.filter(x => x === s).length / arr.length;
            if (p > 0) h -= p * Math.log2(p);
        }

        return h;
    };

    const normalize = input => {
        if (typeof input === "string") {
            input = input.split(/[\s,;|]+/).filter(Boolean);
        }

        if (!Array.isArray(input)) {
            throw new TypeError("History must be an array or string");
        }

        const result = [];

        for (const item of input.slice(-CONFIG.MAX_HISTORY)) {
            let value = item;

            if (item && typeof item === "object") {
                value =
                    item.result ??
                    item.ketqua ??
                    item.outcome ??
                    item.value;
            }

            if (typeof value === "number") {
                if (value === 1) value = "T";
                else if (value === 0) value = "X";
                else continue;
            }

            if (typeof value !== "string") continue;

            value = value.trim().toUpperCase();

            if (["T", "TAI", "TÀI", "BIG"].includes(value)) {
                result.push("T");
            }

            if (["X", "XIU", "XỈU", "SMALL"].includes(value)) {
                result.push("X");
            }
        }

        return result;
    };

    // ========================================================
    // 01. HISTORY INTELLIGENCE
    // ========================================================

    function runsOf(data) {
        const runs = [];

        data.forEach((side, index) => {
            const last = runs[runs.length - 1];

            if (last && last.side === side) {
                last.length++;
                last.end = index;
            } else {
                runs.push({
                    side,
                    length: 1,
                    start: index,
                    end: index
                });
            }
        });

        return runs;
    }

    function streakEngine(data) {
        const runs = runsOf(data);
        const current = runs.at(-1);

        const completed = runs.slice(0, -1);

        const lengths = completed.map(r => r.length);

        const sameSide = completed.filter(
            r => r.side === current?.side
        );

        const durationGroups = {};

        for (const r of completed) {
            const key = `${r.side}:${r.length}`;
            durationGroups[key] =
                (durationGroups[key] || 0) + 1;
        }

        const distribution = {};

        for (const r of completed) {
            distribution[r.length] =
                (distribution[r.length] || 0) + 1;
        }

        return {
            runs,
            current,
            completedRuns: completed.length,
            averageRun: round(mean(lengths), 3),
            medianRun: lengths.length
                ? [...lengths].sort((a, b) => a - b)[
                    Math.floor(lengths.length / 2)
                ]
                : null,
            longestRun: Math.max(0, ...lengths),
            distribution,
            sameSideHistoricalRuns: sameSide.length,
            durationGroups
        };
    }

    // ========================================================
    // 02. PATTERN MATCHING ENGINE
    // ========================================================

    function matchContexts(data, context) {
        const found = [];

        for (let i = 0; i + context.length < data.length; i++) {
            let match = true;

            for (let j = 0; j < context.length; j++) {
                if (data[i + j] !== context[j]) {
                    match = false;
                    break;
                }
            }

            if (match) {
                found.push({
                    index: i,
                    next: data[i + context.length]
                });
            }
        }

        return found;
    }

    function contextModel(data, order, label) {
        if (data.length <= order) return null;

        const context = data.slice(-order);
        const matches = matchContexts(data, context);

        const t = matches.filter(x => x.next === "T").length;
        const x = matches.filter(x => x.next === "X").length;
        const n = t + x;

        if (n < CONFIG.MIN_MATCHES) return null;

        const pT = (t + CONFIG.SMOOTHING) /
            (n + 2 * CONFIG.SMOOTHING);

        return {
            family: label,
            order,
            context: context.join(""),
            samples: n,
            T: pT,
            X: 1 - pT,
            empiricalT: n ? t / n : 0.5,
            empiricalX: n ? x / n : 0.5
        };
    }

    // ========================================================
    // 03. 10 PATTERN FAMILIES
    // ========================================================

    function buildPatternModels(data) {
        const models = [];

        // FAMILY 1: BASIC RUNS
        const runs = runsOf(data);
        const current = runs.at(-1);

        if (current) {
            for (let length = 1; length <= 12; length++) {
                const model = contextModel(
                    data,
                    length,
                    "RUN_CONTEXT"
                );

                if (model) {
                    model.detail = `Run context ${length}`;
                    models.push(model);
                }
            }
        }

        // FAMILY 2: ALTERNATING
        for (let order = 2; order <= 10; order++) {
            const model = contextModel(
                data,
                order,
                "ALTERNATING_AND_MOTIF"
            );

            if (model) {
                model.detail = `Motif ${model.context}`;
                models.push(model);
            }
        }

        // FAMILY 3: DOUBLE / TRIPLE / QUADRUPLE BLOCKS
        for (const size of [2, 3, 4, 5, 6]) {
            if (data.length < size * 3) continue;

            const tail = data.slice(-size * 3);
            const blocks = [];

            for (let i = 0; i < tail.length; i += size) {
                const part = tail.slice(i, i + size);

                if (part.every(v => v === part[0])) {
                    blocks.push(part[0]);
                } else {
                    blocks.length = 0;
                    break;
                }
            }

            if (
                blocks.length >= 3 &&
                blocks.every((v, i) =>
                    i === 0 || v !== blocks[i - 1]
                )
            ) {
                const model = contextModel(
                    data,
                    size * 3,
                    "BLOCK_PATTERN"
                );

                if (model) {
                    model.detail = `Block ${size}-${size}`;
                    models.push(model);
                }
            }
        }

        // FAMILY 4: PERIODICITY
        for (let period = 2; period <= 20; period++) {
            if (data.length < period * 3) continue;

            let matches = 0;
            let total = 0;

            for (let i = data.length - period * 3; i < data.length; i++) {
                if (i < period) continue;
                total++;

                if (data[i] === data[i - period]) {
                    matches++;
                }
            }

            const rate = total ? matches / total : 0;

            if (rate >= 0.75) {
                const model = contextModel(
                    data,
                    period,
                    "PERIODIC_PATTERN"
                );

                if (model) {
                    model.detail = `Period ${period}`;
                    model.periodMatch = rate;
                    models.push(model);
                }
            }
        }

        // FAMILY 5: VARIABLE ORDER MARKOV
        for (let order = 1; order <= CONFIG.MAX_ORDER; order++) {
            const model = contextModel(
                data,
                order,
                "MARKOV"
            );

            if (model) models.push(model);
        }

        // FAMILY 6: TRANSITION AND SECOND ORDER
        for (let order = 1; order <= 3; order++) {
            const model = contextModel(
                data,
                order,
                "TRANSITION"
            );

            if (model) models.push(model);
        }

        // FAMILY 7: REPEATING MOTIFS
        for (let size = 3; size <= 16; size++) {
            const model = contextModel(
                data,
                size,
                "REPEATING_MOTIF"
            );

            if (model) {
                model.detail = `Repeating motif ${size}`;
                models.push(model);
            }
        }

        // FAMILY 8: RECENT HISTORY CONTEXTS
        for (const size of [5, 8, 10, 15, 20, 30]) {
            if (data.length < size + CONFIG.MIN_MATCHES) continue;

            const model = contextModel(
                data,
                size,
                "RECENT_CONTEXT"
            );

            if (model) models.push(model);
        }

        // FAMILY 9: RUN-LENGTH CONTEXT
        if (runs.length >= 5) {
            const currentRun = runs.at(-1);
            const completed = runs.slice(0, -1);

            for (let size = 1; size <= 8; size++) {
                const previous = completed.slice(-size);

                if (previous.length !== size) continue;

                const encoded = previous
                    .map(r => r.side.repeat(Math.min(r.length, 8)))
                    .join("");

                const model = contextModel(
                    data,
                    Math.min(encoded.length, 12),
                    "RUN_LENGTH_SEQUENCE"
                );

                if (model) models.push(model);
            }
        }

        // FAMILY 10: MULTI-SCALE TRANSITION
        for (const window of [10, 20, 30, 50, 100]) {
            if (data.length < window + 1) continue;

            const part = data.slice(-window - 1);
            const model = contextModel(
                part,
                Math.min(8, window - 1),
                "MULTISCALE_TRANSITION"
            );

            if (model) {
                model.detail = `Window ${window}`;
                models.push(model);
            }
        }

        return models;
    }

    // ========================================================
    // 04. MULTI-WINDOW STATISTICS
    // ========================================================

    function multiWindow(data) {
        return [5, 8, 10, 15, 20, 30, 50, 80, 100, 150, 200]
            .filter(n => data.length >= n)
            .map(n => {
                const part = data.slice(-n);
                const t = part.filter(x => x === "T").length;
                const x = n - t;

                return {
                    window: n,
                    T: t,
                    X: x,
                    TPercent: round(t / n * 100, 2),
                    XPercent: round(x / n * 100, 2),
                    entropy: round(entropy(part), 4),
                    balance: round(Math.abs(t - x) / n * 100, 2)
                };
            });
    }

    // ========================================================
    // 05. CHANGE POINT DETECTION
    // ========================================================

    function changePoint(data) {
        const results = [];

        if (data.length < 20) {
            return {
                state: "INSUFFICIENT_DATA",
                points: []
            };
        }

        const sizes = [5, 8, 10, 15, 20];

        for (const size of sizes) {
            if (data.length < size * 2) continue;

            const before = data.slice(-size * 2, -size);
            const after = data.slice(-size);

            const p1 = before.filter(x => x === "T").length / size;
            const p2 = after.filter(x => x === "T").length / size;

            const shift = Math.abs(p1 - p2);
            const entropyShift = Math.abs(
                entropy(before) - entropy(after)
            );

            results.push({
                window: size,
                probabilityShift: round(shift * 100, 2),
                entropyShift: round(entropyShift, 4),
                detected: shift >= 0.4 || entropyShift >= 0.5
            });
        }

        const detected = results.filter(x => x.detected);

        return {
            state: detected.length >= 2
                ? "REGIME_CHANGE_POSSIBLE"
                : "NO_STRONG_CHANGE_DETECTED",
            points: results
        };
    }

    // ========================================================
    // 06. DISTRIBUTION AND SERIAL ANALYSIS
    // ========================================================

    function distributionAnalysis(data) {
        const windows = [10, 20, 40, 80]
            .filter(n => data.length >= n);

        const results = windows.map(n => {
            const part = data.slice(-n);
            const pT = part.filter(x => x === "T").length / n;

            return {
                window: n,
                pT: round(pT, 4),
                pX: round(1 - pT, 4),
                entropy: round(entropy(part), 4)
            };
        });

        const serial = {};

        for (let lag = 1; lag <= 12; lag++) {
            if (data.length <= lag + 3) continue;

            let same = 0;
            let total = 0;

            for (let i = lag; i < data.length; i++) {
                total++;
                if (data[i] === data[i - lag]) same++;
            }

            serial[lag] = {
                lag,
                sameRate: round(same / total, 4),
                reverseRate: round(1 - same / total, 4)
            };
        }

        return { windows: results, serial };
    }

    // ========================================================
    // 07. BAYESIAN SMOOTHING
    // ========================================================

    function bayesian(data) {
        if (!data.length) return null;

        const windows = [10, 20, 40, 80, 150, 300]
            .filter(n => data.length >= n);

        if (!windows.length) {
            windows.push(data.length);
        }

        const models = windows.map(n => {
            const part = data.slice(-n);
            const t = part.filter(x => x === "T").length;
            const x = n - t;

            return {
                window: n,
                T: (t + 1) / (n + 2),
                X: (x + 1) / (n + 2),
                samples: n
            };
        });

        const weightSum = models.reduce(
            (s, m) => s + Math.sqrt(m.samples), 0
        );

        const pT = models.reduce(
            (s, m) => s + m.T * Math.sqrt(m.samples), 0
        ) / weightSum;

        return {
            T: round(pT, 5),
            X: round(1 - pT, 5),
            models
        };
    }

    // ========================================================
    // 08. MODEL FAMILY CONSENSUS
    // ========================================================

    function consensus(models) {
        const families = {};

        for (const model of models) {
            const family = model.family;

            if (!families[family]) families[family] = [];

            families[family].push(model);
        }

        const familyResults = [];

        for (const [name, items] of Object.entries(families)) {
            const selected = [...items]
                .sort((a, b) => b.samples - a.samples)
                .slice(0, CONFIG.MAX_FEATURES_PER_FAMILY);

            let t = 0;
            let x = 0;
            let totalWeight = 0;

            for (const model of selected) {
                const reliability = Math.min(
                    1,
                    model.samples / 12
                );

                const weight = reliability *
                    Math.log2(model.samples + 2);

                t += model.T * weight;
                x += model.X * weight;
                totalWeight += weight;
            }

            if (!totalWeight) continue;

            familyResults.push({
                family: name,
                T: round(t / totalWeight, 5),
                X: round(x / totalWeight, 5),
                models: selected.length,
                samples: selected.reduce(
                    (s, m) => s + m.samples, 0
                )
            });
        }

        if (!familyResults.length) {
            return {
                T: 0.5,
                X: 0.5,
                families: []
            };
        }

        // Equal family weighting prevents one family
        // from dominating because it has many configurations.

        return {
            T: round(mean(familyResults.map(f => f.T)), 5),
            X: round(mean(familyResults.map(f => f.X)), 5),
            families: familyResults
        };
    }

    // ========================================================
    // 09. WALK-FORWARD BACKTEST
    // ========================================================

    function backtest(data) {
        const start = Math.max(
            CONFIG.MIN_HISTORY,
            data.length - CONFIG.BACKTEST_LIMIT
        );

        const records = [];
        let correct = 0;
        let total = 0;
        let logLoss = 0;
        let brier = 0;

        for (let i = start; i < data.length; i++) {
            const train = data.slice(0, i);
            const actual = data[i];

            const models = buildPatternModels(train);
            const result = consensus(models);
            const pT = clamp(result.T, 0.001, 0.999);
            const pActual = actual === "T" ? pT : 1 - pT;

            const predicted = pT >= 0.5 ? "T" : "X";

            if (predicted === actual) correct++;

            total++;
            logLoss -= Math.log(pActual);

            const actualT = actual === "T" ? 1 : 0;
            brier += (pT - actualT) ** 2;

            records.push({
                index: i,
                predicted,
                actual,
                correct: predicted === actual,
                probabilityT: round(pT, 4)
            });
        }

        return {
            method: "STRICT_WALK_FORWARD",
            predictions: total,
            accuracy: total
                ? round(correct / total * 100, 2)
                : null,
            averageLogLoss: total
                ? round(logLoss / total, 5)
                : null,
            brierScore: total
                ? round(brier / total, 5)
                : null,
            records: records.slice(-30)
        };
    }

    // ========================================================
    // 10. CALIBRATION AND MODEL RELIABILITY
    // ========================================================

    function reliability(bt) {
        if (!bt || !bt.predictions) {
            return {
                status: "NOT_ENOUGH_VALIDATION",
                score: null
            };
        }

        const baseline = 0.5;
        const accuracy = bt.accuracy / 100;

        const improvement = accuracy - baseline;

        let status = "UNVERIFIED";

        if (bt.predictions >= 100) {
            if (
                improvement > 0.04 &&
                bt.brierScore < 0.24
            ) {
                status = "POSITIVE_HISTORICAL_EVIDENCE";
            } else if (improvement < -0.03) {
                status = "UNDERPERFORMING";
            } else {
                status = "NO_CLEAR_ADVANTAGE";
            }
        }

        return {
            status,
            score: round(accuracy * 100, 2),
            baseline: 50,
            predictions: bt.predictions,
            logLoss: bt.averageLogLoss,
            brierScore: bt.brierScore
        };
    }

    // ========================================================
    // 11. SIGNAL CONFLICT ANALYSIS
    // ========================================================

    function signalEngine(ensemble, bayes, reliabilityData, change) {
        const t = ensemble.T * 0.65 + bayes.T * 0.35;
        const x = ensemble.X * 0.65 + bayes.X * 0.35;

        const edge = Math.abs(t - x);
        const direction = t === x ? null : t > x ? "T" : "X";

        const familySignals = ensemble.families.map(f => ({
            family: f.family,
            side: f.T > f.X ? "T" : f.X > f.T ? "X" : null,
            edge: round(Math.abs(f.T - f.X), 4)
        }));

        const supporting = familySignals.filter(
            f => f.side === direction
        ).length;

        const conflicting = familySignals.filter(
            f => f.side && f.side !== direction
        ).length;

        const totalFamilies = familySignals.length;

        const agreement = totalFamilies
            ? supporting / totalFamilies
            : 0;

        let status = "WAIT";

        if (
            direction &&
            edge >= CONFIG.MIN_SIGNAL_EDGE &&
            agreement >= 0.65 &&
            conflicting <= 1 &&
            reliabilityData.status === "POSITIVE_HISTORICAL_EVIDENCE" &&
            change.state !== "REGIME_CHANGE_POSSIBLE"
        ) {
            status = "EVIDENCE_SUPPORTED";
        } else if (
            direction &&
            edge >= 0.04 &&
            agreement >= 0.5
        ) {
            status = "WEAK_SIGNAL";
        }

        return {
            direction,
            probability: {
                T: round(t * 100, 2),
                X: round(x * 100, 2)
            },
            edge: round(edge * 100, 2),
            familyAgreement: round(agreement * 100, 2),
            supportingFamilies: supporting,
            conflictingFamilies: conflicting,
            familySignals,
            status
        };
    }

    // ========================================================
    // 12. RISK AND ACTION ENGINE
    // ========================================================

    function riskEngine(data, signal, change, windows) {
        const recent = data.slice(-20);
        const h = entropy(recent);

        const disagreement = signal.conflictingFamilies;
        const edge = signal.edge;

        let risk = 50;

        risk += h * 15;
        risk += disagreement * 5;
        risk -= edge * 0.25;

        if (change.state === "REGIME_CHANGE_POSSIBLE") {
            risk += 15;
        }

        if (data.length < 50) {
            risk += 10;
        }

        const short = windows.find(x => x.window === 10);
        const long = windows.find(x => x.window === 50);

        if (
            short &&
            long &&
            Math.abs(short.TPercent - long.TPercent) >= 30
        ) {
            risk += 10;
        }

        risk = clamp(risk, 0, 100);

        let level = "MEDIUM";

        if (risk >= 80) level = "CRITICAL";
        else if (risk >= 65) level = "HIGH";
        else if (risk < 35) level = "LOW";

        let action = "OBSERVE";

        if (risk >= 65) {
            action = "DO_NOT_ACT";
        } else if (
            signal.status === "EVIDENCE_SUPPORTED" &&
            risk < 50
        ) {
            action = "SIGNAL_FOR_RESEARCH_ONLY";
        } else if (signal.status === "WEAK_SIGNAL") {
            action = "WAIT_FOR_CONFIRMATION";
        }

        return {
            score: round(risk, 2),
            level,
            action,
            entropy: round(h, 4)
        };
    }

    // ========================================================
    // 13. DEEP HISTORY DIAGNOSTICS
    // ========================================================

    function deepDiagnostics(data, streak) {
        const runs = streak.runs;

        const runTransitions = {};

        for (let i = 0; i < runs.length - 1; i++) {
            const current = runs[i];
            const next = runs[i + 1];

            const key = `${current.length}`;

            if (!runTransitions[key]) {
                runTransitions[key] = {
                    count: 0,
                    nextLengthTotal: 0,
                    sameSide: 0
                };
            }

            runTransitions[key].count++;
            runTransitions[key].nextLengthTotal += next.length;

            if (current.side === next.side) {
                runTransitions[key].sameSide++;
            }
        }

        for (const item of Object.values(runTransitions)) {
            item.averageNextLength = round(
                item.nextLengthTotal / item.count, 3
            );

            item.sameSideRate = round(
                item.sameSide / item.count * 100, 2
            );
        }

        const transitions = {
            TT: 0,
            TX: 0,
            XT: 0,
            XX: 0
        };

        for (let i = 1; i < data.length; i++) {
            transitions[data[i - 1] + data[i]]++;
        }

        const totalTransitions = data.length - 1;

        return {
            runTransitions,
            pairTransitions: transitions,
            totalTransitions,
            longestRun: streak.longestRun,
            runCount: streak.completedRuns
        };
    }

    // ========================================================
    // 14. MASTER ANALYSIS
    // ========================================================

    function analyze(input, options = {}) {
        const data = normalize(input);

        if (data.length < 2) {
            throw new Error("At least 2 valid outcomes required");
        }

        const streak = streakEngine(data);
        const patterns = buildPatternModels(data);
        const windows = multiWindow(data);
        const change = changePoint(data);
        const distribution = distributionAnalysis(data);
        const bayes = bayesian(data);

        const ensemble = consensus(patterns);

        const bt = options.backtest === false
            ? null
            : backtest(data);

        const reliabilityData = reliability(bt);

        const signal = signalEngine(
            ensemble,
            bayes,
            reliabilityData,
            change
        );

        const risk = riskEngine(
            data,
            signal,
            change,
            windows
        );

        const diagnostics = deepDiagnostics(data, streak);

        return {
            engine: "DENIUS TTOAN QUANTUM OMEGA",
            version: CONFIG.VERSION,
            generatedAt: new Date().toISOString(),

            dataset: {
                total: data.length,
                tai: data.filter(x => x === "T").length,
                xiu: data.filter(x => x === "X").length,
                last: data.at(-1),
                currentSessionIndex: data.length
            },

            brain: {
                streak,
                patterns: {
                    totalModels: patterns.length,
                    families: [
                        ...new Set(patterns.map(x => x.family))
                    ],
                    models: patterns
                },
                multiWindow: windows,
                changePoint: change,
                distribution,
                bayesian: bayes,
                ensemble,
                diagnostics
            },

            validation: {
                walkForward: bt,
                reliability: reliabilityData
            },

            decision: {
                signal,
                risk,
                action: risk.action,
                nextStep:
                    risk.action === "DO_NOT_ACT"
                        ? "WAIT_FOR_NEW_OBSERVATIONS"
                        : signal.status === "EVIDENCE_SUPPORTED"
                            ? "RECORD_AND_VALIDATE_SIGNAL"
                            : "CONTINUE_OBSERVING"
            },

            limitations: [
                "Historical patterns do not establish future outcomes.",
                "Independent dice rounds may be statistically independent.",
                "Backtest accuracy is not a guarantee of future accuracy.",
                "A signal must be validated on unseen data.",
                "No betting recommendation or guaranteed win."
            ]
        };
    }

    // ========================================================
    // 15. INCREMENTAL SESSION MANAGER
    // ========================================================

    function createSession(initialHistory = []) {
        let history = normalize(initialHistory);
        let previous = null;

        return Object.freeze({

            push(value) {
                const normalized = normalize([value]);

                if (!normalized.length) {
                    throw new Error("Invalid outcome");
                }

                history.push(normalized[0]);

                if (history.length > CONFIG.MAX_HISTORY) {
                    history.shift();
                }

                return this.analyze();
            },

            analyze(options = {}) {
                previous = analyze(history, options);
                return previous;
            },

            getHistory() {
                return [...history];
            },

            getLastAnalysis() {
                return previous;
            },

            reset() {
                history = [];
                previous = null;
                return true;
            }
        });
    }

    // ========================================================
    // PUBLIC API
    // ========================================================

    return Object.freeze({
        CONFIG,
        normalize,
        analyze,
        createSession,
        runsOf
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
            /* backtest:false để tick 2s/lần không bị chậm do walk-forward */
            const result = DENIUS_OMEGA.analyze(GAME.history, { backtest: false });
            const sig = result.decision.signal;
            const dir = sig.direction;
            const pct = dir
                ? Math.round(dir === "T" ? sig.probability.T : sig.probability.X)
                : null;
            next = {
                session: latestId + 1,
                pred: dir === "T" ? 1 : (dir === "X" ? 0 : null),
                pct: pct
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
