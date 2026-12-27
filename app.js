"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const core = globalThis.MtimeCore;
  let records = [];
  let activeFilter = "ALL";
  let selectedIdx = 0;
  let lang = "zh";

  // Zero-asset procedural Web Audio tactile micro-feedback
  let audioCtx = null, noiseBuf = null, soundOn = false, lastTick = 0;
  const reduceMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  function playTone(kind) {
    if (!soundOn || reduceMotion()) return;
    const now = performance.now();
    if (kind === "tick" && now - lastTick < 60) return;
    lastTick = now;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) {
      audioCtx = new Ctx();
      const len = Math.max(1, Math.floor(audioCtx.sampleRate * 0.014));
      noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.type = "triangle";
    if (kind === "toggle") {
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.setValueAtTime(587.33, t + 0.025);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.15, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(g); g.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + 0.064);
      return;
    }
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.013);
    g.gain.setValueAtTime(0.13, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
    osc.connect(g); g.connect(audioCtx.destination);
    osc.start(t); osc.stop(t + 0.016);
    if (noiseBuf) {
      const src = audioCtx.createBufferSource(), flt = audioCtx.createBiquadFilter(), ng = audioCtx.createGain();
      src.buffer = noiseBuf; flt.type = "bandpass"; flt.frequency.value = 1800;
      ng.gain.setValueAtTime(0.05, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
      src.connect(flt); flt.connect(ng); ng.connect(audioCtx.destination); src.start(t);
    }
  }

  const COPY = {
    zh: {
      brand: "MtimeScope · 时间戳保真与多源裂变核查台",
      tabFiles: "本地文件与归档多泳道时间线",
      tabProto: "LocalSend Protocol v2 元数据审计",
      mainTitle: "文件多时间戳裂变与元数据漂移核查",
      mainLead: "拖入本机照片、PDF、ZIP/TAR 归档或任意文件，零上传对比外层文件系统 mtime 与内嵌 EXIF、PDF、ZIP 0x5455/DOS 时间戳，定位网页传输抹除或时区量化漂移。",
      pickFiles: "选择本机文件或归档",
      loadSample: "加载传输失真法证样本 (#3991)",
      clearAll: "清空记录",
      exportHtml: "导出自验证单 HTML 凭据 ↓",
      exportJson: "导出 SHA-256 JSON ↓",
      privacyNote: "纯浏览器字节级解析（EXIF / PNG tIME / PDF / ZIP 0x5455 & NTFS / TAR PAX），0 字节离开本机。",
      lTotal: "已核查对象",
      lStamps: "裂变时间戳事件",
      lPreserved: "精确保真 (PRESERVED)",
      lFaults: "漂移或抹除告警",
      filterLabel: "状态筛选：",
      fAll: "全部",
      fFault: "严重抹除 / 异常 (FAULT)",
      fWarn: "时区 / 2s 量化 (WARN)",
      fOk: "完整保真 (PRESERVED)",
      swimlaneHeading: "四泳道时间轴与跨层漂移向量",
      tableHeading: "逐文件多源时间戳裂变明细",
      activeFocus: "点击任意行可在上方泳道高亮该文件的跨层漂移轨迹",
      thName: "对象 / 字节数",
      thStatus: "判定",
      thStamps: "多源时间戳 (UTC)",
      thDrift: "漂移诊断与跨度",
      thHash: "SHA-256 / 校验摘要",
      legOk: "PRESERVED (跨层一致)",
      legWarn: "WARN (DOS 2s 舍入 / 时区偏移)",
      legFault: "FAULT (外层 mtime 被覆盖 / 异常值)",
      protoTitle: "LocalSend Protocol v2 元数据保真审计",
      protoLead: "粘贴或加载 /api/localsend/v2/prepare-upload 请求 JSON，核验每个文件条目是否携带 RFC3339 modified / accessed 字段，防止网页或跨端接收时丢失原始 mtime。",
      protoSample: "载入 PR #3991 保真报文对比样本",
      protoRun: "核验当前 JSON 报文",
      protoToTimeline: "送入四泳道时间线查看",
      protoLabel: "prepare-upload 请求体 JSON（仅在本机内存解析）",
      lanes: ["01 外层 FS / 传输", "02 归档头 (ZIP/TAR)", "03 内嵌媒体 / 文档", "04 漂移向量 (Δ)"]
    },
    en: {
      brand: "MtimeScope · Forensic Timestamp & Metadata Workbench",
      tabFiles: "Multi-Swimlane Timestamp Timeline",
      tabProto: "LocalSend Protocol v2 Metadata Audit",
      mainTitle: "Multi-Timestamp Fission & Metadata Drift Audit",
      mainLead: "Drop local photos, PDFs, ZIP/TAR archives, or files offline to compare outer filesystem mtime against embedded EXIF, PDF, and ZIP 0x5455/DOS timestamps.",
      pickFiles: "Open local files or archives",
      loadSample: "Load transfer-drift sample (#3991)",
      clearAll: "Clear",
      exportHtml: "Export self-verifying HTML ↓",
      exportJson: "Export SHA-256 JSON ↓",
      privacyNote: "100% in-browser binary header parsing (EXIF / PNG tIME / PDF / ZIP 0x5455 & NTFS / TAR PAX). Zero bytes uploaded.",
      lTotal: "Artifacts inspected",
      lStamps: "Fissioned timestamps",
      lPreserved: "Exact preservation",
      lFaults: "Drift / clobber alerts",
      filterLabel: "Filter:",
      fAll: "All",
      fFault: "Clobbered / Fault (FAULT)",
      fWarn: "TZ / 2s Rounding (WARN)",
      fOk: "Preserved (PRESERVED)",
      swimlaneHeading: "4-Swimlane Timeline & Cross-Layer Drift Vectors",
      tableHeading: "Per-Artifact Timestamp Fission Ledger",
      activeFocus: "Select any row below to highlight its cross-layer drift trajectory",
      thName: "Artifact / Size",
      thStatus: "Status",
      thStamps: "Extracted Timestamps (UTC)",
      thDrift: "Drift Diagnosis & Span",
      thHash: "SHA-256 / Digest",
      legOk: "PRESERVED (Exact match)",
      legWarn: "WARN (DOS 2s rounding / TZ skew)",
      legFault: "FAULT (Clobbered mtime / Future / Epoch 0)",
      protoTitle: "LocalSend Protocol v2 Metadata Fidelity Audit",
      protoLead: "Inspect /api/localsend/v2/prepare-upload JSON payloads to verify RFC3339 modified / accessed fields and prevent receiver mtime clobbering.",
      protoSample: "Load PR #3991 comparison payload",
      protoRun: "Validate JSON payload",
      protoToTimeline: "Send to 4-swimlane timeline",
      protoLabel: "prepare-upload payload JSON (parsed locally in memory)",
      lanes: ["01 Outer FS / Wire", "02 Archive (ZIP/TAR)", "03 Embedded Media", "04 Drift Vector (Δ)"]
    }
  };

  function applyLang() {
    const c = COPY[lang];
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.querySelector(".headBar b").textContent = c.brand;
    $("langToggle").textContent = lang === "en" ? "中文" : "English";
    $("langToggle").setAttribute("aria-pressed", String(lang === "en"));
    $("soundToggle").textContent = lang === "en"
      ? (soundOn ? "Sound: On" : "Sound: Off")
      : (soundOn ? "音效: 开" : "音效: 关");
    $("soundToggle").setAttribute("aria-pressed", String(soundOn));
    $("tabFiles").textContent = c.tabFiles;
    $("tabProtocol").textContent = c.tabProto;
    $("mainTitle").textContent = c.mainTitle;
    $("mainLead").textContent = c.mainLead;
    $("pickFiles").textContent = c.pickFiles;
    $("loadSample").textContent = c.loadSample;
    $("clearAll").textContent = c.clearAll;
    $("exportHtml").textContent = c.exportHtml;
    $("exportJson").textContent = c.exportJson;
    $("privacyNote").textContent = c.privacyNote;
    $("lTotal").textContent = c.lTotal;
    $("lStamps").textContent = c.lStamps;
    $("lPreserved").textContent = c.lPreserved;
    $("lFaults").textContent = c.lFaults;
    $("filterLabel").textContent = c.filterLabel;
    const fMap = {ALL: c.fAll, FAULT: c.fFault, WARN: c.fWarn, PRESERVED: c.fOk};
    for (const btn of document.querySelectorAll(".filterBtn")) {
      btn.textContent = fMap[btn.dataset.filter];
    }
    $("swimlaneHeading").textContent = c.swimlaneHeading;
    $("tableHeading").textContent = c.tableHeading;
    $("activeFocus").textContent = c.activeFocus;
    $("thName").textContent = c.thName;
    $("thStatus").textContent = c.thStatus;
    $("thStamps").textContent = c.thStamps;
    $("thDrift").textContent = c.thDrift;
    $("thHash").textContent = c.thHash;
    $("legOk").textContent = c.legOk;
    $("legWarn").textContent = c.legWarn;
    $("legFault").textContent = c.legFault;
    $("protoTitle").textContent = c.protoTitle;
    $("protoLead").textContent = c.protoLead;
    $("protoSamplePatched").textContent = c.protoSample;
    $("protoRun").textContent = c.protoRun;
    $("protoToTimeline").textContent = c.protoToTimeline;
    $("protoLabel").textContent = c.protoLabel;
    renderAll();
  }

  function filteredRecords() {
    return activeFilter === "ALL" ? records : records.filter(r => r.status === activeFilter);
  }

  function renderAll() {
    const totalStamps = records.reduce((acc, r) => acc + r.stamps.length, 0);
    const preserved = records.filter(r => r.status === "PRESERVED").length;
    const alerts = records.length - preserved;
    $("mTotal").textContent = String(records.length);
    $("mStamps").textContent = String(totalStamps);
    $("mPreserved").textContent = String(preserved);
    $("mFaults").textContent = String(alerts);
    $("exportHtml").disabled = records.length === 0;
    $("exportJson").disabled = records.length === 0;

    const vis = filteredRecords();
    if (selectedIdx >= vis.length) selectedIdx = 0;
    renderSwimlanes(vis);
    renderTable(vis);
  }

  function renderSwimlanes(vis) {
    const svg = $("swimlaneSvg");
    svg.replaceChildren();
    const NS = "http://www.w3.org/2000/svg";
    const el = (tag, attrs, text) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
      if (text !== undefined) n.textContent = text;
      return n;
    };

    const W = 960, H = 236, L = 175, R = 936;
    const laneY = [46, 98, 150, 200];
    const laneLabels = COPY[lang].lanes;

    // Background grid & lane hairlines (Swiss 1px hierarchy)
    svg.append(el("rect", {x: 0, y: 0, width: W, height: H, fill: "#f6f7f4"}));
    for (let i = 0; i < 4; i++) {
      svg.append(el("line", {x1: L, y1: laneY[i], x2: R, y2: laneY[i], stroke: "#cdd7d0", "stroke-width": 1}));
      svg.append(el("text", {x: 14, y: laneY[i] + 4, fill: "#4b5e58", "font-size": 11.5, "font-weight": 600}, laneLabels[i]));
    }

    const allStamps = vis.flatMap(r => r.stamps);
    if (!allStamps.length) {
      $("rangeReadout").textContent = lang === "en" ? "No timestamp events loaded" : "暂无时间戳事件";
      svg.append(el("text", {x: (L + R) / 2, y: 122, "text-anchor": "middle", fill: "#4b5e58", "font-size": 13},
        lang === "en" ? "Drop files or load sample #3991 to plot multi-swimlane timestamps" : "拖入文件或点击「加载传输失真法证样本 (#3991)」绘制四泳道图谱"));
      return;
    }

    let minMs = Math.min(...allStamps.map(s => s.ms));
    let maxMs = Math.max(...allStamps.map(s => s.ms));
    if (maxMs === minMs) { minMs -= 60000; maxMs += 60000; }
    const pad = (maxMs - minMs) * 0.06;
    const lo = minMs - pad, hi = maxMs + pad;
    const xOf = ms => L + ((ms - lo) / (hi - lo)) * (R - L);

    $("rangeReadout").textContent = `${new Date(minMs).toISOString().slice(0, 19)}Z → ${new Date(maxMs).toISOString().slice(0, 19)}Z`;

    // 4 vertical axis ticks
    for (let t = 0; t <= 3; t++) {
      const ms = minMs + ((maxMs - minMs) * t) / 3;
      const x = xOf(ms);
      svg.append(el("line", {x1: x, y1: 18, x2: x, y2: 214, stroke: "#dfe6e1", "stroke-width": 1}));
      svg.append(el("text", {x, y: 14, "text-anchor": t === 0 ? "start" : t === 3 ? "end" : "middle", fill: "#4b5e58", "font-size": 10.5},
        new Date(ms).toISOString().slice(0, 16).replace("T", " ")));
    }

    const colorOf = status => status === "FAULT" ? "#932d09" : status === "WARN" ? "#c57b14" : "#155e4b";
    const laneIdx = lane => lane === "fs" ? 0 : lane === "archive" ? 1 : 2;

    vis.forEach((rec, idx) => {
      const active = idx === selectedIdx;
      const col = colorOf(rec.status);
      const opacity = active ? 1 : 0.48;
      const pts = rec.stamps.map(s => ({x: xOf(s.ms), y: laneY[laneIdx(s.lane)], s}));

      // Vertical/diagonal cross-lane fission connector
      if (pts.length >= 2) {
        const xs = pts.map(p => p.x);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        // Drift vector bar on Lane 4
        svg.append(el("line", {
          x1: minX, y1: laneY[3], x2: Math.max(minX + 2, maxX), y2: laneY[3],
          stroke: col, "stroke-width": active ? 3.5 : 2, "stroke-opacity": opacity
        }));
        if (active && rec.spanMs > 0) {
          svg.append(el("text", {
            x: (minX + maxX) / 2, y: laneY[3] - 7, "text-anchor": "middle",
            fill: col, "font-size": 11, "font-weight": 700
          }, `Δ ${core.formatDelta(rec.spanMs)}`));
        }
        for (let i = 1; i < pts.length; i++) {
          svg.append(el("line", {
            x1: pts[0].x, y1: pts[0].y, x2: pts[i].x, y2: pts[i].y,
            stroke: col, "stroke-width": active ? 1.8 : 1,
            "stroke-dasharray": rec.status === "PRESERVED" ? "none" : "4 3",
            "stroke-opacity": opacity
          }));
        }
      }

      // Plot geometric markers with shape redundancy (circle=PRESERVED, diamond=WARN, square=FAULT)
      for (const p of pts) {
        const g = el("g", {style: "cursor:pointer", "data-idx": idx});
        g.append(el("title", {}, `${rec.name}\n${p.s.source}: ${p.s.iso} (${p.s.precision})`));
        const r = active ? 6 : 4.5;
        if (rec.status === "FAULT") {
          g.append(el("rect", {x: p.x - r, y: p.y - r, width: r * 2, height: r * 2, fill: col, "fill-opacity": opacity, stroke: "#fff", "stroke-width": 1}));
        } else if (rec.status === "WARN") {
          g.append(el("polygon", {
            points: `${p.x},${p.y - r - 1} ${p.x + r + 1},${p.y} ${p.x},${p.y + r + 1} ${p.x - r - 1},${p.y}`,
            fill: col, "fill-opacity": opacity, stroke: "#fff", "stroke-width": 1
          }));
        } else {
          g.append(el("circle", {cx: p.x, cy: p.y, r, fill: col, "fill-opacity": opacity, stroke: "#fff", "stroke-width": 1}));
        }
        g.addEventListener("click", () => { selectedIdx = idx; playTone("tick"); renderAll(); });
        svg.append(g);
      }
    });
  }

  function renderTable(vis) {
    const tb = $("recordRows");
    tb.replaceChildren();
    vis.forEach((rec, idx) => {
      const tr = document.createElement("tr");
      if (idx === selectedIdx) tr.className = "selected";
      tr.onclick = () => { selectedIdx = idx; playTone("tick"); renderAll(); };

      const tdName = document.createElement("td");
      const b = document.createElement("strong");
      b.textContent = rec.name;
      const sub = document.createElement("div");
      sub.className = "caption";
      sub.textContent = `${rec.kind.toUpperCase()} · ${rec.size.toLocaleString()} B`;
      tdName.append(b, sub);

      const tdStatus = document.createElement("td");
      const tag = document.createElement("span");
      tag.className = `tag ${rec.status}`;
      tag.textContent = rec.status;
      tdStatus.append(tag);

      const tdStamps = document.createElement("td");
      const ul = document.createElement("ul");
      ul.className = "stampList";
      for (const s of rec.stamps) {
        const li = document.createElement("li");
        li.innerHTML = "";
        const src = document.createElement("span");
        src.textContent = `[${s.source}] `;
        li.append(src, document.createTextNode(s.iso));
        ul.append(li);
      }
      tdStamps.append(ul);

      const tdDrift = document.createElement("td");
      if (!rec.anomalies.length) {
        tdDrift.textContent = lang === "en"
          ? `0 drift across ${rec.stamps.length} source(s)`
          : `${rec.stamps.length} 个时间源完全一致 (Δ 0)`;
      } else {
        for (const a of rec.anomalies) {
          const d = document.createElement("div");
          const code = document.createElement("code");
          code.textContent = a.code;
          d.append(code, document.createTextNode(" " + a.summary));
          tdDrift.append(d);
        }
      }

      const tdHash = document.createElement("td");
      const hc = document.createElement("code");
      hc.textContent = String(rec.sha256).slice(0, 24) + (String(rec.sha256).length > 24 ? "…" : "");
      hc.title = rec.sha256;
      tdHash.append(hc);

      tr.append(tdName, tdStatus, tdStamps, tdDrift, tdHash);
      tb.append(tr);
    });
  }

  async function ingestFileList(fileList) {
    const fixedNow = Date.UTC(2026, 11, 27, 1, 0, 0);
    for (const file of fileList) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const label = file.webkitRelativePath || file.name;
      const extracted = await core.inspectBytes(label, buf, file.lastModified, fixedNow);
      records.push(...extracted);
    }
    selectedIdx = 0;
    renderAll();
  }

  async function loadSampleBundle() {
    records = [];
    const fixedNow = Date.UTC(2026, 11, 27, 1, 0, 0);
    for (const item of core.buildSampleFixtures()) {
      const extracted = await core.inspectBytes(item.name, item.bytes, item.lastModified, fixedNow);
      records.push(...extracted);
    }
    selectedIdx = 0;
    renderAll();
  }

  function downloadBlob(filename, mime, content) {
    const blob = new Blob([content], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Wire UI controls
  $("langToggle").onclick = () => { lang = lang === "zh" ? "en" : "zh"; playTone("toggle"); applyLang(); };
  $("soundToggle").onclick = () => { soundOn = !soundOn && !reduceMotion(); applyLang(); if (soundOn) playTone("toggle"); };

  $("tabFiles").onclick = () => {
    $("filesPanel").hidden = false; $("protocolPanel").hidden = true;
    $("tabFiles").classList.add("on"); $("tabProtocol").classList.remove("on");
    $("tabFiles").setAttribute("aria-pressed", "true"); $("tabProtocol").setAttribute("aria-pressed", "false");
    playTone("tick");
  };
  $("tabProtocol").onclick = () => {
    $("filesPanel").hidden = true; $("protocolPanel").hidden = false;
    $("tabProtocol").classList.add("on"); $("tabFiles").classList.remove("on");
    $("tabProtocol").setAttribute("aria-pressed", "true"); $("tabFiles").setAttribute("aria-pressed", "false");
    playTone("tick");
  };

  $("pickFiles").onclick = () => { playTone("tick"); $("fileInput").click(); };
  $("fileInput").onchange = e => { if (e.target.files?.length) ingestFileList(e.target.files); e.target.value = ""; };
  $("loadSample").onclick = () => { playTone("tick"); loadSampleBundle(); };
  $("clearAll").onclick = () => { playTone("tick"); records = []; renderAll(); };

  $("exportHtml").onclick = () => {
    playTone("tick");
    const html = core.buildSelfVerifyingHtml(records, "MtimeScope Forensic Timestamp Audit");
    downloadBlob("mtimescope-receipt.html", "text/html;charset=utf-8", html);
  };
  $("exportJson").onclick = () => {
    playTone("tick");
    const body = JSON.stringify({schema: "zaki-zzz/mtimescope-receipt@1", records}, null, 2);
    downloadBlob("mtimescope-receipt.json", "application/json;charset=utf-8", body);
  };

  for (const btn of document.querySelectorAll(".filterBtn")) {
    btn.onclick = () => {
      activeFilter = btn.dataset.filter;
      for (const b of document.querySelectorAll(".filterBtn")) {
        const on = b === btn;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      }
      playTone("tick");
      renderAll();
    };
  }

  const dz = $("dropZone");
  dz.ondragover = e => { e.preventDefault(); dz.classList.add("drag"); };
  dz.ondragleave = () => dz.classList.remove("drag");
  dz.ondrop = e => {
    e.preventDefault(); dz.classList.remove("drag");
    if (e.dataTransfer?.files?.length) ingestFileList(e.dataTransfer.files);
  };

  // LocalSend Protocol v2 sample & validation
  const SAMPLE_V2 = {
    info: {alias: "Field-Laptop-Pine", version: "2.0", deviceModel: "Web-Link-Uploader", port: 53317},
    files: {
      "unpatched-web-01": {
        id: "unpatched-web-01",
        fileName: "oscilloscope-trace.csv",
        size: 184320,
        fileType: "text/csv"
      },
      "patched-pr3991-02": {
        id: "patched-pr3991-02",
        fileName: "oscilloscope-trace-preserved.csv",
        size: 184320,
        fileType: "text/csv",
        modified: "2026-05-14T09:12:08.000Z",
        accessed: "2026-05-14T09:20:00.000Z"
      }
    }
  };

  let lastProtoAudit = null;
  function runProtoCheck() {
    const box = $("protoResult");
    box.replaceChildren();
    try {
      const res = core.validateLocalSendV2($("protoInput").value, Date.UTC(2026, 11, 27, 1, 0, 0));
      lastProtoAudit = res;
      const h = document.createElement("strong");
      h.textContent = `${res.protocol} · Peer "${res.alias}" — ${res.preservedCount}/${res.fileCount} file(s) preserve original mtime`;
      box.append(h);
      if (res.issues.length) {
        const ul = document.createElement("ul");
        for (const iss of res.issues) {
          const li = document.createElement("li");
          const c = document.createElement("code");
          c.textContent = iss.code;
          li.append(c, document.createTextNode(` ${iss.fileName}: ${iss.detail}`));
          ul.append(li);
        }
        box.append(ul);
      }
    } catch (err) {
      box.textContent = "JSON Error: " + err.message;
    }
  }

  $("protoSamplePatched").onclick = () => {
    playTone("tick");
    $("protoInput").value = JSON.stringify(SAMPLE_V2, null, 2);
    runProtoCheck();
  };
  $("protoRun").onclick = () => { playTone("tick"); runProtoCheck(); };
  $("protoToTimeline").onclick = () => {
    playTone("tick");
    runProtoCheck();
    if (lastProtoAudit?.records?.length) {
      records = [...lastProtoAudit.records];
      $("tabFiles").click();
      renderAll();
    }
  };

  $("protoInput").value = JSON.stringify(SAMPLE_V2, null, 2);
  if (location.search.includes("en")) lang = "en";
  applyLang();
  loadSampleBundle();
  runProtoCheck();
})();
