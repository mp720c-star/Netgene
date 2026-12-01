/* Ignition & Electrical interactive pinout / rewiring workbench.
 * Logic ported from OneDrive CDI_Genius_App/web/app.js (SHA-256
 * b01eee6cd36be89a57eec5888a0aead379379c2e21a636efff8c249838da5a2c).
 * Reads window.CDI_PINOUT_DB only. No electrical values invented.
 */
(function (root) {
  function pinoutDB() {
    const db = root.CDI_PINOUT_DB || {};
    return db.profiles || {};
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function profileOptionLabel(profile) {
    const name = profile.name || "";
    if (profile.provenance === "unverified" && !/\[unverified/i.test(name)) return name + " [unverified]";
    if (profile.provenance === "verified" && !/\[verified/i.test(name)) return name + " [verified]";
    if ((profile.category === "Simulated Generic Profiles" || /^SIMULATED:/i.test(name)) && !/\[simulated/i.test(name)) {
      return name + " [simulated]";
    }
    return name;
  }

  function provenanceLabel(level, profile) {
    if (profile && (profile.category === "Simulated Generic Profiles" || /^SIMULATED:/i.test(profile.name || ""))) {
      return "Simulated / demo";
    }
    if (level === "verified") return "Verified source";
    if (level === "reference") return "Reference / generic";
    return "Unverified pinout";
  }

  function actionClass(action) {
    if (/CRITICAL/i.test(action)) return "iw-action-critical";
    if (/RE-ROUTE/i.test(action)) return "iw-action-reroute";
    if (/Insulate|CAP/i.test(action)) return "iw-action-cap";
    if (/Optional/i.test(action)) return "iw-action-optional";
    if (/Leave Target|N\/A/i.test(action)) return "iw-action-na";
    return "iw-action-match";
  }

  function mount(container, options) {
    if (!container) return null;
    const opts = options || {};
    const db = pinoutDB();
    const keys = Object.keys(db);
    if (!keys.length) {
      container.innerHTML = '<div class="notice">Ignition pinout database failed to load.</div>';
      return null;
    }

    const state = {
      mode: "IDENTIFICATION",
      currentProfile: opts.initialKey && db[opts.initialKey] ? opts.initialKey : (db.CHINESE_GY6_DC ? "CHINESE_GY6_DC" : keys[0]),
      sourceKey: opts.sourceKey && db[opts.sourceKey] ? opts.sourceKey : (db.POLARIS_INDY500_AC ? "POLARIS_INDY500_AC" : keys[0]),
      targetKey: opts.targetKey && db[opts.targetKey] ? opts.targetKey : (db.CHINESE_GY6_DC ? "CHINESE_GY6_DC" : keys[Math.min(1, keys.length - 1)]),
      checkedCount: 0
    };

    container.classList.add("ignition-workbench");
    container.innerHTML = `
      <div class="iw-modes" role="tablist" aria-label="Ignition workbench modes">
        <button type="button" class="iw-mode-btn is-active" data-mode="IDENTIFICATION">Identification</button>
        <button type="button" class="iw-mode-btn" data-mode="PROJECT">Rewiring projects</button>
      </div>

      <div class="iw-panel" data-panel="IDENTIFICATION">
        <div class="iw-hero">
          <p class="small">Step 1</p>
          <h3>Select ignition / CDI profile</h3>
          <p>Motorcycle, ATV, dirt bike, sled, and generic AC/DC profiles from the recovered database. Citations stay attached.</p>
          <div style="margin-top:0.85rem">
            <label for="iw-profile-selector">Vehicle / model</label>
            <select id="iw-profile-selector" class="iw-select"></select>
          </div>
        </div>
        <div class="iw-grid-2">
          <div class="iw-card">
            <div class="iw-card-head">
              <span>Connector visualization</span>
              <span id="iw-system-badge" class="iw-badge dc">DC System</span>
            </div>
            <div class="iw-card-body" style="display:flex;flex-direction:column;align-items:center;gap:1rem">
              <p id="iw-multi-connector-label" class="small" hidden>Dual connector system</p>
              <div id="iw-connector-grid-1" class="connector-grid"></div>
              <div id="iw-connector-grid-2" class="connector-grid-small" hidden></div>
              <div class="small" style="color:#9ca3af">Tap an active pin for role, colors, and voltage notes from the cited source.</div>
            </div>
          </div>
          <div class="iw-card">
            <div class="iw-card-head"><span>Pin definition &amp; specs</span></div>
            <div class="iw-card-body">
              <div class="iw-pin-title">
                <div id="iw-detail-pin-num" class="iw-pin-num">?</div>
                <div>
                  <h4 id="iw-detail-func" style="margin:0;font-size:1.25rem">Select a pin</h4>
                  <p id="iw-detail-role" class="small" style="margin:0.2rem 0 0;color:#2563eb;font-weight:700;text-transform:uppercase">To view details</p>
                </div>
              </div>
              <div id="iw-detail-provenance" class="iw-provenance" hidden>
                <strong id="iw-detail-provenance-label"></strong>
                <div id="iw-detail-provenance-text"></div>
              </div>
              <div class="iw-desc">
                <span class="small" style="font-weight:700;color:#60a5fa;text-transform:uppercase">Function description</span>
                <p id="iw-detail-desc" style="margin:0.35rem 0 0">Select a profile, then tap a pin.</p>
              </div>
              <div class="iw-spec-row">
                <div class="iw-spec"><span>Voltage</span><p id="iw-detail-volt" style="margin:0.25rem 0 0;font-family:ui-monospace,monospace;font-weight:700">--</p></div>
                <div class="iw-spec"><span>Wire colors</span><div id="iw-detail-colors"></div></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="iw-panel" data-panel="PROJECT" hidden>
        <div class="iw-hero project">
          <p class="small">Workbench mode</p>
          <h3>Custom conversion mapping</h3>
          <p>Generate a wiring map from a source unit you are removing to a target unit you are installing. AC/DC mismatches are flagged.</p>
          <div class="iw-grid-2" style="margin-top:0.85rem">
            <div>
              <label for="iw-source-selector" style="color:#fca5a5">Source CDI (removing)</label>
              <select id="iw-source-selector" class="iw-select"></select>
            </div>
            <div>
              <label for="iw-target-selector" style="color:#6ee7b7">Target CDI (installing)</label>
              <select id="iw-target-selector" class="iw-select"></select>
            </div>
          </div>
        </div>
        <div class="iw-grid-2 iw-grid-3">
          <div class="iw-card">
            <div class="iw-card-head">
              <div>
                <div style="color:#111827;text-transform:none;letter-spacing:0;font-size:0.95rem">Wiring matrix</div>
                <div class="small" style="text-transform:none;letter-spacing:0;font-weight:500;margin-top:0.2rem">
                  <span id="iw-source-name" style="color:#dc2626;font-weight:700">Source</span>
                  →
                  <span id="iw-target-name" style="color:#059669;font-weight:700">Target</span>
                </div>
              </div>
              <span id="iw-system-mismatch-note" class="iw-mismatch">System mismatch (AC/DC)</span>
            </div>
            <div id="iw-rewire-provenance" class="iw-provenance unverified" style="border-radius:0;margin:0;border-left:0;border-right:0">
              <p style="margin:0"><strong>Source data:</strong> <span id="iw-rewire-source-badge">Unverified</span> — <span id="iw-rewire-source-text">Select units.</span></p>
              <p style="margin:0.35rem 0 0"><strong>Target data:</strong> <span id="iw-rewire-target-badge">Unverified</span> — <span id="iw-rewire-target-text">Select units.</span></p>
            </div>
            <div class="iw-table-wrap">
              <table class="iw-matrix">
                <thead><tr><th>Function</th><th>Source wire</th><th>Target pin</th><th>Action</th></tr></thead>
                <tbody id="iw-wiring-table-body"><tr><td colspan="4">Select source and target above.</td></tr></tbody>
              </table>
            </div>
          </div>
          <div class="iw-card">
            <div class="iw-card-head">
              <span style="color:#111827;text-transform:none;letter-spacing:0;font-size:0.95rem">Checklist</span>
              <span id="iw-progress-text" class="small">0%</span>
            </div>
            <div class="iw-card-body">
              <div class="iw-progress"><span id="iw-progress-bar"></span></div>
              <div id="iw-checklist-container" class="iw-checklist"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="iw-safety">
        <div class="iw-card"><div class="iw-card-body"><strong>Power source safety</strong><br>Do not feed an AC stator output into a DC CDI input. Confirm system type on both profiles before splicing.</div></div>
        <div class="iw-card"><div class="iw-card-body"><strong>Timing / kill / ground</strong><br>Reversed pulser polarity can fire out of phase. Confirm ground-to-kill vs open-to-kill. Use a dedicated frame/engine ground.</div></div>
      </div>
      <p class="small mt-8">Recovered interactive diagrams use the original connector-grid pin layouts and conversion mapping. Simulated and unverified profiles stay labeled and are not repair authority. Confirm against a primary service manual before work.</p>
    `;

    function fillSelector(selectEl, selected) {
      selectEl.innerHTML = "";
      const groups = {
        "Core / Generic Reference": [],
        "Simulated Generic Profiles": [],
        "Dirt Bikes / Dual-Sport": [],
        "ATVs / 4-Wheelers": [],
        "3-Wheelers / ATCs": [],
        "Snowmobiles / Sleds": [],
        "Motorcycles / Bikes": []
      };
      Object.keys(db).forEach((key) => {
        const profile = db[key];
        const cat = profile.category || "Other / Ungrouped";
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(key);
      });
      Object.keys(groups).forEach((groupName) => {
        if (!groups[groupName].length) return;
        const optgroup = document.createElement("optgroup");
        optgroup.label = groupName;
        groups[groupName]
          .sort((a, b) => String(db[a].name || a).localeCompare(String(db[b].name || b)))
          .forEach((key) => {
            const option = document.createElement("option");
            option.value = key;
            option.textContent = profileOptionLabel(db[key]);
            optgroup.appendChild(option);
          });
        selectEl.appendChild(optgroup);
      });
      selectEl.value = selected;
    }

    function showDetails(slot) {
      container.querySelector("#iw-detail-pin-num").textContent = String(slot.pin).replace("C1-", "").replace("C2-", "");
      container.querySelector("#iw-detail-func").textContent = slot.label;
      container.querySelector("#iw-detail-role").textContent = slot.role;
      container.querySelector("#iw-detail-desc").textContent = slot.desc;
      container.querySelector("#iw-detail-volt").textContent = slot.volt;
      const colorContainer = container.querySelector("#iw-detail-colors");
      colorContainer.innerHTML = "";
      (slot.colors || []).forEach((c) => {
        const badge = document.createElement("span");
        badge.className = "iw-color";
        badge.textContent = c;
        colorContainer.appendChild(badge);
      });
    }

    function loadProfile(key) {
      const data = db[key];
      if (!data) return;
      state.currentProfile = key;
      const badge = container.querySelector("#iw-system-badge");
      badge.textContent = data.system + " System";
      badge.className = "iw-badge " + (data.system === "AC" ? "ac" : "dc");

      const provBox = container.querySelector("#iw-detail-provenance");
      const provLabel = container.querySelector("#iw-detail-provenance-label");
      const provText = container.querySelector("#iw-detail-provenance-text");
      const simulated = data.category === "Simulated Generic Profiles" || /^SIMULATED:/i.test(data.name || "");
      provBox.hidden = false;
      if (simulated) {
        provBox.className = "iw-provenance simulated";
        provLabel.textContent = "Simulated / demo — not a real vehicle pinout";
      } else if (data.provenance === "verified") {
        provBox.className = "iw-provenance verified";
        provLabel.textContent = "Source verified";
      } else if (data.provenance === "reference") {
        provBox.className = "iw-provenance reference";
        provLabel.textContent = "Reference profile — not a specific real vehicle";
      } else {
        provBox.className = "iw-provenance unverified";
        provLabel.textContent = "Unverified — spot-check before wiring a real vehicle";
      }
      provText.textContent = data.source || "No source recorded.";

      const grid1 = container.querySelector("#iw-connector-grid-1");
      const grid2 = container.querySelector("#iw-connector-grid-2");
      const multiLabel = container.querySelector("#iw-multi-connector-label");
      grid1.innerHTML = "";
      grid2.innerHTML = "";
      multiLabel.hidden = true;
      grid2.hidden = true;
      grid1.className = "connector-grid " + (data.gridClass || "");

      let firstSlot = null;
      (data.slots || []).forEach((slot) => {
        const el = document.createElement("div");
        if (slot.active) {
          el.className = "pin-slot " + (data.colorClass || "active-dc");
          el.innerHTML = "<span>P" + esc(slot.pin) + "<br>" + esc(slot.label) + "</span>";
          el.onclick = () => showDetails(slot);
          if (!firstSlot) firstSlot = slot;
        } else {
          el.className = "pin-slot empty";
          el.innerHTML = "<span>P" + esc(slot.pin) + "<br>X</span>";
          el.onclick = () => showDetails({ pin: slot.pin, label: "Unused", role: "Not Connected", desc: slot.desc, volt: "--", colors: ["N/C"] });
        }
        grid1.appendChild(el);
      });
      if (firstSlot) showDetails(firstSlot);
      else showDetails({ pin: "?", label: "Error", role: "No Pin Data", desc: "Could not load pin details for the selected profile.", volt: "--", colors: ["--"] });
    }

    function renderRewireProvenance(sourceProfile, targetProfile) {
      container.querySelector("#iw-rewire-source-badge").textContent = provenanceLabel(sourceProfile.provenance, sourceProfile);
      container.querySelector("#iw-rewire-source-text").textContent = sourceProfile.source || "No source citation on record.";
      container.querySelector("#iw-rewire-target-badge").textContent = provenanceLabel(targetProfile.provenance, targetProfile);
      container.querySelector("#iw-rewire-target-text").textContent = targetProfile.source || "No source citation on record.";
      const panel = container.querySelector("#iw-rewire-provenance");
      const risky = sourceProfile.provenance !== "verified" || targetProfile.provenance !== "verified";
      panel.className = "iw-provenance " + (risky ? "unverified" : "verified");
      panel.style.borderRadius = "0";
      panel.style.margin = "0";
    }

    function updateProgress(totalSteps) {
      const pct = totalSteps ? Math.round((state.checkedCount / totalSteps) * 100) : 0;
      container.querySelector("#iw-progress-bar").style.width = pct + "%";
      container.querySelector("#iw-progress-text").textContent = pct + "%";
    }

    function renderChecklist(steps) {
      const box = container.querySelector("#iw-checklist-container");
      box.innerHTML = "";
      state.checkedCount = 0;
      steps.forEach((step) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.addEventListener("change", () => {
          state.checkedCount += input.checked ? 1 : -1;
          updateProgress(steps.length);
        });
        const span = document.createElement("span");
        span.textContent = step;
        label.appendChild(input);
        label.appendChild(span);
        box.appendChild(label);
      });
      updateProgress(steps.length);
    }

    function generateDynamicMap() {
      const sourceKey = container.querySelector("#iw-source-selector").value;
      const targetKey = container.querySelector("#iw-target-selector").value;
      state.sourceKey = sourceKey;
      state.targetKey = targetKey;
      const source = db[sourceKey];
      const target = db[targetKey];
      if (!source || !target) return;

      container.querySelector("#iw-source-name").textContent = source.name;
      container.querySelector("#iw-target-name").textContent = target.name;
      container.querySelector("#iw-system-mismatch-note").classList.toggle("is-visible", source.system !== target.system);
      renderRewireProvenance(source, target);

      const commonFunctions = ["POWER", "GND", "PULSE", "COIL", "KILL", "TACH"];
      const wiringMap = [];
      const getPinByFuncKey = (profile, funcKey) => {
        let pin = profile.slots.find((s) => s.funcKey === funcKey);
        if (!pin && funcKey === "COIL") pin = profile.slots.find((s) => s.funcKey === "COIL_AUX");
        if (!pin && funcKey === "PULSE") pin = profile.slots.find((s) => s.funcKey === "PULSE_AUX");
        return pin;
      };

      const checklistSteps = [
        "Isolate Power: Disconnect the battery and/or locate the stator wire.",
        "Verify both CDI types (AC or DC) for the required power source.",
        "Cut/disconnect the old Source CDI connector.",
        "Prep the new Target CDI pigtail."
      ];

      commonFunctions.forEach((funcKey) => {
        const sourcePin = source.slots.find((s) => s.funcKey === funcKey) || getPinByFuncKey(source, funcKey);
        const targetPin = target.slots.find((s) => s.funcKey === funcKey) || getPinByFuncKey(target, funcKey);

        if (sourcePin && sourcePin.active && targetPin && targetPin.active) {
          let action = "Match & Splice";
          if (sourcePin.pin !== targetPin.pin) action = "RE-ROUTE: Pin " + sourcePin.pin + " to Pin " + targetPin.pin;
          else if (funcKey === "POWER" && source.system !== target.system) {
            action = "CRITICAL POWER SWAP: " + source.system + " Pin " + sourcePin.pin + " to " + target.system + " Pin " + targetPin.pin;
          }
          wiringMap.push({
            func: sourcePin.role.replace(/\s\(.*\)/, ""),
            src: sourcePin.colors.join("/") + " (Pin " + sourcePin.pin + ")",
            target: targetPin.colors.join("/") + " (Pin " + targetPin.pin + ")",
            action
          });
          checklistSteps.push("Map & Connect: " + sourcePin.role.replace(/\s\(.*\)/, "") + " (" + sourcePin.colors.join("/") + ") to Target Pin " + targetPin.pin + ".");
        } else if (sourcePin && sourcePin.active && (!targetPin || !targetPin.active)) {
          wiringMap.push({
            func: sourcePin.role.replace(/\s\(.*\)/, ""),
            src: sourcePin.colors.join("/") + " (Pin " + sourcePin.pin + ")",
            target: "N/A (Unused)",
            action: "Insulate and CAP Source Wire"
          });
          checklistSteps.push("Insulate: Cap the unused Source " + sourcePin.role.replace(/\s\(.*\)/, "") + " wire.");
        } else if ((!sourcePin || !sourcePin.active) && targetPin && targetPin.active) {
          let action = "Source N/A - Leave Target Pin Unused";
          if (funcKey === "POWER" && target.system === "DC") {
            action = "CRITICAL: Run NEW 12V DC line to Target Pin " + targetPin.pin;
            checklistSteps.push("Power Wire: Route NEW 12V Switched Power to Target Pin " + targetPin.pin + ".");
          } else if (funcKey === "POWER" && target.system === "AC") {
            action = "CRITICAL: Route HV Stator wire to Target Pin " + targetPin.pin;
            checklistSteps.push("Power Wire: Route HV Stator Wire to Target Pin " + targetPin.pin + ".");
          } else if (funcKey === "TACH") {
            action = "Optional: Connect if using tachometer";
          } else if (funcKey === "GND") {
            action = "CRITICAL: Run NEW dedicated ground to Target Pin " + targetPin.pin;
            checklistSteps.push("Ground Wire: Run NEW dedicated ground wire to Target Pin " + targetPin.pin + ".");
          }
          wiringMap.push({
            func: targetPin.role.replace(/\s\(.*\)/, ""),
            src: "N/A (Source not wired)",
            target: targetPin.colors.join("/") + " (Pin " + targetPin.pin + ")",
            action
          });
        }
      });

      checklistSteps.push("Final Check: Verify all critical wires (Power, Ground, Pulse, Coil) are correctly connected.", "Reconnect Power & Test Ignition.");

      const tbody = container.querySelector("#iw-wiring-table-body");
      tbody.innerHTML = "";
      if (!wiringMap.length) {
        tbody.innerHTML = '<tr><td colspan="4">No common wiring functions found between these two profiles.</td></tr>';
      } else {
        wiringMap.forEach((row) => {
          const tr = document.createElement("tr");
          tr.innerHTML =
            "<td>" + esc(row.func) + "</td>" +
            '<td style="font-family:ui-monospace,monospace;font-size:0.75rem">' + esc(row.src) + "</td>" +
            '<td style="font-family:ui-monospace,monospace;font-size:0.75rem">' + esc(row.target) + "</td>" +
            '<td class="' + actionClass(row.action) + '">' + esc(row.action) + "</td>";
          tbody.appendChild(tr);
        });
      }
      renderChecklist(checklistSteps);
    }

    function setMode(mode) {
      state.mode = mode;
      container.querySelectorAll(".iw-mode-btn").forEach((btn) => {
        btn.classList.toggle("is-active", btn.getAttribute("data-mode") === mode);
      });
      container.querySelectorAll(".iw-panel").forEach((panel) => {
        panel.hidden = panel.getAttribute("data-panel") !== mode;
      });
      if (mode === "PROJECT") generateDynamicMap();
    }

    const profileSel = container.querySelector("#iw-profile-selector");
    const sourceSel = container.querySelector("#iw-source-selector");
    const targetSel = container.querySelector("#iw-target-selector");
    fillSelector(profileSel, state.currentProfile);
    fillSelector(sourceSel, state.sourceKey);
    fillSelector(targetSel, state.targetKey);
    profileSel.onchange = () => loadProfile(profileSel.value);
    sourceSel.onchange = generateDynamicMap;
    targetSel.onchange = generateDynamicMap;
    container.querySelectorAll(".iw-mode-btn").forEach((btn) => {
      btn.onclick = () => setMode(btn.getAttribute("data-mode"));
    });

    loadProfile(state.currentProfile);
    generateDynamicMap();
    if (opts.initialMode === "PROJECT") setMode("PROJECT");

    return {
      setProfile(key) {
        if (!db[key]) return;
        profileSel.value = key;
        loadProfile(key);
      },
      setMode,
      profileCount: keys.length
    };
  }

  root.IgnitionWorkbench = { mount, pinoutDB };
})(typeof window !== "undefined" ? window : globalThis);
