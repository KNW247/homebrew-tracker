(() => {
  "use strict";

  const state = {
    today: "",
    timezone: "",
    maxUploadMb: 15,
    competitions: [],
    entries: [],
    beers: [],
    summary: null,
    view: "competitions",
    calendarMonth: "", // "YYYY-MM"; blank means the month of state.today
    focusCompId: null,
    filters: {
      search: "",
      compStatus: "",
      entryStatus: "",
      award: "",
      sortBy: "deadline_asc",
    },
    editingEntrySheets: [],
    quickUploadEntryId: null,
    previewSheetId: null,
    importedDeadlines: null,
    importRequestId: 0,
  };

  const els = {
    todayMeta: document.getElementById("todayMeta"),
    reminderBanner: document.getElementById("reminderBanner"),
    statCompsTotal: document.getElementById("statCompsTotal"),
    statCompsDetail: document.getElementById("statCompsDetail"),
    statEntriesTotal: document.getElementById("statEntriesTotal"),
    statEntriesDetail: document.getElementById("statEntriesDetail"),
    statAvgScore: document.getElementById("statAvgScore"),
    statScoreDetail: document.getElementById("statScoreDetail"),
    statAwardsTotal: document.getElementById("statAwardsTotal"),
    statAwardsDetail: document.getElementById("statAwardsDetail"),
    tabCompetitions: document.getElementById("tabCompetitions"),
    tabEntries: document.getElementById("tabEntries"),
    tabBeers: document.getElementById("tabBeers"),
    tabCalendar: document.getElementById("tabCalendar"),
    filterSearch: document.getElementById("filterSearch"),
    filterCompStatus: document.getElementById("filterCompStatus"),
    filterEntryStatus: document.getElementById("filterEntryStatus"),
    filterAward: document.getElementById("filterAward"),
    sortBy: document.getElementById("sortBy"),
    btnClearFilters: document.getElementById("btnClearFilters"),
    mainContent: document.getElementById("mainContent"),
    compModal: document.getElementById("compModal"),
    compModalTitle: document.getElementById("compModalTitle"),
    compForm: document.getElementById("compForm"),
    compId: document.getElementById("compId"),
    compImportBox: document.getElementById("compImportBox"),
    compImportUrl: document.getElementById("compImportUrl"),
    compImportStatus: document.getElementById("compImportStatus"),
    btnImportComp: document.getElementById("btnImportComp"),
    compName: document.getElementById("compName"),
    compOrganizer: document.getElementById("compOrganizer"),
    compLocation: document.getElementById("compLocation"),
    compWebsite: document.getElementById("compWebsite"),
    compShipDeadline: document.getElementById("compShipDeadline"),
    compJudgingDate: document.getElementById("compJudgingDate"),
    compPrepDays: document.getElementById("compPrepDays"),
    compShipDays: document.getElementById("compShipDays"),
    compDeliveryMethod: document.getElementById("compDeliveryMethod"),
    compManualStatus: document.getElementById("compManualStatus"),
    compNotes: document.getElementById("compNotes"),
    compSchedulePreview: document.getElementById("compSchedulePreview"),
    entryModal: document.getElementById("entryModal"),
    entryModalTitle: document.getElementById("entryModalTitle"),
    entryForm: document.getElementById("entryForm"),
    entryId: document.getElementById("entryId"),
    entryCompetition: document.getElementById("entryCompetition"),
    entryBeer: document.getElementById("entryBeer"),
    entryBeerHint: document.getElementById("entryBeerHint"),
    entryBeerName: document.getElementById("entryBeerName"),
    entryStyle: document.getElementById("entryStyle"),
    entryBeerStatus: document.getElementById("entryBeerStatus"),
    entryCompStatus: document.getElementById("entryCompStatus"),
    entryScore: document.getElementById("entryScore"),
    entryAward: document.getElementById("entryAward"),
    entryBatchNotes: document.getElementById("entryBatchNotes"),
    entryJudgeNotes: document.getElementById("entryJudgeNotes"),
    entrySheetFiles: document.getElementById("entrySheetFiles"),
    entryExistingSheets: document.getElementById("entryExistingSheets"),
    maxUploadLabel: document.getElementById("maxUploadLabel"),
    previewModal: document.getElementById("previewModal"),
    previewModalTitle: document.getElementById("previewModalTitle"),
    previewModalMeta: document.getElementById("previewModalMeta"),
    previewDownloadLink: document.getElementById("previewDownloadLink"),
    previewDeleteBtn: document.getElementById("previewDeleteBtn"),
    previewBody: document.getElementById("previewBody"),
    backupModal: document.getElementById("backupModal"),
    beerModal: document.getElementById("beerModal"),
    beerModalTitle: document.getElementById("beerModalTitle"),
    beerForm: document.getElementById("beerForm"),
    beerId: document.getElementById("beerId"),
    beerName: document.getElementById("beerName"),
    beerStyle: document.getElementById("beerStyle"),
    beerBatchNotes: document.getElementById("beerBatchNotes"),
    beerStatus: document.getElementById("beerStatus"),
    beerCompChecks: document.getElementById("beerCompChecks"),
    beerEditHint: document.getElementById("beerEditHint"),
    beerDeleteBtn: document.getElementById("beerDeleteBtn"),
    addBeersModal: document.getElementById("addBeersModal"),
    addBeersModalTitle: document.getElementById("addBeersModalTitle"),
    addBeersForm: document.getElementById("addBeersForm"),
    addBeersCompId: document.getElementById("addBeersCompId"),
    addBeersChecks: document.getElementById("addBeersChecks"),
    addBeersNewBtn: document.getElementById("addBeersNewBtn"),
    addBeersAllBtn: document.getElementById("addBeersAllBtn"),
    quickSheetInput: document.getElementById("quickSheetInput"),
    toastContainer: document.getElementById("toastContainer"),
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function safeUrl(url) {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : "";
    } catch {
      return "";
    }
  }

  function formatDate(iso) {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  // Display text for a status; the stored/API value stays the same.
  function statusLabel(status) {
    return status === "Prep Soon" ? "Package Soon" : status;
  }

  function statusBadgeClass(status) {
    const map = {
      "Prep Soon": "badge-prep-soon",
      "Pack & Ship": "badge-pack-ship",
      Shipped: "badge-shipped",
      Judged: "badge-judged",
      Overdue: "badge-overdue",
      Upcoming: "badge-upcoming",
    };
    return map[status] || "badge-upcoming";
  }

  function formatDeliveryMethod(method) {
    return method === "dropoff" ? "Drop-off" : "Mail";
  }

  function formatCountdown(comp) {
    if (comp.status === "Judged") return "Judged";
    if (comp.status === "Shipped") {
      return comp.days_to_judging !== null
        ? `Shipped · Judging in ${comp.days_to_judging}d`
        : "Shipped";
    }
    const d = comp.days_remaining;
    if (d < 0) return `${Math.abs(d)}d overdue`;
    if (d === 0) return "Ship due today";
    if (d === 1) return "1 day left to ship";
    return `${d} days left to ship`;
  }

  // Run a form's save handler once at a time: a double click or a second Enter
  // while the first request is in flight would otherwise save a duplicate.
  async function runFormOnce(form, handler) {
    if (form.dataset.busy === "1") return;
    form.dataset.busy = "1";
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      await handler();
    } finally {
      delete form.dataset.busy;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  function showToast(message, isError = false) {
    const el = document.createElement("div");
    el.className = `toast${isError ? " error" : ""}`;
    el.textContent = message;
    els.toastContainer.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4000);
  }

  async function apiRequest(url, options = {}) {
    const res = await fetch(url, options);
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const data = await res.json();
        if (data && data.detail) {
          detail = Array.isArray(data.detail)
            ? data.detail.map((d) => d.msg || JSON.stringify(d)).join("; ")
            : String(data.detail);
        }
      } catch {
        // fallback
      }
      throw new Error(detail);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  function openModal(modalEl) {
    modalEl.classList.remove("hidden");
  }

  function closeModal(modalEl) {
    modalEl.classList.add("hidden");
    if (modalEl === els.previewModal) {
      els.previewBody.innerHTML = "";
      state.previewSheetId = null;
    }
  }

  async function loadDashboard() {
    const data = await apiRequest("/api/dashboard");
    state.today = data.today;
    state.timezone = data.timezone;
    state.maxUploadMb = data.max_upload_mb || 15;
    state.competitions = data.competitions || [];
    state.entries = data.entries || [];
    state.beers = data.beers || [];
    state.summary = data.summary || {};
    els.todayMeta.textContent = `· Today: ${formatDate(state.today)} (${state.timezone})`;
    els.maxUploadLabel.textContent = String(state.maxUploadMb);
    renderAll();
  }

  function renderSummary() {
    const s = state.summary;
    if (!s) return;
    const cs = s.comp_status_counts || {};
    els.statCompsTotal.textContent = String(s.total_competitions || 0);
    const compParts = [];
    if (cs["Overdue"]) compParts.push(`${cs["Overdue"]} overdue`);
    if (cs["Pack & Ship"]) compParts.push(`${cs["Pack & Ship"]} pack & ship`);
    if (cs["Prep Soon"]) compParts.push(`${cs["Prep Soon"]} package soon`);
    if (cs["Shipped"]) compParts.push(`${cs["Shipped"]} shipped`);
    if (cs["Judged"]) compParts.push(`${cs["Judged"]} judged`);
    els.statCompsDetail.textContent = compParts.length ? compParts.join(" · ") : "No active competitions";

    els.statEntriesTotal.textContent = String(s.total_entries || 0);
    const es = s.entry_status_counts || {};
    const beerCount = s.total_beers || 0;
    els.statEntriesDetail.textContent = `${beerCount} beer${beerCount === 1 ? "" : "s"} · ${es["Judged"] || 0} judged · ${s.score_sheet_count || 0} score sheets`;

    els.statAvgScore.textContent = s.average_score !== null && s.average_score !== undefined
      ? `${Number(s.average_score).toFixed(1)} / 50`
      : "—";
    els.statScoreDetail.textContent = s.scored_entries
      ? `${s.scored_entries} scored · Best: ${Number(s.highest_score).toFixed(1)}`
      : "No scored entries yet";

    els.statAwardsTotal.textContent = String(s.total_awards || 0);
    const aw = s.award_counts || {};
    const awParts = [];
    for (const key of ["BOS", "1st", "2nd", "3rd", "HM"]) {
      if (aw[key]) awParts.push(`${aw[key]} ${key}`);
    }
    els.statAwardsDetail.textContent = awParts.length ? awParts.join(" · ") : "No awards recorded";
  }

  function renderReminders() {
    const urgent = state.competitions.filter((c) =>
      ["Overdue", "Pack & Ship", "Prep Soon"].includes(c.status)
    );
    if (!urgent.length) {
      els.reminderBanner.classList.add("hidden");
      els.reminderBanner.innerHTML = "";
      return;
    }
    els.reminderBanner.classList.remove("hidden");
    els.reminderBanner.innerHTML = `
      <div><strong>Action Reminders</strong></div>
      <div class="reminder-items">
        ${urgent
          .map(
            (c) => `
          <button class="reminder-chip" type="button" data-filter-status="${escapeHtml(c.status)}">
            <span class="badge ${statusBadgeClass(c.status)}">${escapeHtml(statusLabel(c.status))}</span>
            <span>${escapeHtml(c.name)}</span>
            <span class="muted-small">(${escapeHtml(formatCountdown(c))})</span>
          </button>`
          )
          .join("")}
      </div>
    `;
  }

  function entryMatchesFilters(entry, compMap) {
    const f = state.filters;
    const comp = compMap.get(entry.competition_id);

    if (f.compStatus && (!comp || comp.status !== f.compStatus)) return false;
    if (f.entryStatus && entry.entry_status !== f.entryStatus) return false;
    if (f.award === "__ANY__" && (!entry.award || entry.award === "None")) return false;
    if (f.award && f.award !== "__ANY__" && entry.award !== f.award) return false;

    if (f.search) {
      const q = f.search.toLowerCase();
      const hay = [
        entry.beer_name,
        entry.bjcp_style,
        entry.batch_notes,
        entry.judge_notes,
        entry.competition_name,
        comp ? comp.location : "",
        comp ? comp.organizer : "",
        comp ? formatDeliveryMethod(comp.delivery_method) : "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function compMatchesFilters(comp, filteredEntriesForComp) {
    const f = state.filters;
    if (f.compStatus && comp.status !== f.compStatus) return false;

    const hasEntryFilters = Boolean(f.entryStatus || f.award);
    if (hasEntryFilters && filteredEntriesForComp.length === 0) return false;

    if (f.search) {
      const q = f.search.toLowerCase();
      const compHay = [
        comp.name,
        comp.organizer,
        comp.location,
        comp.notes,
        formatDeliveryMethod(comp.delivery_method),
      ].join(" ").toLowerCase();
      if (!compHay.includes(q) && filteredEntriesForComp.length === 0) return false;
    }
    return true;
  }

  function sortCompetitions(list) {
    const mode = state.filters.sortBy;
    return [...list].sort((a, b) => {
      if (mode === "deadline_desc") return b.shipping_deadline.localeCompare(a.shipping_deadline);
      if (mode === "score_desc") return (b.avg_score ?? -1) - (a.avg_score ?? -1);
      if (mode === "name_asc") return a.name.localeCompare(b.name);
      return a.shipping_deadline.localeCompare(b.shipping_deadline);
    });
  }

  function sortEntries(list) {
    const mode = state.filters.sortBy;
    return [...list].sort((a, b) => {
      if (mode === "deadline_desc") {
        return (b.competition_shipping_deadline || "").localeCompare(a.competition_shipping_deadline || "");
      }
      if (mode === "score_desc") return (b.score ?? -1) - (a.score ?? -1);
      if (mode === "name_asc") return a.beer_name.localeCompare(b.beer_name);
      return (a.competition_shipping_deadline || "").localeCompare(b.competition_shipping_deadline || "");
    });
  }

  function renderScoreSheetChips(entry) {
    const chips = (entry.score_sheets || [])
      .map(
        (s) => `
        <span class="sheet-chip" title="${escapeHtml(s.original_filename)} (${formatBytes(s.size_bytes)})">
          <button type="button" data-action="preview-sheet" data-sheet-id="${s.id}">📄 ${escapeHtml(s.original_filename)}</button>
          <a href="${escapeHtml(s.download_url)}" download title="Download">⬇</a>
          <button type="button" data-action="delete-sheet" data-sheet-id="${s.id}" title="Delete score sheet">×</button>
        </span>`
      )
      .join("");
    return `
      <div class="sheet-chips">
        ${chips}
        <button class="btn btn-ghost btn-sm" type="button" data-action="quick-upload" data-entry-id="${entry.id}">+ Sheet</button>
      </div>
    `;
  }

  function renderEntryRow(entry, includeCompetition = false) {
    const awardBadge =
      entry.award && entry.award !== "None"
        ? `<span class="badge badge-award-${escapeHtml(entry.award)}">${escapeHtml(entry.award)}</span>`
        : `<span class="muted-small">—</span>`;
    const scoreText =
      entry.score !== null && entry.score !== undefined ? `${Number(entry.score).toFixed(1)} / 50` : "—";
    const notesPreview = entry.judge_notes
      ? `<div class="muted-small">${escapeHtml(entry.judge_notes.slice(0, 90))}${entry.judge_notes.length > 90 ? "…" : ""}</div>`
      : "";
    const batchPreview = entry.batch_notes
      ? `<div class="muted-small">${escapeHtml(entry.batch_notes.slice(0, 70))}${entry.batch_notes.length > 70 ? "…" : ""}</div>`
      : "";

    return `
      <tr>
        ${
          includeCompetition
            ? `<td>
                 <strong>${escapeHtml(entry.competition_name)}</strong>
                 <div class="muted-small">${escapeHtml(formatDate(entry.competition_shipping_deadline))}</div>
               </td>`
            : ""
        }
        <td>
          <div class="beer-name">${escapeHtml(entry.beer_name)}</div>
          ${batchPreview}
        </td>
        <td>${escapeHtml(entry.bjcp_style) || '<span class="muted-small">—</span>'}</td>
        <td><span class="badge badge-upcoming">${escapeHtml(entry.entry_status)}</span></td>
        <td class="score-cell">${scoreText}${notesPreview}</td>
        <td>${awardBadge}</td>
        <td>${renderScoreSheetChips(entry)}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="edit-entry" data-entry-id="${entry.id}">Edit</button>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-entry" data-entry-id="${entry.id}">Del</button>
          </div>
        </td>
      </tr>
    `;
  }

  function renderCompetitionsView(compMap) {
    const entriesByComp = new Map();
    for (const entry of state.entries) {
      if (!entryMatchesFilters(entry, compMap)) continue;
      if (!entriesByComp.has(entry.competition_id)) entriesByComp.set(entry.competition_id, []);
      entriesByComp.get(entry.competition_id).push(entry);
    }

    const filteredComps = sortCompetitions(
      state.competitions.filter((c) => compMatchesFilters(c, entriesByComp.get(c.id) || []))
    );

    if (!filteredComps.length) {
      els.mainContent.innerHTML = `
        <div class="empty-state">
          <h3>No competitions match your view</h3>
          <p>Add a new homebrew competition or clear active filters.</p>
          <button class="btn btn-primary" type="button" id="emptyAddCompBtn">+ Add Competition</button>
        </div>
      `;
      const btn = document.getElementById("emptyAddCompBtn");
      if (btn) btn.addEventListener("click", () => openCompetitionModal());
      return;
    }

    els.mainContent.innerHTML = filteredComps
      .map((comp) => {
        const compEntries = entriesByComp.get(comp.id) || [];
        const link = safeUrl(comp.website_url);
        const avgLabel = comp.avg_score !== null ? `Avg ${Number(comp.avg_score).toFixed(1)}/50` : "";
        const metaItems = [
          comp.organizer ? `<span>Org: ${escapeHtml(comp.organizer)}</span>` : "",
          comp.location ? `<span>Location: ${escapeHtml(comp.location)}</span>` : "",
          link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Website ↗</a>` : "",
          avgLabel ? `<span>${escapeHtml(avgLabel)}</span>` : "",
        ]
          .filter(Boolean)
          .join("");

        const statusButtons = `
          ${
            comp.manual_status !== "shipped" && comp.status !== "Shipped" && comp.status !== "Judged"
              ? `<button class="btn btn-ghost btn-sm" type="button" data-action="set-comp-status" data-comp-id="${comp.id}" data-status="shipped">Mark Shipped</button>`
              : ""
          }
          ${
            comp.manual_status !== "judged" && comp.status !== "Judged"
              ? `<button class="btn btn-ghost btn-sm" type="button" data-action="set-comp-status" data-comp-id="${comp.id}" data-status="judged">Mark Judged</button>`
              : ""
          }
          ${
            comp.manual_status !== "auto"
              ? `<button class="btn btn-ghost btn-sm" type="button" data-action="set-comp-status" data-comp-id="${comp.id}" data-status="auto">Auto Status</button>`
              : ""
          }
        `;

        const entriesHtml = compEntries.length
          ? `
            <div class="entries-table-wrap">
              <table class="entries-table">
                <thead>
                  <tr>
                    <th>Beer</th>
                    <th>BJCP Style</th>
                    <th>Status</th>
                    <th>Score / Notes</th>
                    <th>Award</th>
                    <th>Score Sheets</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${compEntries.map((e) => renderEntryRow(e, false)).join("")}
                </tbody>
              </table>
            </div>`
          : `
            <div class="empty-inline">
              <span>No matching entries yet for this competition.</span>
              <button class="btn btn-secondary btn-sm" type="button" data-action="add-beers-for-comp" data-comp-id="${comp.id}">+ Add Beers</button>
            </div>`;

        const deliveryLabel = formatDeliveryMethod(comp.delivery_method);
        const collapsed = isCompCollapsed(comp.id);
        const isDropoff = comp.delivery_method === "dropoff";
        return `
          <article class="comp-card${collapsed ? " comp-card-collapsed" : ""}" id="comp-${comp.id}">
            <div class="comp-header">
              <div>
                <div class="comp-title-row">
                  <button class="btn btn-ghost btn-sm comp-toggle" type="button" data-action="toggle-comp" data-comp-id="${comp.id}"
                    aria-expanded="${collapsed ? "false" : "true"}" title="${collapsed ? "Maximize: show the beer entries" : "Minimize: hide the beer entries"}">${collapsed ? "+" : "\u2212"}</button>
                  <h2 class="comp-title">${escapeHtml(comp.name)}</h2>
                  <span class="badge ${statusBadgeClass(comp.status)}">${escapeHtml(statusLabel(comp.status))}</span>
                  <span class="badge badge-upcoming">${escapeHtml(deliveryLabel)}</span>
                  <span class="muted-small">${escapeHtml(formatCountdown(comp))}</span>
                </div>
                ${metaItems ? `<div class="comp-meta">${metaItems}</div>` : ""}
              </div>
              <div class="comp-actions">
                ${statusButtons}
                <button class="btn btn-secondary btn-sm" type="button" data-action="add-beers-for-comp" data-comp-id="${comp.id}">+ Add Beers</button>
                ${
                  comp.entry_count
                    ? `<button class="btn btn-ghost btn-sm" type="button" data-action="remove-all-entries" data-comp-id="${comp.id}">Remove All Beers</button>`
                    : ""
                }
                <button class="btn btn-ghost btn-sm" type="button" data-action="edit-comp" data-comp-id="${comp.id}">Edit</button>
                <button class="btn btn-danger btn-sm" type="button" data-action="delete-comp" data-comp-id="${comp.id}">Delete</button>
              </div>
            </div>
            <div class="comp-dates-bar">
              <div class="date-pill">
                <strong>Package/Bottle (${comp.prep_lead_days}d lead)</strong>
                <span>${escapeHtml(formatDate(comp.prep_date))}</span>
              </div>
              <div class="date-pill">
                <strong>${isDropoff ? "Target Drop-off" : "Pack &amp; Ship"} (${comp.ship_lead_days}d lead)</strong>
                <span>${escapeHtml(formatDate(comp.target_ship_date))}</span>
              </div>
              <div class="date-pill">
                <strong>${isDropoff ? "Drop-off Deadline" : "Shipping Deadline"}</strong>
                <span>${escapeHtml(formatDate(comp.shipping_deadline))}</span>
              </div>
              <div class="date-pill">
                <strong>Judging Date</strong>
                <span>${escapeHtml(formatDate(comp.judging_date))}</span>
              </div>
            </div>
            ${comp.notes ? `<div class="comp-notes">${escapeHtml(comp.notes)}</div>` : ""}
            <div class="comp-entries">${entriesHtml}</div>
          </article>
        `;
      })
      .join("");
  }

  function renderEntriesView(compMap) {
    const filtered = sortEntries(state.entries.filter((e) => entryMatchesFilters(e, compMap)));
    if (!filtered.length) {
      els.mainContent.innerHTML = `
        <div class="empty-state">
          <h3>No entries match your filters</h3>
          <p>Add a beer entry linked to a competition or adjust filters.</p>
        </div>
      `;
      return;
    }

    els.mainContent.innerHTML = `
      <div class="comp-card">
        <div class="entries-table-wrap">
          <table class="entries-table">
            <thead>
              <tr>
                <th>Competition</th>
                <th>Beer</th>
                <th>BJCP Style</th>
                <th>Status</th>
                <th>Score / Notes</th>
                <th>Award</th>
                <th>Score Sheets</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((e) => renderEntryRow(e, true)).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function beerMatchesFilters(beer) {
    const f = state.filters;
    const entries = beer.entries || [];
    if (f.compStatus && !entries.some((e) => e.competition_status === f.compStatus)) return false;
    if (f.entryStatus && !entries.some((e) => e.entry_status === f.entryStatus)) return false;
    if (f.award === "__ANY__" && !entries.some((e) => e.award && e.award !== "None")) return false;
    if (f.award && f.award !== "__ANY__" && !entries.some((e) => e.award === f.award)) return false;
    if (f.search) {
      const hay = [beer.name, beer.bjcp_style, beer.batch_notes, ...entries.map((e) => e.competition_name)]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(f.search.toLowerCase())) return false;
    }
    return true;
  }

  function sortBeers(list) {
    const mode = state.filters.sortBy;
    const nextDeadline = (b) => (b.entries && b.entries.length ? b.entries[0].shipping_deadline : "9999");
    return [...list].sort((a, b) => {
      if (mode === "name_asc") return a.name.localeCompare(b.name);
      if (mode === "score_desc") return (b.best_score ?? -1) - (a.best_score ?? -1);
      if (mode === "deadline_desc") return nextDeadline(b).localeCompare(nextDeadline(a));
      return nextDeadline(a).localeCompare(nextDeadline(b));
    });
  }

  function renderBeerCompChip(e) {
    const bits = [escapeHtml(e.entry_status)];
    if (e.score !== null && e.score !== undefined) bits.push(`${Number(e.score).toFixed(1)}`);
    if (e.award && e.award !== "None") bits.push(escapeHtml(e.award));
    return `
      <button class="beer-comp-chip" type="button" data-action="edit-entry" data-entry-id="${e.entry_id}" title="Edit this entry">
        <strong>${escapeHtml(e.competition_name)}</strong>
        <span class="muted-small">${bits.join(" · ")}</span>
      </button>`;
  }

  function renderBeersView() {
    const filtered = sortBeers(state.beers.filter(beerMatchesFilters));
    if (!filtered.length) {
      els.mainContent.innerHTML = `
        <div class="empty-state">
          <h3>${state.beers.length ? "No beers match your filters" : "No beers yet"}</h3>
          <p>Add a beer once, then enter it in as many competitions as you like.</p>
          <button class="btn btn-primary" type="button" data-action="add-beer">+ Add Beer</button>
        </div>
      `;
      return;
    }
    els.mainContent.innerHTML = `
      <div class="comp-card">
        <div class="entries-table-wrap">
          <table class="entries-table">
            <thead>
              <tr>
                <th>Beer</th>
                <th>BJCP Style</th>
                <th>Competitions</th>
                <th>Best Score</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((beer) => {
                  const batch = beer.batch_notes
                    ? `<div class="muted-small">${escapeHtml(beer.batch_notes.slice(0, 70))}${beer.batch_notes.length > 70 ? "…" : ""}</div>`
                    : "";
                  const comps = (beer.entries || []).length
                    ? `<div class="beer-comps">${beer.entries.map(renderBeerCompChip).join("")}</div>`
                    : `<span class="muted-small">Not entered yet</span>`;
                  const best = beer.best_score !== null && beer.best_score !== undefined
                    ? `${Number(beer.best_score).toFixed(1)} / 50`
                    : "—";
                  return `
                    <tr>
                      <td><div class="beer-name">${escapeHtml(beer.name)} <span class="badge badge-upcoming">${escapeHtml(beer.status || "Planned")}</span></div>${batch}</td>
                      <td>${escapeHtml(beer.bjcp_style) || '<span class="muted-small">—</span>'}</td>
                      <td>${comps}</td>
                      <td class="score-cell">${best}</td>
                      <td>
                        <div class="row-actions">
                          <button class="btn btn-ghost btn-sm" type="button" data-action="edit-beer" data-beer-id="${beer.id}">Edit / Enter</button>
                        </div>
                      </td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }


  // ---- Calendar view -------------------------------------------------------
  // Dates are handled as UTC midnight so local time zones and DST never shift a day.

  const CAL_MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  const CAL_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const CAL_TYPES = [
    { key: "prep", label: "Package/Bottle" },
    { key: "ship", label: "Target ship / drop-off" },
    { key: "deadline", label: "Shipping / drop-off deadline" },
    { key: "judging", label: "Judging" },
  ];

  function isoFromUtc(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function currentCalendarMonth() {
    if (/^\d{4}-\d{2}$/.test(state.calendarMonth)) return state.calendarMonth;
    const today = state.today || new Date().toISOString().slice(0, 10);
    return today.slice(0, 7);
  }

  function shiftCalendarMonth(delta) {
    const [y, m] = currentCalendarMonth().split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    state.calendarMonth = isoFromUtc(dt.getTime()).slice(0, 7);
    renderAll();
  }

  function calendarEventsFor(comp) {
    const dropoff = comp.delivery_method === "dropoff";
    const events = [
      { type: "prep", date: comp.prep_date, label: "Package/Bottle" },
      { type: "ship", date: comp.target_ship_date, label: dropoff ? "Drop off" : "Ship" },
      { type: "deadline", date: comp.shipping_deadline, label: dropoff ? "Drop-off deadline" : "Ship deadline" },
      { type: "judging", date: comp.judging_date, label: "Judging" },
    ];
    return events.filter((ev) => ev.date);
  }

  function renderCalendarView(compMap) {
    const entriesByComp = new Map();
    for (const entry of state.entries) {
      if (!entryMatchesFilters(entry, compMap)) continue;
      if (!entriesByComp.has(entry.competition_id)) entriesByComp.set(entry.competition_id, []);
      entriesByComp.get(entry.competition_id).push(entry);
    }
    const comps = state.competitions.filter((c) => compMatchesFilters(c, entriesByComp.get(c.id) || []));

    const typeOrder = Object.fromEntries(CAL_TYPES.map((t, i) => [t.key, i]));
    const byDate = new Map();
    for (const comp of comps) {
      for (const ev of calendarEventsFor(comp)) {
        if (!byDate.has(ev.date)) byDate.set(ev.date, []);
        byDate.get(ev.date).push({ ...ev, comp });
      }
    }
    for (const list of byDate.values()) {
      list.sort((a, b) => typeOrder[a.type] - typeOrder[b.type] || a.comp.name.localeCompare(b.comp.name));
    }

    const month = currentCalendarMonth();
    const [y, m] = month.split("-").map(Number);
    const firstMs = Date.UTC(y, m - 1, 1);
    const startMs = firstMs - new Date(firstMs).getUTCDay() * 86400000;
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const weeks = Math.ceil((new Date(firstMs).getUTCDay() + daysInMonth) / 7);
    const today = state.today;

    let monthEventCount = 0;
    const cells = [];
    for (let i = 0; i < weeks * 7; i += 1) {
      const iso = isoFromUtc(startMs + i * 86400000);
      const inMonth = iso.slice(0, 7) === month;
      const events = byDate.get(iso) || [];
      if (inMonth) monthEventCount += events.length;
      const classes = ["cal-day"];
      if (!inMonth) classes.push("cal-outside");
      if (iso === today) classes.push("cal-today");
      if (today && iso < today) classes.push("cal-past");
      const items = events
        .map(
          (ev) => `
            <button type="button" class="cal-event cal-${ev.type}" data-action="open-comp" data-comp-id="${ev.comp.id}"
              title="${escapeHtml(`${ev.label}: ${ev.comp.name} (${formatDate(ev.date)})`)}">
              <span class="cal-event-kind">${escapeHtml(ev.label)}</span>
              <span class="cal-event-name">${escapeHtml(ev.comp.name)}</span>
            </button>`
        )
        .join("");
      cells.push(`
        <div class="${classes.join(" ")}">
          <div class="cal-date"${iso === today ? ' aria-current="date"' : ""}>${Number(iso.slice(8, 10))}</div>
          ${items}
        </div>`);
    }

    const legend = CAL_TYPES.map(
      (t) => `<span class="cal-legend-item"><span class="cal-swatch cal-${t.key}"></span>${escapeHtml(t.label)}</span>`
    ).join("");
    const isCurrentMonth = today && today.slice(0, 7) === month;

    els.mainContent.innerHTML = `
      <section class="cal-wrap" aria-label="Competition calendar">
        <div class="cal-header">
          <div class="cal-nav">
            <button class="btn btn-ghost btn-sm" type="button" data-action="cal-prev" aria-label="Previous month">‹</button>
            <h2 class="cal-title">${CAL_MONTHS[m - 1]} ${y}</h2>
            <button class="btn btn-ghost btn-sm" type="button" data-action="cal-next" aria-label="Next month">›</button>
            ${isCurrentMonth ? "" : '<button class="btn btn-secondary btn-sm" type="button" data-action="cal-today">Today</button>'}
          </div>
          <div class="cal-legend">${legend}</div>
        </div>
        <div class="cal-grid">
          ${CAL_WEEKDAYS.map((d) => `<div class="cal-weekday">${d}</div>`).join("")}
          ${cells.join("")}
        </div>
        ${
          monthEventCount
            ? ""
            : `<p class="cal-empty muted-small">No competition dates in ${CAL_MONTHS[m - 1]}${comps.length ? "" : " (no competitions match your filters)"}.</p>`
        }
      </section>
    `;
  }

  function setView(view) {
    state.view = view;
    for (const [name, tab] of [
      ["competitions", els.tabCompetitions],
      ["calendar", els.tabCalendar],
      ["beers", els.tabBeers],
      ["entries", els.tabEntries],
    ]) {
      tab.classList.toggle("active", name === view);
      tab.setAttribute("aria-selected", String(name === view));
    }
    renderAll();
  }

  // Minimized competition cards, remembered in this browser between visits.
  const COLLAPSED_KEY = "hb_collapsed_comps";
  function loadCollapsedComps() {
    try {
      const ids = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "[]");
      return new Set(Array.isArray(ids) ? ids.map(Number) : []);
    } catch (err) {
      return new Set();
    }
  }
  const collapsedComps = loadCollapsedComps();
  function isCompCollapsed(id) {
    return collapsedComps.has(Number(id));
  }
  function setCompCollapsed(id, collapsed) {
    if (collapsed) collapsedComps.add(Number(id));
    else collapsedComps.delete(Number(id));
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsedComps]));
    } catch (err) {
      // Storage may be unavailable (private mode); the toggle still works for this visit.
    }
    const card = document.getElementById(`comp-${id}`);
    if (!card) return;
    card.classList.toggle("comp-card-collapsed", collapsed);
    const btn = card.querySelector("[data-action=\"toggle-comp\"]");
    if (btn) {
      btn.textContent = collapsed ? "+" : "\u2212";
      btn.title = collapsed ? "Maximize: show the beer entries" : "Minimize: hide the beer entries";
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    }
  }

  // After the Competitions view renders, scroll to the competition picked on the calendar.
  function focusPendingCompetition() {
    const id = state.focusCompId;
    state.focusCompId = null;
    if (id === null) return;
    const card = document.getElementById(`comp-${id}`);
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    card.classList.remove("comp-card-focus");
    void card.offsetWidth; // restart the highlight animation
    card.classList.add("comp-card-focus");
  }

  function renderAll() {
    renderSummary();
    renderReminders();

    const hasFilters = Boolean(
      state.filters.search || state.filters.compStatus || state.filters.entryStatus || state.filters.award
    );
    els.btnClearFilters.classList.toggle("hidden", !hasFilters);

    const compMap = new Map(state.competitions.map((c) => [c.id, c]));
    if (state.view === "competitions") {
      renderCompetitionsView(compMap);
      focusPendingCompetition();
    } else if (state.view === "calendar") {
      renderCalendarView(compMap);
    } else if (state.view === "beers") {
      renderBeersView();
    } else {
      renderEntriesView(compMap);
    }
  }

  function updateSchedulePreview() {
    const deadline = els.compShipDeadline.value;
    const prepDays = Number(els.compPrepDays.value || 0);
    const shipDays = Number(els.compShipDays.value || 0);
    if (!deadline) {
      els.compSchedulePreview.textContent = "Choose a shipping deadline to preview package & ship dates.";
      return;
    }
    const [y, m, d] = deadline.split("-").map(Number);
    const baseMs = Date.UTC(y, m - 1, d);
    const prepIso = new Date(baseMs - prepDays * 86400000).toISOString().slice(0, 10);
    const shipIso = new Date(baseMs - shipDays * 86400000).toISOString().slice(0, 10);
    els.compSchedulePreview.innerHTML = `
      <span><strong>Package/Bottle Date:</strong> ${escapeHtml(formatDate(prepIso))}</span>
      <span><strong>Target Ship Date:</strong> ${escapeHtml(formatDate(shipIso))}</span>
      <span><strong>Deadline:</strong> ${escapeHtml(formatDate(deadline))}</span>
    `;
  }

  function openCompetitionModal(comp = null) {
    els.compForm.reset();
    state.importRequestId += 1; // ignore any import still in flight
    state.importedDeadlines = null;
    els.btnImportComp.disabled = false;
    els.compImportStatus.textContent = "";
    els.compImportStatus.classList.remove("error");
    els.compImportBox.classList.toggle("hidden", Boolean(comp));
    if (comp) {
      els.compModalTitle.textContent = "Edit Competition";
      els.compId.value = String(comp.id);
      els.compName.value = comp.name;
      els.compOrganizer.value = comp.organizer || "";
      els.compLocation.value = comp.location || "";
      els.compWebsite.value = comp.website_url || "";
      els.compShipDeadline.value = comp.shipping_deadline;
      els.compJudgingDate.value = comp.judging_date || "";
      els.compPrepDays.value = String(comp.prep_lead_days);
      els.compShipDays.value = String(comp.ship_lead_days);
      els.compDeliveryMethod.value = comp.delivery_method || "mail";
      els.compManualStatus.value = comp.manual_status || "auto";
      els.compNotes.value = comp.notes || "";
    } else {
      els.compModalTitle.textContent = "Add Competition";
      els.compId.value = "";
      els.compPrepDays.value = "28";
      els.compShipDays.value = "5";
      els.compDeliveryMethod.value = "mail";
      els.compManualStatus.value = "auto";
    }
    updateSchedulePreview();
    openModal(els.compModal);
  }

  async function importCompetition() {
    let url = els.compImportUrl.value.trim();
    if (!url || els.btnImportComp.disabled) return;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;

    const requestId = ++state.importRequestId;
    els.btnImportComp.disabled = true;
    els.compImportStatus.classList.remove("error");
    els.compImportStatus.textContent = "Reading competition page...";
    try {
      const data = await apiRequest("/api/competitions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (requestId !== state.importRequestId) return;

      const fields = [
        [els.compName, data.name],
        [els.compOrganizer, data.organizer],
        [els.compLocation, data.location],
        [els.compWebsite, data.website_url],
        [els.compShipDeadline, data.shipping_deadline],
        [els.compJudgingDate, data.judging_date],
        [els.compDeliveryMethod, data.delivery_method],
        [els.compNotes, data.notes],
      ];
      for (const [el, value] of fields) {
        if (value) el.value = value;
      }
      state.importedDeadlines = { mail: data.mail_deadline, dropoff: data.dropoff_deadline };
      updateSchedulePreview();

      const missing = [];
      if (!data.name) missing.push("name");
      if (!data.shipping_deadline) missing.push("deadline");
      if (!data.judging_date) missing.push("judging date");
      els.compImportStatus.textContent = missing.length
        ? `Imported, but couldn't find: ${missing.join(", ")}. Check the details before saving.`
        : "Imported. Check the details before saving.";
    } catch (err) {
      if (requestId !== state.importRequestId) return;
      els.compImportStatus.classList.add("error");
      els.compImportStatus.textContent = err.message;
    } finally {
      if (requestId === state.importRequestId) els.btnImportComp.disabled = false;
    }
  }

  // After an import, follow the delivery method unless the deadline was edited by hand.
  function syncImportedDeadline() {
    const deadlines = state.importedDeadlines;
    if (!deadlines) return;
    const method = els.compDeliveryMethod.value;
    const other = method === "mail" ? "dropoff" : "mail";
    if (deadlines[method] && els.compShipDeadline.value === deadlines[other]) {
      els.compShipDeadline.value = deadlines[method];
      updateSchedulePreview();
    }
  }

  function renderModalExistingSheets() {
    if (!state.editingEntrySheets.length) {
      els.entryExistingSheets.innerHTML = `<span class="muted-small">No score sheets attached yet.</span>`;
      return;
    }
    els.entryExistingSheets.innerHTML = state.editingEntrySheets
      .map(
        (s) => `
        <div class="sheet-row">
          <span>📄 ${escapeHtml(s.original_filename)} <span class="muted-small">(${formatBytes(s.size_bytes)})</span></span>
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="preview-sheet" data-sheet-id="${s.id}">View</button>
            <a class="btn btn-ghost btn-sm" href="${escapeHtml(s.download_url)}" download>Download</a>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-sheet" data-sheet-id="${s.id}">Delete</button>
          </div>
        </div>`
      )
      .join("");
  }

  function compLabel(c) {
    return `${escapeHtml(c.name)} (${escapeHtml(formatDate(c.shipping_deadline))})`;
  }

  function fillEntryBeerFields() {
    const value = els.entryBeer.value;
    const beer = state.beers.find((b) => String(b.id) === value);
    if (beer) {
      els.entryBeerName.value = beer.name;
      els.entryStyle.value = beer.bjcp_style || "";
      els.entryBatchNotes.value = beer.batch_notes || "";
      els.entryBeerStatus.value = beer.status || "Planned";
      const others = (beer.entries || []).filter((e) => String(e.entry_id) !== els.entryId.value).length;
      els.entryBeerHint.textContent = others
        ? `Name, style, beer status and batch notes belong to the beer. Changing them here changes them in its ${others} other competition${others === 1 ? "" : "s"} too.`
        : "Name, style, beer status and batch notes belong to the beer and follow it into any competition.";
    } else if (value === "new") {
      els.entryBeerName.value = "";
      els.entryStyle.value = "";
      els.entryBatchNotes.value = "";
      els.entryBeerStatus.value = "Planned";
      els.entryBeerHint.textContent = "A new beer is saved, so you can enter it in other competitions later.";
    }
  }

  function openEntryModal(entry = null, defaultCompId = null) {
    if (!state.competitions.length) {
      showToast("Add a competition first before creating an entry.", true);
      openCompetitionModal();
      return;
    }
    els.entryForm.reset();
    els.entrySheetFiles.value = "";
    els.entryCompetition.innerHTML = state.competitions
      .map(
        (c) =>
          `<option value="${c.id}">${escapeHtml(c.name)} (${escapeHtml(formatDate(c.shipping_deadline))})</option>`
      )
      .join("");
    els.entryBeer.innerHTML =
      `<option value="new">+ New beer</option>` +
      state.beers
        .map((b) => `<option value="${b.id}">${escapeHtml(b.name)}${b.bjcp_style ? ` (${escapeHtml(b.bjcp_style)})` : ""}</option>`)
        .join("");

    if (entry) {
      els.entryModalTitle.textContent = "Edit Beer Entry";
      els.entryBeer.value = entry.beer_id ? String(entry.beer_id) : "new";
      els.entryId.value = String(entry.id);
      els.entryCompetition.value = String(entry.competition_id);
      els.entryBeerName.value = entry.beer_name;
      els.entryStyle.value = entry.bjcp_style || "";
      const shippedOrJudged = entry.entry_status === "Shipped" || entry.entry_status === "Judged";
      els.entryCompStatus.value = shippedOrJudged ? entry.entry_status : "";
      els.entryBeerStatus.value = shippedOrJudged ? "Packaged" : entry.entry_status || "Planned";
      els.entryScore.value = entry.score !== null && entry.score !== undefined ? String(entry.score) : "";
      els.entryAward.value = entry.award || "None";
      els.entryBatchNotes.value = entry.batch_notes || "";
      els.entryJudgeNotes.value = entry.judge_notes || "";
      state.editingEntrySheets = [...(entry.score_sheets || [])];
    } else {
      els.entryModalTitle.textContent = "Add Beer Entry";
      els.entryId.value = "";
      if (defaultCompId) els.entryCompetition.value = String(defaultCompId);
      els.entryBeer.value = "new";
      els.entryBeerStatus.value = "Planned";
      els.entryCompStatus.value = "";
      els.entryAward.value = "None";
      state.editingEntrySheets = [];
    }
    fillEntryBeerFields();
    renderModalExistingSheets();
    openModal(els.entryModal);
  }

  function openBeerModal(beer = null, preselectCompId = null) {
    els.beerForm.reset();
    const enteredIn = new Set((beer ? beer.entries || [] : []).map((e) => e.competition_id));
    els.beerId.value = beer ? String(beer.id) : "";
    els.beerModalTitle.textContent = beer ? "Edit Beer" : "Add Beer";
    if (beer) {
      els.beerName.value = beer.name;
      els.beerStyle.value = beer.bjcp_style || "";
      els.beerBatchNotes.value = beer.batch_notes || "";
      els.beerStatus.value = beer.status || "Planned";
    } else {
      els.beerStatus.value = "Planned";
    }
    els.beerCompChecks.innerHTML = state.competitions.length
      ? state.competitions
          .map((c) => {
            const entered = enteredIn.has(c.id);
            const checked = entered || c.id === preselectCompId;
            return `
              <label class="${entered ? "is-disabled" : ""}">
                <input type="checkbox" value="${c.id}" ${checked ? "checked" : ""} ${entered ? "disabled" : ""} />
                <span>${compLabel(c)}${entered ? ' <span class="muted-small">· entered</span>' : ""}</span>
              </label>`;
          })
          .join("")
      : `<span class="muted-small">No competitions yet. You can enter this beer later.</span>`;
    const entryCount = beer ? (beer.entries || []).length : 0;
    els.beerEditHint.textContent = beer && entryCount
      ? `Changes to the name, style, status and notes show in all ${entryCount} competition${entryCount === 1 ? "" : "s"} it's entered in. To take it out of one, delete that entry.`
      : "";
    els.beerDeleteBtn.classList.toggle("hidden", !beer);
    els.beerDeleteBtn.disabled = Boolean(entryCount);
    els.beerDeleteBtn.title = entryCount ? "Remove it from its competitions first" : "";
    openModal(els.beerModal);
  }

  // "Select all" ticks every beer not yet in the competition; once all are ticked it clears them.
  function addBeersOpenBoxes() {
    return [...els.addBeersChecks.querySelectorAll("input:not(:disabled)")];
  }

  function syncAddBeersAllBtn() {
    const boxes = addBeersOpenBoxes();
    els.addBeersAllBtn.classList.toggle("hidden", boxes.length === 0);
    els.addBeersAllBtn.textContent = boxes.length && boxes.every((b) => b.checked) ? "Clear all" : "Select all beers";
  }

  function openAddBeersModal(compId) {
    const comp = state.competitions.find((c) => c.id === compId);
    if (!comp) return;
    els.addBeersCompId.value = String(compId);
    els.addBeersModalTitle.textContent = `Add Beers to ${comp.name}`;
    els.addBeersChecks.innerHTML = state.beers.length
      ? state.beers
          .map((b) => {
            const entered = (b.entries || []).some((e) => e.competition_id === compId);
            return `
              <label class="${entered ? "is-disabled" : ""}">
                <input type="checkbox" value="${b.id}" ${entered ? "checked disabled" : ""} />
                <span><strong>${escapeHtml(b.name)}</strong>${b.bjcp_style ? ` <span class="muted-small">${escapeHtml(b.bjcp_style)}</span>` : ""}${entered ? ' <span class="muted-small">· entered</span>' : ""}</span>
              </label>`;
          })
          .join("")
      : `<span class="muted-small">No saved beers yet. Add one with + New beer.</span>`;
    syncAddBeersAllBtn();
    openModal(els.addBeersModal);
  }

  async function uploadFilesToEntry(entryId, fileList) {
    if (!fileList || !fileList.length) return;
    const formData = new FormData();
    for (const file of fileList) {
      formData.append("files", file);
    }
    return apiRequest(`/api/entries/${entryId}/score-sheets`, {
      method: "POST",
      body: formData,
    });
  }

  function findSheetById(sheetId) {
    for (const entry of state.entries) {
      for (const sheet of entry.score_sheets || []) {
        if (Number(sheet.id) === Number(sheetId)) return sheet;
      }
    }
    return null;
  }

  function openPreviewModal(sheetId) {
    const sheet = findSheetById(sheetId);
    if (!sheet) return;
    state.previewSheetId = sheet.id;
    els.previewModalTitle.textContent = sheet.original_filename;
    els.previewModalMeta.textContent = `${sheet.mime_type} · ${formatBytes(sheet.size_bytes)}`;
    els.previewDownloadLink.href = sheet.download_url;
    els.previewBody.innerHTML = "";

    if (sheet.mime_type === "application/pdf") {
      const iframe = document.createElement("iframe");
      iframe.src = sheet.view_url;
      iframe.title = sheet.original_filename;
      els.previewBody.appendChild(iframe);
    } else {
      const img = document.createElement("img");
      img.src = sheet.view_url;
      img.alt = sheet.original_filename;
      els.previewBody.appendChild(img);
    }
    openModal(els.previewModal);
  }

  async function handleDeleteSheet(sheetId) {
    if (!window.confirm("Delete this score sheet permanently?")) return;
    await apiRequest(`/api/score-sheets/${sheetId}`, { method: "DELETE" });
    state.editingEntrySheets = state.editingEntrySheets.filter((s) => Number(s.id) !== Number(sheetId));
    renderModalExistingSheets();
    if (Number(state.previewSheetId) === Number(sheetId)) {
      closeModal(els.previewModal);
    }
    await loadDashboard();
    showToast("Score sheet deleted.");
  }

  function bindEvents() {
    // Theme init & toggle
    const savedTheme = localStorage.getItem("hb_theme") || "dark";
    if (savedTheme === "light") document.documentElement.setAttribute("data-theme", "light");
    document.getElementById("btnTheme").addEventListener("click", () => {
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      if (isLight) {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("hb_theme", "dark");
      } else {
        document.documentElement.setAttribute("data-theme", "light");
        localStorage.setItem("hb_theme", "light");
      }
    });

    document.getElementById("btnAddCompetition").addEventListener("click", () => openCompetitionModal());
    els.btnImportComp.addEventListener("click", importCompetition);
    els.compImportUrl.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault(); // Enter imports instead of submitting the form
      importCompetition();
    });
    els.compDeliveryMethod.addEventListener("change", syncImportedDeadline);
    document.getElementById("btnAddBeer").addEventListener("click", () => openBeerModal());
    els.entryBeer.addEventListener("change", fillEntryBeerFields);
    els.addBeersAllBtn.addEventListener("click", () => {
      const boxes = addBeersOpenBoxes();
      const check = !boxes.every((b) => b.checked);
      for (const box of boxes) box.checked = check;
      syncAddBeersAllBtn();
    });
    els.addBeersChecks.addEventListener("change", syncAddBeersAllBtn);
    els.addBeersNewBtn.addEventListener("click", () => {
      const compId = Number(els.addBeersCompId.value);
      closeModal(els.addBeersModal);
      openBeerModal(null, compId);
    });

    els.beerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.beerForm, saveBeerForm);
    });

    async function saveBeerForm() {
      const id = els.beerId.value;
      const compIds = [...els.beerCompChecks.querySelectorAll("input:checked:not(:disabled)")].map((i) =>
        Number(i.value)
      );
      const payload = {
        name: els.beerName.value,
        bjcp_style: els.beerStyle.value,
        batch_notes: els.beerBatchNotes.value,
        status: els.beerStatus.value,
      };
      try {
        if (id) {
          await apiRequest(`/api/beers/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          for (const compId of compIds) {
            await apiRequest(`/api/competitions/${compId}/entries`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ beer_ids: [Number(id)] }),
            });
          }
        } else {
          const beer = await apiRequest("/api/beers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, competition_ids: compIds }),
          });
          // Saved: a retry after an error must update this beer, not add a second one.
          els.beerId.value = String(beer.id);
        }
        closeModal(els.beerModal);
        await loadDashboard();
        const added = compIds.length ? ` and entered in ${compIds.length} competition${compIds.length === 1 ? "" : "s"}` : "";
        showToast(`${id ? "Beer updated" : "Beer added"}${added}.`);
      } catch (err) {
        await loadDashboard().catch(() => {});
        showToast(err.message, true);
      }
    }

    els.beerDeleteBtn.addEventListener("click", async () => {
      const id = els.beerId.value;
      if (!id || !window.confirm("Delete this beer?")) return;
      try {
        await apiRequest(`/api/beers/${id}`, { method: "DELETE" });
        closeModal(els.beerModal);
        await loadDashboard();
        showToast("Beer deleted.");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    els.addBeersForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.addBeersForm, async () => {
        const compId = els.addBeersCompId.value;
        const beerIds = [...els.addBeersChecks.querySelectorAll("input:checked:not(:disabled)")].map((i) =>
          Number(i.value)
        );
        if (!beerIds.length) {
          closeModal(els.addBeersModal);
          return;
        }
        try {
          const res = await apiRequest(`/api/competitions/${compId}/entries`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ beer_ids: beerIds }),
          });
          closeModal(els.addBeersModal);
          await loadDashboard();
          const n = res.added_entry_ids.length;
          showToast(`Added ${n} beer${n === 1 ? "" : "s"}.`);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
    document.getElementById("btnBackup").addEventListener("click", () => openModal(els.backupModal));

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeModal(document.getElementById(btn.getAttribute("data-close-modal")));
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    els.tabCompetitions.addEventListener("click", () => setView("competitions"));
    els.tabCalendar.addEventListener("click", () => setView("calendar"));
    els.tabBeers.addEventListener("click", () => setView("beers"));
    els.tabEntries.addEventListener("click", () => setView("entries"));

    els.filterSearch.addEventListener("input", (e) => {
      state.filters.search = e.target.value.trim();
      renderAll();
    });
    els.filterCompStatus.addEventListener("change", (e) => {
      state.filters.compStatus = e.target.value;
      renderAll();
    });
    els.filterEntryStatus.addEventListener("change", (e) => {
      state.filters.entryStatus = e.target.value;
      renderAll();
    });
    els.filterAward.addEventListener("change", (e) => {
      state.filters.award = e.target.value;
      renderAll();
    });
    els.sortBy.addEventListener("change", (e) => {
      state.filters.sortBy = e.target.value;
      renderAll();
    });
    els.btnClearFilters.addEventListener("click", () => {
      state.filters.search = "";
      state.filters.compStatus = "";
      state.filters.entryStatus = "";
      state.filters.award = "";
      els.filterSearch.value = "";
      els.filterCompStatus.value = "";
      els.filterEntryStatus.value = "";
      els.filterAward.value = "";
      renderAll();
    });

    els.reminderBanner.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-filter-status]");
      if (!chip) return;
      state.filters.compStatus = chip.getAttribute("data-filter-status");
      els.filterCompStatus.value = state.filters.compStatus;
      setView("competitions");
    });

    [els.compShipDeadline, els.compPrepDays, els.compShipDays].forEach((input) => {
      input.addEventListener("input", updateSchedulePreview);
    });

    els.compForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.compForm, saveCompetitionForm);
    });

    async function saveCompetitionForm() {
      const id = els.compId.value;
      const payload = {
        name: els.compName.value,
        organizer: els.compOrganizer.value,
        location: els.compLocation.value,
        website_url: els.compWebsite.value,
        shipping_deadline: els.compShipDeadline.value,
        judging_date: els.compJudgingDate.value,
        prep_lead_days: Number(els.compPrepDays.value),
        ship_lead_days: Number(els.compShipDays.value),
        delivery_method: els.compDeliveryMethod.value,
        manual_status: els.compManualStatus.value,
        notes: els.compNotes.value,
      };
      try {
        if (id) {
          await apiRequest(`/api/competitions/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          showToast("Competition updated.");
        } else {
          await apiRequest("/api/competitions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          showToast("Competition added.");
        }
        closeModal(els.compModal);
        await loadDashboard();
      } catch (err) {
        showToast(err.message, true);
      }
    }

    els.entryForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFormOnce(els.entryForm, saveEntryForm);
    });

    async function saveEntryForm() {
      const id = els.entryId.value;
      const beerChoice = els.entryBeer.value;
      const payload = {
        competition_id: Number(els.entryCompetition.value),
        beer_name: els.entryBeerName.value,
        bjcp_style: els.entryStyle.value,
        beer_status: els.entryBeerStatus.value,
        entry_status: els.entryCompStatus.value || els.entryBeerStatus.value,
        score: els.entryScore.value === "" ? null : Number(els.entryScore.value),
        award: els.entryAward.value,
        batch_notes: els.entryBatchNotes.value,
        judge_notes: els.entryJudgeNotes.value,
      };
      try {
        if (beerChoice !== "new") {
          payload.beer_id = Number(beerChoice);
          const beer = state.beers.find((b) => b.id === payload.beer_id);
          const fields = {
            name: els.entryBeerName.value.trim(),
            bjcp_style: els.entryStyle.value.trim(),
            batch_notes: els.entryBatchNotes.value.trim(),
          };
          if (
            beer &&
            (beer.name !== fields.name ||
              beer.bjcp_style !== fields.bjcp_style ||
              beer.batch_notes !== fields.batch_notes)
          ) {
            await apiRequest(`/api/beers/${beer.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(fields),
            });
            Object.assign(beer, fields);
          }
        }
        let savedEntry;
        if (id) {
          savedEntry = await apiRequest(`/api/entries/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        } else {
          savedEntry = await apiRequest("/api/entries", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        }
        // The entry now exists, so a retry after a failed upload must update it
        // rather than create a second copy.
        els.entryId.value = String(savedEntry.id);
        els.entryModalTitle.textContent = "Edit Beer Entry";
        if (beerChoice === "new" && savedEntry.beer_id) {
          const opt = document.createElement("option");
          opt.value = String(savedEntry.beer_id);
          opt.textContent = savedEntry.beer_name;
          els.entryBeer.appendChild(opt);
          els.entryBeer.value = opt.value;
        }
        if (els.entrySheetFiles.files.length) {
          try {
            await uploadFilesToEntry(savedEntry.id, els.entrySheetFiles.files);
          } catch (err) {
            await loadDashboard().catch(() => {});
            showToast(`Entry saved, but the score sheet upload failed: ${err.message}`, true);
            return;
          }
        }
        closeModal(els.entryModal);
        await loadDashboard();
        showToast(id ? "Entry updated." : "Entry added.");
      } catch (err) {
        showToast(err.message, true);
      }
    }

    els.entryExistingSheets.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const sheetId = btn.getAttribute("data-sheet-id");
      if (action === "preview-sheet") openPreviewModal(sheetId);
      if (action === "delete-sheet") {
        try {
          await handleDeleteSheet(sheetId);
        } catch (err) {
          showToast(err.message, true);
        }
      }
    });

    els.previewDeleteBtn.addEventListener("click", async () => {
      if (!state.previewSheetId) return;
      try {
        await handleDeleteSheet(state.previewSheetId);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    els.quickSheetInput.addEventListener("change", async () => {
      const entryId = state.quickUploadEntryId;
      const files = els.quickSheetInput.files;
      if (!entryId || !files || !files.length) return;
      try {
        await uploadFilesToEntry(entryId, files);
        await loadDashboard();
        showToast("Score sheet uploaded.");
      } catch (err) {
        showToast(err.message, true);
      } finally {
        els.quickSheetInput.value = "";
        state.quickUploadEntryId = null;
      }
    });

    els.mainContent.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const compId = Number(btn.getAttribute("data-comp-id"));
      const entryId = Number(btn.getAttribute("data-entry-id"));
      const sheetId = Number(btn.getAttribute("data-sheet-id"));

      try {
        if (action === "cal-prev") {
          shiftCalendarMonth(-1);
        } else if (action === "cal-next") {
          shiftCalendarMonth(1);
        } else if (action === "cal-today") {
          state.calendarMonth = "";
          renderAll();
        } else if (action === "toggle-comp") {
          setCompCollapsed(compId, !isCompCollapsed(compId));
        } else if (action === "open-comp") {
          state.focusCompId = compId;
          setView("competitions");
        } else if (action === "edit-comp") {
          const comp = state.competitions.find((c) => c.id === compId);
          if (comp) openCompetitionModal(comp);
        } else if (action === "delete-comp") {
          if (!window.confirm("Delete this competition with its entries, scores and score sheets? Your beers stay saved.")) return;
          await apiRequest(`/api/competitions/${compId}`, { method: "DELETE" });
          await loadDashboard();
          showToast("Competition deleted.");
        } else if (action === "set-comp-status") {
          const status = btn.getAttribute("data-status");
          await apiRequest(`/api/competitions/${compId}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ manual_status: status }),
          });
          await loadDashboard();
          showToast("Competition status updated.");
        } else if (action === "add-entry-for-comp") {
          openEntryModal(null, compId);
        } else if (action === "remove-all-entries") {
          const comp = state.competitions.find((c) => c.id === compId);
          const compEntries = state.entries.filter((en) => en.competition_id === compId);
          if (!comp || !compEntries.length) return;
          const n = compEntries.length;
          const sheets = compEntries.reduce((sum, en) => sum + (en.score_sheets || []).length, 0);
          const sheetText = sheets ? `, and ${sheets} score sheet${sheets === 1 ? "" : "s"}` : "";
          const ok = window.confirm(
            `Remove all ${n} beer${n === 1 ? "" : "s"} from ${comp.name}?\n\n` +
              `Their status, scores, awards, judge notes${sheetText} for this competition are deleted. ` +
              "The beers stay saved."
          );
          if (!ok) return;
          const res = await apiRequest(`/api/competitions/${compId}/entries`, { method: "DELETE" });
          await loadDashboard();
          showToast(`Removed ${res.removed_entries} beer${res.removed_entries === 1 ? "" : "s"} from ${comp.name}.`);
        } else if (action === "add-beers-for-comp") {
          openAddBeersModal(compId);
        } else if (action === "add-beer") {
          openBeerModal();
        } else if (action === "edit-beer") {
          const beerId = Number(btn.getAttribute("data-beer-id"));
          const beer = state.beers.find((b) => b.id === beerId);
          if (beer) openBeerModal(beer);
        } else if (action === "edit-entry") {
          const entry = state.entries.find((en) => en.id === entryId);
          if (entry) openEntryModal(entry);
        } else if (action === "delete-entry") {
          if (!window.confirm("Remove this beer from the competition? Its status, score, notes and score sheets for this competition are deleted. The beer stays saved.")) return;
          await apiRequest(`/api/entries/${entryId}`, { method: "DELETE" });
          await loadDashboard();
          showToast("Entry deleted.");
        } else if (action === "quick-upload") {
          state.quickUploadEntryId = entryId;
          els.quickSheetInput.click();
        } else if (action === "preview-sheet") {
          openPreviewModal(sheetId);
        } else if (action === "delete-sheet") {
          await handleDeleteSheet(sheetId);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  bindEvents();
  loadDashboard().catch((err) => showToast(err.message, true));
})();
