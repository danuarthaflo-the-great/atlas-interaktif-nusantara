const DEFAULT_VIEW = {
  center: [-2.5, 118.0],
  zoom: 5
};

const STORAGE_KEY = "atlas_nusantara_progress_v1";

const state = {
  config: null,
  locations: [],
  activeView: "map",
  activeCategory: "all",
  searchQuery: "",
  selectedId: null,
  activeDetailTab: "overview",
  visitedIds: new Set(),
  answeredQuiz: {},
  challenge: {
    questions: [],
    currentIndex: 0,
    score: 0,
    answers: {},
    finished: false
  }
};

const els = {
  title: document.getElementById("app-title"),
  subtitle: document.getElementById("app-subtitle"),
  navButtons: [...document.querySelectorAll(".nav-btn")],
  views: {
    map: document.getElementById("view-map"),
    catalog: document.getElementById("view-catalog"),
    challenge: document.getElementById("view-challenge"),
    about: document.getElementById("view-about")
  },
  searchInput: document.getElementById("search-input"),
  clearSearchBtn: document.getElementById("clear-search-btn"),
  filterBar: document.getElementById("filter-bar"),
  mapCountLabel: document.getElementById("map-count-label"),
  resetViewBtn: document.getElementById("reset-view-btn"),
  detailPanel: document.getElementById("detail-panel"),
  catalogGrid: document.getElementById("catalog-grid"),
  catalogCount: document.getElementById("catalog-count"),
  challengeCountSelect: document.getElementById("challenge-count-select"),
  startChallengeBtn: document.getElementById("start-challenge-btn"),
  challengeStage: document.getElementById("challenge-stage"),
  aboutContent: document.getElementById("about-content"),
  progressText: document.getElementById("progress-text"),
  progressFill: document.getElementById("progress-fill")
};

let map = null;
let markersLayer = null;

function loadSavedProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.visitedIds)) {
      state.visitedIds = new Set(parsed.visitedIds);
    }
    if (parsed.answeredQuiz && typeof parsed.answeredQuiz === "object") {
      state.answeredQuiz = parsed.answeredQuiz;
    }
  } catch (err) {
    console.warn("Gagal memuat progres tersimpan:", err);
  }
}

function saveProgress() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        visitedIds: [...state.visitedIds],
        answeredQuiz: state.answeredQuiz
      })
    );
  } catch (err) {
    console.warn("Gagal menyimpan progres:", err);
  }
}

function initMap() {
  const mapEl = document.getElementById("map");
  if (!mapEl) return false;

  if (!window.L) {
    mapEl.innerHTML = `<div style="padding:1rem;color:#9fb0c7;">Peta Leaflet tidak dapat dimuat. Pastikan koneksi internet aktif untuk CDN &amp; tile peta.</div>`;
    return false;
  }

  map = L.map("map", {
    center: DEFAULT_VIEW.center,
    zoom: DEFAULT_VIEW.zoom,
    scrollWheelZoom: true
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);

  markersLayer = L.layerGroup().addTo(map);
  return true;
}

function resetMapView() {
  if (!map) return;
  const center = state.config?.defaultView?.center || DEFAULT_VIEW.center;
  const zoom = Number(state.config?.defaultView?.zoom) || DEFAULT_VIEW.zoom;
  map.flyTo(center, zoom, { duration: 0.6 });
}

function getLocationQuestions(loc) {
  if (Array.isArray(loc.questions) && loc.questions.length > 0) {
    return loc.questions;
  }
  if (loc.miniQuiz) {
    return [
      {
        id: `${loc.id}-q1`,
        type: "multiple_choice",
        difficulty: "pengantar",
        ...loc.miniQuiz
      }
    ];
  }
  return [];
}

async function init() {
  loadSavedProgress();

  try {
    const mapReady = initMap();
    bindEvents();

    const response = await fetch("./data/locations.json");
    if (!response.ok) {
      throw new Error(`Gagal memuat ./data/locations.json (HTTP ${response.status})`);
    }

    const data = await response.json();
    const cfg = data.siteConfig || data.mapConfig || {};
    state.config = cfg;

    state.locations = (data.locations || []).filter(
      (item) =>
        typeof item.position?.lat === "number" &&
        typeof item.position?.lng === "number"
    );

    if (cfg.title) {
      els.title.textContent = cfg.title;
      document.title = cfg.title;
    }
    if (cfg.subtitle && els.subtitle) {
      els.subtitle.textContent = cfg.subtitle;
    }

    if (mapReady && map) {
      const startZoom = Number(cfg.defaultView?.zoom || cfg.defaultZoom) || DEFAULT_VIEW.zoom;
      const startCenter = cfg.defaultView?.center || DEFAULT_VIEW.center;
      map.setView(startCenter, startZoom);
    }

    renderFilters();
    renderAllViews();
    updateProgress();

    if (state.locations.length > 0) {
      selectLocation(state.locations[0].id, { fly: false, switchToMap: false });
    }
  } catch (error) {
    if (els.detailPanel) {
      els.detailPanel.innerHTML = `
        <div class="empty-state">
          <h2>Terjadi Kendala Saat Memuat Data</h2>
          <p>${escapeHtml(error.message || "Periksa format ./data/locations.json dan server lokal.")}</p>
        </div>
      `;
    }
    console.error("Init error:", error);
  }
}

function bindEvents() {
  els.navButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.dataset.view);
    });
  });

  if (els.resetViewBtn) {
    els.resetViewBtn.addEventListener("click", resetMapView);
  }

  if (els.searchInput) {
    els.searchInput.addEventListener("input", () => {
      state.searchQuery = els.searchInput.value.trim().toLowerCase();
      if (els.clearSearchBtn) {
        els.clearSearchBtn.hidden = state.searchQuery.length === 0;
      }
      renderAllViews();
    });
  }

  if (els.clearSearchBtn) {
    els.clearSearchBtn.addEventListener("click", () => {
      state.searchQuery = "";
      if (els.searchInput) els.searchInput.value = "";
      els.clearSearchBtn.hidden = true;
      renderAllViews();
    });
  }

  if (els.startChallengeBtn) {
    els.startChallengeBtn.addEventListener("click", () => {
      const count = Number(els.challengeCountSelect?.value) || 5;
      startChallenge(count);
    });
  }
}

function switchView(viewName) {
  state.activeView = viewName;

  els.navButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.view === viewName);
  });

  Object.entries(els.views).forEach(([key, section]) => {
    if (!section) return;
    section.classList.toggle("is-active", key === viewName);
  });

  if (viewName === "map" && map) {
    setTimeout(() => map.invalidateSize(), 60);
  } else if (viewName === "challenge" && state.challenge.questions.length === 0) {
    const count = Number(els.challengeCountSelect?.value) || 5;
    startChallenge(count);
  } else if (viewName === "about") {
    renderAbout();
  }
}

function renderFilters() {
  if (!els.filterBar) return;

  const rawCategories = state.config?.categories || [
    ...new Set(state.locations.map((item) => item.category).filter(Boolean))
  ];

  const categoryItems = rawCategories.map((cat) =>
    typeof cat === "string"
      ? { id: cat, label: capitalize(cat) }
      : { id: cat.id, label: cat.label || capitalize(cat.id) }
  );

  els.filterBar.innerHTML = [
    `<button class="filter-btn ${state.activeCategory === "all" ? "is-active" : ""}" data-category="all" type="button">Semua</button>`,
    ...categoryItems.map(
      (cat) =>
        `<button class="filter-btn ${state.activeCategory === cat.id ? "is-active" : ""}" data-category="${escapeHtml(cat.id)}" type="button">${escapeHtml(cat.label)}</button>`
    )
  ].join("");

  els.filterBar.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeCategory = btn.dataset.category;
      renderFilters();
      renderAllViews();
    });
  });
}

function getFilteredLocations() {
  return state.locations.filter((loc) => {
    const matchesCategory =
      state.activeCategory === "all" || loc.category === state.activeCategory;

    if (!matchesCategory) return false;
    if (!state.searchQuery) return true;

    const haystack = [
      loc.name,
      loc.region,
      loc.category,
      loc.summary,
      loc.keyTakeaway,
      ...(loc.tags || [])
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return haystack.includes(state.searchQuery);
  });
}

function renderAllViews() {
  const filtered = getFilteredLocations();
  if (els.mapCountLabel) {
    els.mapCountLabel.textContent = `${filtered.length} titik tampil`;
  }
  renderMarkers(filtered);
  renderCatalog(filtered);
}

function renderMarkers(filteredLocations = getFilteredLocations()) {
  if (!markersLayer) return;
  markersLayer.clearLayers();

  filteredLocations.forEach((loc, idx) => {
    const isSelected = loc.id === state.selectedId;
    const isVisited = state.visitedIds.has(loc.id);

    const icon = L.divIcon({
      className: "custom-leaflet-pin-wrapper",
      html: `
        <span class="pin-btn ${isSelected ? "is-selected" : ""} ${isVisited ? "is-visited" : ""}">
          ${idx + 1}
        </span>
      `,
      iconSize: [34, 34],
      iconAnchor: [17, 17]
    });

    const marker = L.marker([loc.position.lat, loc.position.lng], {
      icon,
      title: loc.name
    });

    marker.bindTooltip(`${idx + 1}. ${escapeHtml(loc.name)}`, {
      direction: "top",
      offset: [0, -14]
    });

    marker.on("click", () => {
      selectLocation(loc.id, { fly: true, switchToMap: false });
    });

    marker.addTo(markersLayer);
  });
}

function selectLocation(id, { fly = true, switchToMap = false } = {}) {
  const loc = state.locations.find((item) => item.id === id);
  if (!loc) return;

  state.selectedId = id;
  state.visitedIds.add(id);
  saveProgress();

  if (switchToMap) {
    switchView("map");
  }

  if (map && fly) {
    const targetZoom = Math.max(map.getZoom(), Number(loc.position?.focusZoom) || 7);
    map.flyTo([loc.position.lat, loc.position.lng], targetZoom, {
      duration: 0.7
    });
  }

  renderMarkers();
  updateProgress();
  renderDetail(loc);
}

function renderDetail(loc) {
  if (!els.detailPanel || !loc) return;

  const tabs = state.config?.navigation?.detailTabs || [
    { id: "overview", label: "Ringkasan" },
    { id: "media", label: "Media & Audio" },
    { id: "quiz", label: "Bank Soal" },
    { id: "data", label: "Data & Sumber" }
  ];

  const coordText = `${loc.position.lat.toFixed(4)}, ${loc.position.lng.toFixed(4)}`;

  const tabsHtml = `
    <div class="detail-tabs" role="tablist" aria-label="Tab informasi lokasi">
      ${tabs
        .map(
          (tab) => `
          <button
            type="button"
            role="tab"
            aria-selected="${state.activeDetailTab === tab.id}"
            class="tab-btn ${state.activeDetailTab === tab.id ? "is-active" : ""}"
            data-tab="${escapeHtml(tab.id)}"
          >
            ${escapeHtml(tab.label)}
          </button>
        `
        )
        .join("")}
    </div>
  `;

  let tabBodyHtml = "";

  if (state.activeDetailTab === "overview") {
    const storyHtml = Array.isArray(loc.storySections) && loc.storySections.length > 0
      ? loc.storySections
          .map(
            (sec) => `
            <div class="story-step">
              <span class="story-step-title">${escapeHtml(sec.title || `Bagian ${sec.step || ""}`)}</span>
              <p style="margin-bottom:0;font-size:0.88rem;color:var(--muted);">${escapeHtml(sec.body || "")}</p>
            </div>
          `
          )
          .join("")
      : "";

    tabBodyHtml = `
      <p>${escapeHtml(loc.summary || "")}</p>
      ${storyHtml}
      <div class="takeaway-box">
        <strong>Poin Utama:</strong> ${escapeHtml(loc.keyTakeaway || "")}
      </div>
    `;
  } else if (state.activeDetailTab === "media") {
    const imgUrl = loc.media?.coverImage?.url || loc.media?.imageUrl || "";
    const imgCaption = loc.media?.coverImage?.caption || loc.media?.caption || "Visual kawasan";
    const audio = loc.media?.audio || {};

    const visualBlock = imgUrl
      ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(imgCaption)}" class="media-img" />`
      : `<div class="media-placeholder">Slot Visual / Foto Terkurasi — ${escapeHtml(imgCaption)}</div>`;

    const audioBlock = audio.url
      ? `<audio controls preload="none" class="audio-player" src="${escapeHtml(audio.url)}"></audio>`
      : `<p class="region-tag" style="margin-bottom:0.5rem;">Audio belum dipasang pada titik ini.</p>`;

    const transcriptBlock = audio.transcript
      ? `<div class="transcript-box"><strong>Transkrip / Catatan Audio:</strong> ${escapeHtml(audio.transcript)}</div>`
      : "";

    tabBodyHtml = `
      <div class="media-card">
        <h3>Visual &amp; Ilustrasi</h3>
        ${visualBlock}
        <p style="margin-bottom:0;font-size:0.84rem;color:var(--muted);">${escapeHtml(imgCaption)}</p>
      </div>
      <div class="media-card">
        <h3>${escapeHtml(audio.title || "Narasi & Suasana Lingkungan")}</h3>
        ${audioBlock}
        ${transcriptBlock}
      </div>
    `;
  } else if (state.activeDetailTab === "quiz") {
    const questions = getLocationQuestions(loc);
    if (questions.length === 0) {
      tabBodyHtml = `<p class="region-tag">Belum ada bank soal untuk lokasi ini.</p>`;
    } else {
      tabBodyHtml = questions
        .map((q, qIdx) => {
          const key = `${loc.id}::${q.id || qIdx}`;
          const savedAnswer = state.answeredQuiz[key];
          const hasAnswered = savedAnswer !== undefined;
          const isCorrect = hasAnswered && savedAnswer === q.answerIndex;

          const feedbackText = !hasAnswered
            ? ""
            : isCorrect
            ? `Benar! ${q.explanation || ""}`
            : `Kurang tepat. ${q.explanation || ""}`;

          const feedbackClass = !hasAnswered
            ? ""
            : isCorrect
            ? "is-correct"
            : "is-wrong";

          return `
            <div class="question-block">
              <div class="question-meta">Soal ${qIdx + 1} · ${escapeHtml(q.difficulty || "umum")}</div>
              <p style="font-weight:500;">${escapeHtml(q.question)}</p>
              <div class="quiz-options">
                ${(q.options || [])
                  .map((opt, optIdx) => {
                    let cls = "";
                    if (hasAnswered && savedAnswer === optIdx) {
                      cls = optIdx === q.answerIndex ? "is-chosen-correct" : "is-chosen-wrong";
                    }
                    return `
                      <button
                        type="button"
                        class="quiz-option-btn ${cls}"
                        data-q-key="${escapeHtml(key)}"
                        data-option-index="${optIdx}"
                      >
                        ${escapeHtml(opt)}
                      </button>
                    `;
                  })
                  .join("")}
              </div>
              <p class="quiz-feedback ${feedbackClass}">${escapeHtml(feedbackText)}</p>
            </div>
          `;
        })
        .join("");
    }
  } else if (state.activeDetailTab === "data") {
    const src = loc.source || {};
    const tagsText = Array.isArray(loc.tags) && loc.tags.length > 0 ? loc.tags.join(", ") : "-";

    tabBodyHtml = `
      <div class="source-box">
        <span class="source-label">${escapeHtml(src.label || "Sumber Data Geospasial & Konten")}</span>
        <p style="margin-bottom:0.5rem;">${escapeHtml(src.reference || "Rujukan dataset terbuka / dokumentasi kawasan")}</p>
        <p style="margin-bottom:0.35rem;"><strong>Koordinat:</strong> ${coordText}</p>
        <p style="margin-bottom:0;"><strong>Tag Topik:</strong> ${escapeHtml(tagsText)}</p>
      </div>
    `;
  }

  els.detailPanel.innerHTML = `
    <div class="detail-top-meta">
      <span class="badge">${escapeHtml(capitalize(loc.category || "edukasi"))}</span>
      <span class="region-tag">${escapeHtml(loc.region || "")}</span>
    </div>
    <h2>${escapeHtml(loc.name)}</h2>
    <p class="coord-meta">Koordinat: ${coordText}</p>
    ${tabsHtml}
    <div>${tabBodyHtml}</div>
  `;

  els.detailPanel.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeDetailTab = btn.dataset.tab;
      renderDetail(loc);
    });
  });

  els.detailPanel.querySelectorAll(".quiz-option-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const qKey = btn.dataset.qKey;
      state.answeredQuiz[qKey] = Number(btn.dataset.optionIndex);
      saveProgress();
      renderDetail(loc);
    });
  });
}

function renderCatalog(filteredLocations = getFilteredLocations()) {
  if (!els.catalogGrid) return;

  if (els.catalogCount) {
    els.catalogCount.textContent = `${filteredLocations.length} dari ${state.locations.length} lokasi`;
  }

  if (filteredLocations.length === 0) {
    els.catalogGrid.innerHTML = `
      <div class="about-panel">
        <h3>Tidak Ada Lokasi yang Cocok</h3>
        <p class="section-desc">Coba ubah kata kunci pencarian atau pilih kategori "Semua".</p>
      </div>
    `;
    return;
  }

  els.catalogGrid.innerHTML = filteredLocations
    .map((loc) => {
      const qCount = getLocationQuestions(loc).length;
      const visited = state.visitedIds.has(loc.id);

      return `
        <article class="catalog-card">
          <div>
            <div class="detail-top-meta">
              <span class="badge">${escapeHtml(capitalize(loc.category || "edukasi"))}</span>
              <span class="region-tag">${visited ? "Sudah dikunjungi" : `${qCount} soal`}</span>
            </div>
            <h3>${escapeHtml(loc.name)}</h3>
            <p class="region-tag" style="margin-bottom:0.5rem;">${escapeHtml(loc.region || "Indonesia")}</p>
            <p style="margin-bottom:0;font-size:0.88rem;color:var(--muted);">${escapeHtml(loc.summary || "")}</p>
          </div>
          <div class="catalog-card-actions">
            <span class="coord-meta" style="margin-bottom:0;">${loc.position.lat.toFixed(2)}, ${loc.position.lng.toFixed(2)}</span>
            <button type="button" class="primary-btn catalog-jump-btn" data-id="${escapeHtml(loc.id)}">
              Lihat di Peta
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  els.catalogGrid.querySelectorAll(".catalog-jump-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectLocation(btn.dataset.id, { fly: true, switchToMap: true });
    });
  });
}

function startChallenge(desiredCount = 5) {
  const pool = [];
  state.locations.forEach((loc) => {
    getLocationQuestions(loc).forEach((q, idx) => {
      pool.push({
        uid: `${loc.id}::${q.id || idx}`,
        locationName: loc.name,
        category: loc.category,
        ...q
      });
    });
  });

  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, Math.min(desiredCount, shuffled.length));

  state.challenge = {
    questions: selected,
    currentIndex: 0,
    score: 0,
    answers: {},
    finished: selected.length === 0
  };

  renderChallenge();
}

function renderChallenge() {
  if (!els.challengeStage) return;

  const ch = state.challenge;
  if (ch.questions.length === 0) {
    els.challengeStage.innerHTML = `<p>Belum ada soal tersedia pada dataset.</p>`;
    return;
  }

  if (ch.finished) {
    const total = ch.questions.length;
    els.challengeStage.innerHTML = `
      <h3>Tantangan Selesai</h3>
      <p style="font-size:1.05rem;">Skor kamu: <strong>${ch.score} / ${total}</strong> jawaban benar.</p>
      <p class="section-desc" style="margin-bottom:1rem;">Kamu bisa memulai paket soal baru kapan saja untuk menguji topik lain.</p>
      <button type="button" class="primary-btn" id="retry-challenge-btn">Mainkan Lagi</button>
    `;

    document.getElementById("retry-challenge-btn")?.addEventListener("click", () => {
      const count = Number(els.challengeCountSelect?.value) || 5;
      startChallenge(count);
    });
    return;
  }

  const q = ch.questions[ch.currentIndex];
  const answeredOption = ch.answers[ch.currentIndex];
  const hasAnswered = answeredOption !== undefined;
  const isCorrect = hasAnswered && answeredOption === q.answerIndex;

  els.challengeStage.innerHTML = `
    <div class="detail-top-meta">
      <span class="badge">${escapeHtml(capitalize(q.category || "umum"))}</span>
      <span class="region-tag">Pertanyaan ${ch.currentIndex + 1} dari ${ch.questions.length} · ${escapeHtml(q.locationName)}</span>
    </div>
    <h3>${escapeHtml(q.question)}</h3>
    <div class="quiz-options">
      ${(q.options || [])
        .map((opt, idx) => {
          let cls = "";
          if (hasAnswered && answeredOption === idx) {
            cls = idx === q.answerIndex ? "is-chosen-correct" : "is-chosen-wrong";
          }
          return `
            <button type="button" class="quiz-option-btn challenge-opt-btn ${cls}" data-opt="${idx}">
              ${escapeHtml(opt)}
            </button>
          `;
        })
        .join("")}
    </div>
    ${
      hasAnswered
        ? `<p class="quiz-feedback ${isCorrect ? "is-correct" : "is-wrong"}">
            ${isCorrect ? "Benar!" : "Kurang tepat."} ${escapeHtml(q.explanation || "")}
           </p>
           <div style="margin-top:1rem;">
             <button type="button" class="primary-btn" id="next-challenge-btn">
               ${ch.currentIndex + 1 < ch.questions.length ? "Soal Berikutnya" : "Lihat Hasil Akhir"}
             </button>
           </div>`
        : ""
    }
  `;

  els.challengeStage.querySelectorAll(".challenge-opt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = Number(btn.dataset.opt);
      if (ch.answers[ch.currentIndex] === undefined && chosen === q.answerIndex) {
        ch.score += 1;
      }
      ch.answers[ch.currentIndex] = chosen;
      renderChallenge();
    });
  });

  document.getElementById("next-challenge-btn")?.addEventListener("click", () => {
    if (ch.currentIndex + 1 < ch.questions.length) {
      ch.currentIndex += 1;
    } else {
      ch.finished = true;
    }
    renderChallenge();
  });
}

function renderAbout() {
  if (!els.aboutContent) return;
  const meta = state.config?.datasetMeta || {};

  els.aboutContent.innerHTML = `
    <article class="about-panel">
      <h3>Konsep &amp; Pengalaman Multimedia</h3>
      <p style="color:var(--muted);font-size:0.92rem;">
        Aplikasi ini menggabungkan peta geografis interaktif, pencarian &amp; filter, katalog lokasi, slot media/audio, serta bank soal berlapis tanpa ketergantungan backend berat.
      </p>
      <ul class="about-list">
        <li><strong>Navigasi Multi-Tampilan:</strong> Peta Eksplorasi, Katalog Lokasi, Mode Tantangan, dan Tentang &amp; Data.</li>
        <li><strong>Panel Detail Bertab:</strong> Memisahkan narasi cerita, media/audio, bank soal, dan metadata sumber.</li>
        <li><strong>Progres Tersimpan:</strong> Riwayat kunjungan titik dan jawaban kuis disimpan lokal di browser.</li>
      </ul>
    </article>

    <article class="about-panel">
      <h3>Metodologi &amp; Metadata Dataset</h3>
      <ul class="about-list">
        <li><strong>Jumlah Titik Terkurasi:</strong> ${state.locations.length} lokasi</li>
        <li><strong>Versi Dataset:</strong> ${escapeHtml(meta.version || "1.0.0")}</li>
        <li><strong>Pembaruan Terakhir:</strong> ${escapeHtml(meta.lastUpdated || "-")}</li>
        <li><strong>Catatan Rujukan:</strong> ${escapeHtml(meta.licenseNote || "Kurasi data geospasial dan edukasi terbuka.")}</li>
      </ul>
    </article>
  `;
}

function updateProgress() {
  const total = state.locations.length;
  const visited = state.visitedIds.size;
  const pct = total > 0 ? Math.round((visited / total) * 100) : 0;

  if (els.progressText) {
    els.progressText.textContent = `${visited} / ${total} lokasi dieksplorasi`;
  }
  if (els.progressFill) {
    els.progressFill.style.width = `${pct}%`;
  }
}

function capitalize(str = "") {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}