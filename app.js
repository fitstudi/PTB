// =====================
// VLUTE Photobooth app.js (CLEAN + WORKING)
// =====================

// ===== Elements =====
const video = document.getElementById("video");
const stripCanvas = document.getElementById("strip");
const stripCtx = stripCanvas?.getContext("2d");

const countdownEl = document.getElementById("countdown");
const shotBadgeEl = document.getElementById("shotBadge");

const btnStart = document.getElementById("btnStart");       // Toggle camera
const btnRun = document.getElementById("btnRun");           // Start shooting
const btnReset = document.getElementById("btnReset");       // Reset
const btnDownload = document.getElementById("btnDownload"); // Download PNG

const btnSwitchCam = document.getElementById("btnSwitchCam"); // Switch front/back
const flipToggle = document.getElementById("flipToggle");     // Mirror preview toggle

const frameSelect = document.getElementById("frameSelect");
const frameGrid = document.getElementById("frameGrid");
const frameCurrentImg = document.getElementById("frameCurrentImg");

// ===== Safety checks =====
if (!video || !stripCanvas || !stripCtx) {
  console.error("Missing required elements: #video, #strip (canvas). Check index.html IDs.");
}

// ===== State =====
let stream = null;
let cameraOn = false;
let running = false;
let abortRun = false;

let mirrorPreview = true;     // default ON
let currentFacing = "user";   // "user" or "environment"

// ===== Frame size (default) =====
let FRAME_W = 682;
let FRAME_H = 2048;

// ===== Slot rectangles (px) =====
// NOTE: using same slot layout for all frames (matches your templates)
let SLOTS_PX = [
  { x: 41, y: 233,  w: 604, h: 407 },
  { x: 41, y: 633,  w: 603, h: 445 },
  { x: 38, y: 1108, w: 605, h: 408 },
  { x: 37, y: 1546, w: 604, h: 408 }
];

const INSET = 10;

// ===== Frames config =====
const FRAMES = [
  { id: "frame1",  label: "Frame 1 (Default)", src: "./Frame 1.png" },
  { id: "cntt",    label: "Công nghệ thông tin", src: "./CNTT.png" },
  { id: "khdl",    label: "Khoa học dữ liệu", src: "./KHDL.png" },
  { id: "toantin", label: "Toán Tin", src: "./TT.png" },
  { id: "ttdpt",   label: "Truyền thông đa phương tiện", src: "./TTDPT.png" }
];

const frameImg = new Image();
let currentFrameId = FRAMES[0].id;

// ===== Helpers =====
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function applyVideoMirror() {
  if (!video) return;
  video.style.transform = mirrorPreview ? "scaleX(-1)" : "scaleX(1)";
}

function clearStrip() {
  if (!stripCtx) return;
  stripCtx.clearRect(0, 0, stripCanvas.width, stripCanvas.height);
  stripCtx.fillStyle = "#000";
  stripCtx.fillRect(0, 0, stripCanvas.width, stripCanvas.height);
}

// object-fit: cover into a rectangle
function drawCoverCrop(ctx, img, dx, dy, dw, dh) {
  const sw = img.width;
  const sh = img.height;

  const scale = Math.max(dw / sw, dh / sh);
  const cw = dw / scale;
  const ch = dh / scale;

  const sx = (sw - cw) / 2;
  const sy = (sh - ch) / 2;

  ctx.drawImage(img, sx, sy, cw, ch, dx, dy, dw, dh);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Capture a still from video, matching mirror setting
async function captureFromVideo() {
  if (!video || !video.videoWidth) throw new Error("Video not ready");

  const cap = document.createElement("canvas");
  cap.width = video.videoWidth;
  cap.height = video.videoHeight;
  const cctx = cap.getContext("2d");

  // If preview is mirrored, capture mirrored too (so output matches what user saw)
  if (mirrorPreview) {
    cctx.translate(cap.width, 0);
    cctx.scale(-1, 1);
  }

  cctx.drawImage(video, 0, 0);

  const img = new Image();
  img.src = cap.toDataURL("image/png");
  await new Promise((r) => (img.onload = r));
  return img;
}

async function countdown(seconds, shotIndex) {
  if (!countdownEl || !shotBadgeEl) return;

  shotBadgeEl.textContent = `Shot ${shotIndex + 1} / 4`;
  shotBadgeEl.classList.remove("hidden");

  countdownEl.classList.remove("hidden");

  for (let s = seconds; s >= 1; s--) {
    if (abortRun) return;
    countdownEl.textContent = String(s);
    await sleep(800);
  }

  countdownEl.textContent = "📸";
  await sleep(250);

  countdownEl.classList.add("hidden");
}

async function buildStrip(photos) {
  if (!stripCtx) return;

  // ensure frame loaded
  if (!frameImg.complete) {
    await new Promise((r) => (frameImg.onload = r));
  }

  stripCanvas.width = FRAME_W;
  stripCanvas.height = FRAME_H;

  clearStrip();

  // draw photos into slots
  for (let i = 0; i < 4; i++) {
    const slot = SLOTS_PX[i];
    const x = slot.x + INSET;
    const y = slot.y + INSET;
    const w = slot.w - INSET * 2;
    const h = slot.h - INSET * 2;

    drawCoverCrop(stripCtx, photos[i], x, y, w, h);
  }

  // overlay frame last
  stripCtx.drawImage(frameImg, 0, 0, FRAME_W, FRAME_H);
}

// ===== Frame Picker UI =====
function setPressedThumb(activeId) {
  if (!frameGrid) return;
  frameGrid.querySelectorAll(".fpThumb").forEach((btn) => {
    const isOn = btn.dataset.frameId === activeId;
    btn.setAttribute("aria-pressed", isOn ? "true" : "false");
  });
}

async function applyFrame(frameId) {
  const f = FRAMES.find(x => x.id === frameId) || FRAMES[0];
  currentFrameId = f.id;

  frameImg.src = f.src;
  if (!frameImg.complete) {
    await new Promise((r) => (frameImg.onload = r));
  }

  if (frameCurrentImg) frameCurrentImg.src = f.src;

  // shared size for now
  FRAME_W = 682;
  FRAME_H = 2048;

  // show frame immediately on strip canvas
  stripCanvas.width = FRAME_W;
  stripCanvas.height = FRAME_H;
  clearStrip();
  stripCtx.drawImage(frameImg, 0, 0, FRAME_W, FRAME_H);

  if (frameSelect) frameSelect.value = currentFrameId;
  setPressedThumb(currentFrameId);
}

function initFramePickerUI() {
  if (!frameSelect || !frameGrid || !frameCurrentImg) return;

  frameSelect.innerHTML = FRAMES
    .map(f => `<option value="${f.id}">${f.label}</option>`)
    .join("");

  frameGrid.innerHTML = FRAMES.map(f => `
    <button class="fpThumb" type="button" data-frame-id="${f.id}" aria-pressed="false" title="${f.label}">
      <img src="${f.src}" alt="${f.label}">
    </button>
  `).join("");

  frameSelect.addEventListener("change", async () => {
    await applyFrame(frameSelect.value);
  });

  frameGrid.addEventListener("click", async (e) => {
    const btn = e.target.closest(".fpThumb");
    if (!btn) return;
    await applyFrame(btn.dataset.frameId);
  });
}

// ===== Camera Control =====
async function startCamera() {
  if (cameraOn) return;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: currentFacing },
      audio: false
    });

    video.srcObject = stream;
    await video.play();

    cameraOn = true;
    if (btnStart) btnStart.textContent = "Tắt camera";
    if (btnRun) btnRun.disabled = false;
    applyVideoMirror();
  } catch (err) {
  console.error("Không mở được camera:", err);

  cameraOn = false;
  stream = null;

  if (btnStart) btnStart.textContent = "Mở camera";
  if (btnRun) btnRun.disabled = true;

  alert("Không mở được camera. Hãy chạy bằng Live Server (localhost) và cấp quyền camera.");
}

}

function stopCamera() {
  if (!cameraOn || !stream) return;

  // stop tracks
  stream.getTracks().forEach(t => t.stop());
  video.srcObject = null;

  stream = null;
  cameraOn = false;

  // stop any running booth
  abortRun = true;
  running = false;

  if (btnStart) btnStart.textContent = "Mở camera";
  
}

async function switchCamera() {
  if (!cameraOn) return;

  stopCamera();
  currentFacing = currentFacing === "user" ? "environment" : "user";
  await startCamera();
}

// ===== Photobooth Run =====
// ===== Photobooth Run =====
async function runPhotobooth() {
  if (!cameraOn || !stream || running) {
    alert("Bạn cần bấm 'Mở camera' trước nha.");
    return;
  }

  running = true;
  abortRun = false;

  // UI locks (Reset stays enabled)
  if (btnRun) btnRun.disabled = true;
  if (btnStart) btnStart.disabled = true;
  if (btnDownload) btnDownload.disabled = true;
  if (btnSwitchCam) btnSwitchCam.disabled = true;

  try {
    const photos = [];

    for (let i = 0; i < 4; i++) {
      if (abortRun) throw new Error("aborted");

      await countdown(3, i);
      if (abortRun) throw new Error("aborted");

      const shot = await captureFromVideo();
      photos.push(shot);

      await sleep(350);
    }

    if (shotBadgeEl) shotBadgeEl.classList.add("hidden");
    await buildStrip(photos);

    if (btnDownload) btnDownload.disabled = false;
  } catch (err) {
    if (String(err?.message) !== "aborted") {
      console.error(err);
      alert("Camera/permissions error. Press F12 → Console to see details.");
    }
  } finally {
    running = false;

    if (btnRun) btnRun.disabled = !cameraOn;   // enabled only when camera is on
    if (btnStart) btnStart.disabled = false;
    if (btnSwitchCam) btnSwitchCam.disabled = false;
  }
}


// ===== Export / Reset =====
function downloadPNG() {
  if (!stripCanvas) return;
  const a = document.createElement("a");
  a.download = "VLUTE_photostrip.png";
  a.href = stripCanvas.toDataURL("image/png");
  a.click();
}

function resetAll() {
  // cancel run safely
  abortRun = true;

  clearStrip();
  if (btnDownload) btnDownload.disabled = true;

  if (shotBadgeEl) shotBadgeEl.classList.add("hidden");
  if (countdownEl) countdownEl.classList.add("hidden");

  // Reset should ALWAYS work
  if (btnReset) btnReset.disabled = false;
}

// ===== Events =====
if (btnStart) {
  btnStart.addEventListener("click", async () => {
    if (cameraOn) stopCamera();
    else await startCamera();
  });
}

if (btnRun) btnRun.addEventListener("click", runPhotobooth);
if (btnReset) btnReset.addEventListener("click", resetAll);
if (btnDownload) btnDownload.addEventListener("click", downloadPNG);

if (btnSwitchCam) btnSwitchCam.addEventListener("click", switchCamera);

if (flipToggle) {
  flipToggle.addEventListener("change", () => {
    mirrorPreview = flipToggle.checked;
    applyVideoMirror();
  });
}

// Spacebar = run photobooth (only if camera is on)
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    runPhotobooth();
  }
});

// ===== Init =====
clearStrip();
initFramePickerUI();
applyFrame(FRAMES[0].id);

// Initial button states
if (btnRun) btnRun.disabled = true;
if (btnDownload) btnDownload.disabled = true;

// Clean shutdown
window.addEventListener("beforeunload", () => stopCamera());
