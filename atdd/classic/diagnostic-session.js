/* Automatic diagnostic session log for DUMMY DIAGNOSTICS.
   Records vehicle / scanner / module / command evidence. Never invents results. */
(function (root) {
  "use strict";

  function nowIso() {
    try {
      return new Date().toISOString();
    } catch (_) {
      return String(Date.now());
    }
  }

  function blankSession(seed) {
    const s = seed || {};
    return {
      id: "diag-" + Date.now().toString(36),
      startedAt: nowIso(),
      updatedAt: nowIso(),
      vehicle: {
        label: s.vehicleLabel || "Unknown vehicle — connect and identify first",
        year: s.year != null ? s.year : null,
        make: s.make || "",
        model: s.model || "",
        vin: s.vin || "",
        notes: s.vehicleNotes || ""
      },
      scanner: {
        name: "",
        identity: "",
        profileId: "",
        profileLabel: "",
        absCapable: null,
        ebcmReach: null,
        ebcmClaim: "",
        unsupported: []
      },
      moduleCommunication: [],
      commands: [],
      codesBefore: [],
      codesAfter: [],
      chassisCodesBefore: [],
      chassisCodesAfter: [],
      outcomes: [],
      failures: [],
      correctiveActions: [],
      events: [],
      protocol: "",
      fieldExchanges: []
    };
  }

  let session = blankSession();

  function touch() {
    session.updatedAt = nowIso();
  }

  function pushUnique(list, value) {
    const v = String(value || "").trim().toUpperCase();
    if (!v) return;
    if (list.indexOf(v) === -1) list.push(v);
  }

  const api = {
    reset: function (seed) {
      session = blankSession(seed);
      return session;
    },
    get: function () {
      return session;
    },
    setVehicle: function (info) {
      Object.assign(session.vehicle, info || {});
      touch();
    },
    setScanner: function (info) {
      Object.assign(session.scanner, info || {});
      touch();
    },
    setProtocol: function (protocol) {
      session.protocol = String(protocol || "");
      touch();
    },
    logFieldExchange: function (entry) {
      const e = entry || {};
      session.fieldExchanges.push({
        at: nowIso(),
        protocol: String(e.protocol || session.protocol || ""),
        role: String(e.role || ""),
        requestId: String(e.requestId || ""),
        responseId: String(e.responseId || ""),
        phase: String(e.phase || ""),
        mode: String(e.mode || ""),
        raw: String(e.raw || ""),
        parsedCodes: Array.isArray(e.parsedCodes) ? e.parsedCodes.slice() : []
      });
      touch();
    },
    addUnsupported: function (item) {
      const text = String(item || "").trim();
      if (!text) return;
      if (session.scanner.unsupported.indexOf(text) === -1) {
        session.scanner.unsupported.push(text);
      }
      touch();
    },
    logEvent: function (kind, detail) {
      session.events.push({ at: nowIso(), kind: String(kind || "note"), detail: String(detail || "") });
      touch();
    },
    logCommand: function (command, response, meta) {
      session.commands.push({
        at: nowIso(),
        command: String(command || ""),
        response: String(response == null ? "" : response),
        meta: meta || null
      });
      touch();
    },
    logModule: function (entry) {
      session.moduleCommunication.push(Object.assign({ at: nowIso() }, entry || {}));
      touch();
    },
    setCodesBefore: function (codes, chassis) {
      session.codesBefore = [];
      session.chassisCodesBefore = [];
      (codes || []).forEach(function (c) {
        pushUnique(session.codesBefore, c);
      });
      (chassis || []).forEach(function (c) {
        pushUnique(session.chassisCodesBefore, c);
      });
      touch();
    },
    setCodesAfter: function (codes, chassis) {
      session.codesAfter = [];
      session.chassisCodesAfter = [];
      (codes || []).forEach(function (c) {
        pushUnique(session.codesAfter, c);
      });
      (chassis || []).forEach(function (c) {
        pushUnique(session.chassisCodesAfter, c);
      });
      touch();
    },
    recordOutcome: function (action, ok, explanation) {
      session.outcomes.push({
        at: nowIso(),
        action: String(action || ""),
        ok: !!ok,
        explanation: String(explanation || "")
      });
      if (!ok) {
        session.failures.push({
          at: nowIso(),
          action: String(action || ""),
          explanation: String(explanation || "")
        });
      }
      touch();
    },
    addCorrectiveActions: function (steps) {
      (steps || []).forEach(function (step) {
        const text = String(step || "").trim();
        if (text && session.correctiveActions.indexOf(text) === -1) {
          session.correctiveActions.push(text);
        }
      });
      touch();
    },
    toText: function () {
      const lines = [];
      lines.push("DUMMY DIAGNOSTICS — automatic diagnostic report");
      lines.push("Session: " + session.id);
      lines.push("Started: " + session.startedAt + "  Updated: " + session.updatedAt);
      lines.push("");
      lines.push("Vehicle");
      lines.push(
        "- " +
          session.vehicle.label +
          " (" +
          session.vehicle.year +
          " " +
          session.vehicle.make +
          " " +
          session.vehicle.model +
          ")"
      );
      if (session.vehicle.notes) lines.push("- Notes: " + session.vehicle.notes);
      lines.push("");
      lines.push("Scanner");
      lines.push("- Name: " + (session.scanner.name || "(unknown)"));
      lines.push("- Identity: " + (session.scanner.identity || "(none)"));
      lines.push(
        "- Profile: " +
          (session.scanner.profileLabel || session.scanner.profileId || "(unknown)") +
          "  absCapable=" +
          String(session.scanner.absCapable) +
          "  ebcmReach=" +
          String(session.scanner.ebcmReach || "(unset)")
      );
      if (session.scanner.ebcmClaim) {
        lines.push("- EBCM claim: " + session.scanner.ebcmClaim);
      }
      if (session.scanner.unsupported.length) {
        lines.push("- Unsupported / limited on this adapter:");
        session.scanner.unsupported.forEach(function (u) {
          lines.push("  * " + u);
        });
      }
      lines.push("");
      lines.push("Trouble codes before");
      lines.push(
        session.codesBefore.length ? "- " + session.codesBefore.join(", ") : "- (none recorded)"
      );
      lines.push(
        "Chassis before: " +
          (session.chassisCodesBefore.length ? session.chassisCodesBefore.join(", ") : "(none)")
      );
      lines.push("Trouble codes after");
      lines.push(
        session.codesAfter.length ? "- " + session.codesAfter.join(", ") : "- (none recorded)"
      );
      lines.push(
        "Chassis after: " +
          (session.chassisCodesAfter.length ? session.chassisCodesAfter.join(", ") : "(none)")
      );
      lines.push("");
      lines.push("Detected protocol: " + (session.protocol || "(not recorded)"));
      lines.push("");
      lines.push("Module communication");
      if (!session.moduleCommunication.length) lines.push("- (none)");
      session.moduleCommunication.forEach(function (m) {
        lines.push(
          "- [" +
            m.at +
            "] " +
            (m.node || "?") +
            " " +
            (m.result || "") +
            (m.detail ? " — " + m.detail : "")
        );
      });
      lines.push("");
      lines.push("Field exchanges (adapter / module / raw)");
      if (!session.fieldExchanges.length) lines.push("- (none)");
      session.fieldExchanges.forEach(function (f) {
        lines.push(
          "- [" +
            f.at +
            "] proto=" +
            (f.protocol || "?") +
            " role=" +
            (f.role || "?") +
            " req=" +
            (f.requestId || "?") +
            " rspId=" +
            (f.responseId || "-") +
            " phase=" +
            (f.phase || "?")
        );
        lines.push("  raw: " + (f.raw || "(empty)"));
        if (f.parsedCodes && f.parsedCodes.length) {
          lines.push("  parsed: " + f.parsedCodes.join(", "));
        }
      });
      lines.push("");
      lines.push("Commands and responses");
      if (!session.commands.length) lines.push("- (none)");
      session.commands.forEach(function (c) {
        lines.push("> " + c.command);
        lines.push("< " + (c.response || "(no reply)"));
      });
      lines.push("");
      lines.push("Outcomes");
      if (!session.outcomes.length) lines.push("- (none)");
      session.outcomes.forEach(function (o) {
        lines.push("- " + (o.ok ? "OK" : "FAIL") + " " + o.action + ": " + o.explanation);
      });
      lines.push("");
      lines.push("Failure explanations");
      if (!session.failures.length) lines.push("- (none)");
      session.failures.forEach(function (f) {
        lines.push("- " + f.action + ": " + f.explanation);
      });
      lines.push("");
      lines.push("Recommended corrective actions");
      if (!session.correctiveActions.length) lines.push("- (none)");
      session.correctiveActions.forEach(function (a, i) {
        lines.push((i + 1) + ". " + a);
      });
      lines.push("");
      lines.push("Event timeline");
      session.events.forEach(function (e) {
        lines.push("- [" + e.at + "] " + e.kind + ": " + e.detail);
      });
      lines.push("");
      lines.push("Honesty: this report lists only observed adapter replies. No fabricated clears or live data.");
      return lines.join("\n");
    },
    toProbeOnlyText: function () {
      const lines = [];
      lines.push("DUMMY DIAGNOSTICS — probe-only diagnostic report");
      lines.push("Session: " + session.id);
      lines.push("Started: " + session.startedAt + "  Updated: " + session.updatedAt);
      lines.push("");
      lines.push("Vehicle");
      lines.push(
        "- " +
          session.vehicle.label +
          " (" +
          session.vehicle.year +
          " " +
          session.vehicle.make +
          " " +
          session.vehicle.model +
          ")"
      );
      lines.push("");
      lines.push("Scanner");
      lines.push("- Name: " + (session.scanner.name || "(unknown)"));
      lines.push("- Identity: " + (session.scanner.identity || "(none)"));
      lines.push(
        "- Profile: " +
          (session.scanner.profileLabel || session.scanner.profileId || "(unknown)") +
          "  absCapable=" +
          String(session.scanner.absCapable) +
          "  ebcmReach=" +
          String(session.scanner.ebcmReach || "(unset)")
      );
      if (session.scanner.ebcmClaim) {
        lines.push("- EBCM claim: " + session.scanner.ebcmClaim);
      }
      lines.push("- Detected protocol: " + (session.protocol || "(not recorded)"));
      lines.push("");
      lines.push("Probe field exchanges");
      const probes = (session.fieldExchanges || []).filter(function (f) {
        return f.mode === "probe";
      });
      if (!probes.length) lines.push("- (none)");
      probes.forEach(function (f) {
        lines.push(
          "- [" +
            f.at +
            "] proto=" +
            (f.protocol || "?") +
            " role=" +
            (f.role || "?") +
            " req=" +
            (f.requestId || "?") +
            " rspId=" +
            (f.responseId || "-") +
            " phase=" +
            (f.phase || "?")
        );
        lines.push("  raw: " + (f.raw || "(empty)"));
        if (f.parsedCodes && f.parsedCodes.length) lines.push("  parsed: " + f.parsedCodes.join(", "));
      });
      lines.push("");
      lines.push("Probe module status");
      const moduleRows = (session.moduleCommunication || []).filter(function (m) {
        return m.mode === "probe";
      });
      if (!moduleRows.length) lines.push("- (none)");
      moduleRows.forEach(function (m) {
        lines.push(
          "- [" +
            m.at +
            "] " +
            (m.node || "?") +
            " " +
            (m.result || "") +
            (m.detail ? " — " + m.detail : "")
        );
      });
      lines.push("");
      lines.push("Probe-only policy: no automatic clear/relearn/module writes executed in this export.");
      lines.push("Honesty: observed adapter replies only. No fabricated clears or live data.");
      return lines.join("\n");
    },
    toJSON: function () {
      return JSON.stringify(session, null, 2);
    }
  };

  root.ATDDDiagnosticSession = api;
})(typeof window !== "undefined" ? window : globalThis);
