import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.resolve(root, "../web");
const classic = path.resolve(root, "../classic");
const out = path.join(root, "www");

function copySite(source, destination) {
  fs.cpSync(source, destination, {
    recursive: true,
    filter: (file) => !["sw.js", "tests", "SOURCE.txt", "cdi-models.json", "ddtEngine.js", "resistance.js"].includes(path.basename(file)),
  });
}

function replaceOnce(html, original, replacement) {
  if (html.split(original).length !== 2) throw new Error("Missing or repeated HTML anchor: " + original);
  return html.replace(original, () => replacement);
}

export function packageIosIndex(html) {
  let packed = String(html).replace(/\r\n/g, "\n");
  packed = replaceOnce(packed, '<script src="./bluetooth.js"></script>', '<script type="module" src="./scanner/iphone-scanner.js"></script>');
  packed = replaceOnce(
    packed,
    '<details class="extra card" id="privacyCard">\n          <summary>Legal, privacy, support &amp; fees</summary>',
    '<p><a href="./tools/index.html#obd2">Connect Scanner</a></p>\n        <details class="extra card" id="privacyCard">\n          <summary>Legal, privacy, support &amp; fees</summary>'
  );
  return packed;
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
const platform = process.argv[2] ?? "ios";
if (!["ios", "android"].includes(platform)) throw new Error("Choose ios or android");
fs.rmSync(out, { recursive: true, force: true });
if (platform === "android") {
  copySite(web, out);
  const entry = path.join(out, "index.html");
  const html = fs.readFileSync(entry, "utf8");
  fs.writeFileSync(entry, replaceOnce(html, "</head>", '<meta name="atdd-shell" content="capacitor-ios-ble" />\n</head>'));
} else {
  copySite(classic, out);
  const tools = path.join(out, "tools");
  copySite(web, tools);
  fs.cpSync(path.join(root, "scanner"), path.join(out, "scanner"), { recursive: true });
  const entry = path.join(out, "index.html");
  fs.writeFileSync(entry, packageIosIndex(fs.readFileSync(entry, "utf8")));
  const cdi = path.join(tools, "index.html");
  let cdiHtml = fs.readFileSync(cdi, "utf8");
  cdiHtml = replaceOnce(cdiHtml, '<nav class="nav" aria-label="Primary">', '<nav class="nav" aria-label="Primary">\n    <a href="../index.html">Back to DUMMY DIAGNOSTICS</a>');
  cdiHtml = cdiHtml.replace(/^.*<link [^>]*https:\/\/fonts\.(googleapis|gstatic)\.com[^>]*>\r?\n/gm, "");
  cdiHtml = replaceOnce(cdiHtml, "if ('serviceWorker' in navigator)", "if (!window.Capacitor?.isNativePlatform?.() && 'serviceWorker' in navigator)");
  fs.writeFileSync(cdi, cdiHtml);
}
console.log("Packaged " + platform + " launch page from " + (platform === "ios" ? "atdd/classic" : "atdd/web"));
}
