/* Shared vehicle index lookup. Automotive/truck only after CDI Genius separation. */
(function (root) {
  const TYPE_LABELS = {
    car_truck: "Cars / trucks"
  };

  const TYPE_ORDER = [
    "car_truck"
  ];

  function data() {
    const index = (root.VEHICLE_INDEX_DATA || {});
    return {
      entries: Array.isArray(index.entries) ? index.entries : [],
      near_matches: Array.isArray(index.near_matches) ? index.near_matches : [],
      counts: index.counts || {},
      profiles: {}
    };
  }

  function typeLabel(type) {
    return TYPE_LABELS[type] || type;
  }

  function types() {
    const present = new Set(data().entries.map((e) => e.type));
    return TYPE_ORDER.filter((t) => present.has(t));
  }

  function uniqueSorted(values) {
    return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }

  function makes(type) {
    return uniqueSorted(data().entries.filter((e) => !type || e.type === type).map((e) => e.make));
  }

  function models(type, make) {
    return uniqueSorted(
      data().entries
        .filter((e) => (!type || e.type === type) && (!make || e.make === make))
        .map((e) => e.model)
    );
  }

  function years(type, make, model) {
    const nums = data().entries
      .filter((e) => (!type || e.type === type) && (!make || e.make === make) && (!model || e.model === model))
      .flatMap((e) => {
        const out = [];
        if (e.year != null) out.push(e.year);
        if (e.year_start != null) out.push(e.year_start);
        if (e.year_end != null) out.push(e.year_end);
        return out;
      });
    return [...new Set(nums)].sort((a, b) => b - a);
  }

  function get(id) {
    return data().entries.find((e) => e.id === id) || null;
  }

  function coversYear(entry, year) {
    if (year == null || year === "") return true;
    const y = Number(year);
    if (!Number.isFinite(y)) return true;
    if (entry.year != null) return entry.year === y;
    if (entry.year_start != null) {
      const end = entry.year_end == null ? Infinity : entry.year_end;
      return y >= entry.year_start && y <= end;
    }
    // Yearless source rows are not claimed to cover every year.
    return false;
  }

  function haystack(entry) {
    const sources = (entry.sources || []).map((s) => s.label + " " + s.id).join(" ");
    return [
      entry.display_name,
      entry.make,
      entry.model,
      entry.type,
      typeLabel(entry.type),
      entry.year,
      entry.year_text,
      entry.category,
      sources
    ]
      .filter((v) => v != null && v !== "")
      .join(" ")
      .toLowerCase();
  }

  function search(filters) {
    const f = filters || {};
    const query = String(f.query || "").trim().toLowerCase();
    const year = f.year === "" || f.year == null ? null : Number(f.year);
    return data().entries.filter((entry) => {
      if (f.type && entry.type !== f.type) return false;
      if (f.make && entry.make !== f.make) return false;
      if (f.model && entry.model !== f.model) return false;
      if (year != null) {
        if (!coversYear(entry, year) && entry.year != null) return false;
        if (!coversYear(entry, year) && (entry.year_start != null || entry.year != null)) return false;
        if (!coversYear(entry, year) && entry.year == null && entry.year_start == null) {
          // Keep yearless rows visible when the user also filtered make/model or is text-searching,
          // but not when only a year is chosen for a broad type list.
          if (!f.make && !f.model && !query) return false;
        }
      }
      if (query && !haystack(entry).includes(query)) return false;
      return true;
    });
  }

  function cdiSourceKeys() {
    return [];
  }

  function pinoutsFor() {
    return [];
  }

  function badge() {
    return null;
  }

  // CDI Genius pinouts are archived; active Dummy Diagnostics never attaches pinouts to OBD codes.
  function pinoutsForObdCode() {
    return [];
  }

  function obdCodesForPinout() {
    return [];
  }

  function entryLabel(entry) {
    if (!entry) return "";
    const yearBit = entry.year_text || entry.year || "";
    return [entry.make, entry.model, yearBit].filter(Boolean).join(" ");
  }

  /**
   * Match VIN-decoded make/year against the automotive index (12k+ car/truck rows).
   * Prefers exact make+year+model when modelHint provided; otherwise first make+year hit.
   */
  function matchFromVinBasics(decoded, modelHint) {
    if (!decoded || !decoded.ok) return null;
    const make = decoded.make;
    const year = decoded.year;
    if (!make || year == null) return null;
    const hint = String(modelHint || "").trim().toLowerCase();
    const hits = search({ type: "car_truck", make, year });
    if (!hits.length) return null;
    if (hint) {
      const preferred = hits.find((e) => String(e.model || "").toLowerCase().includes(hint));
      if (preferred) return preferred;
    }
    // Prefer shorter model names (base trim) over long packages when only make+year known.
    return hits.slice().sort((a, b) => String(a.model || "").length - String(b.model || "").length)[0];
  }

  function matchYmm(year, make, model) {
    const hits = search({
      type: "car_truck",
      year: year == null || year === "" ? null : Number(year),
      make: make || null,
      model: model || null,
    });
    return hits.length ? hits[0] : null;
  }

  const api = {
    TYPE_LABELS,
    TYPE_ORDER,
    data,
    typeLabel,
    types,
    makes,
    models,
    years,
    get,
    search,
    pinoutsFor,
    pinoutsForObdCode,
    obdCodesForPinout,
    badge,
    cdiSourceKeys,
    entryLabel,
    coversYear,
    matchFromVinBasics,
    matchYmm
  };

  root.VehicleCatalog = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
