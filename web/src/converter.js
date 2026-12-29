const input = document.querySelector("#source-file");
const fileLabel = document.querySelector("#file-label");
const selectedFile = document.querySelector("#selected-file");
const convertButton = document.querySelector("#convert");
const status = document.querySelector("#status");
const progressFill = document.querySelector("#progress-fill");
const download = document.querySelector("#download");
let activeUrl = null;
let busy = false;
const worker = new Worker(new URL("./encoder.worker.js", import.meta.url), { type: "module" });

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
function outputName(file) {
  const ext = file.name.toLowerCase().endsWith(".bds") ? ".wav" : ".bds";
  return file.name.replace(/\.[^.]+$/, "") + ext;
}
input.addEventListener("change", () => {
  const file = input.files?.[0];
  if (!file) return;
  fileLabel.textContent = file.name;
  selectedFile.textContent = `${file.name} · ${formatBytes(file.size)}`;
  convertButton.disabled = busy;
  download.hidden = true;
  status.textContent = "Ready to convert.";
  progressFill.style.width = "0%";
  if (activeUrl) URL.revokeObjectURL(activeUrl);
  activeUrl = null;
});
convertButton.addEventListener("click", () => {
  const file = input.files?.[0];
  if (!file || busy) return;
  busy = true;
  convertButton.disabled = true;
  download.hidden = true;
  status.textContent = "Preparing audio engine…";
  progressFill.style.width = "0%";
  worker.postMessage({ type: "encode", file });
});
worker.addEventListener("message", (event) => {
  const message = event.data;
  if (message.type === "progress") {
    progressFill.style.width = `${Math.max(0, Math.min(100, message.percent))}%`;
    status.textContent = message.detail || `Processing ${Math.round(message.percent)}%`;
  } else if (message.type === "done") {
    busy = false;
    convertButton.disabled = !input.files?.length;
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = URL.createObjectURL(message.blob);
    download.href = activeUrl;
    download.download = outputName(input.files[0]);
    download.textContent = `Download ${download.download} · ${message.sizeLabel}`;
    download.hidden = false;
    progressFill.style.width = "100%";
    status.textContent = message.detail || "Conversion complete.";
  } else if (message.type === "cancelled") {
    busy = false;
    convertButton.disabled = !input.files?.length;
    status.textContent = "Conversion cancelled.";
  } else if (message.type === "error") {
    busy = false;
    convertButton.disabled = !input.files?.length;
    status.textContent = `Conversion failed: ${message.message}`;
  }
});
worker.addEventListener("error", (event) => {
  busy = false;
  convertButton.disabled = !input.files?.length;
  status.textContent = `Worker error: ${event.message}`;
});
window.addEventListener("beforeunload", () => {
  if (activeUrl) URL.revokeObjectURL(activeUrl);
  worker.terminate();
});
