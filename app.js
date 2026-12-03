(() => {
  const PALETTES = {
    pico8: [
      "#000000", "#1D2B53", "#7E2553", "#008751",
      "#AB5236", "#5F574F", "#C2C3C7", "#FFF1E8",
      "#FF004D", "#FFA300", "#FFEC27", "#00E436",
      "#29ADFF", "#83769C", "#FF77A8", "#FFCCAA"
    ],
    neon: [
      "#090A14", "#181C33", "#2A2F4F", "#E2E8F0",
      "#38BDF8", "#06B6D4", "#22C55E", "#A3E635",
      "#FACC15", "#F97316", "#F43F5E", "#EC4899",
      "#A855F7", "#6366F1", "#14B8A6", "#FFFFFF"
    ],
    cozy: [
      "#231917", "#4A3531", "#7D5A50", "#B4846C",
      "#E5B299", "#FCDEC0", "#F7E6CA", "#FFF8F0",
      "#D96B52", "#E89F65", "#F2CC8F", "#81B29A",
      "#4F7766", "#5C7AEA", "#8E7AB5", "#E27396"
    ],
    forest: [
      "#0B1310", "#172A22", "#244336", "#37644E",
      "#558B6E", "#7FB285", "#B5D99C", "#F0F7DA",
      "#4E3629", "#7C523B", "#B07D56", "#E0B382",
      "#4CC9F0", "#F77F00", "#FCBF49", "#EAE2B7"
    ]
  };

  const state = {
    size: 16,
    frames: [],
    currentFrame: 0,
    tool: "pencil",
    color: "#38BDF8",
    mirrorX: false,
    mirrorY: false,
    showGrid: true,
    onionSkin: true,
    isDrawing: false,
    lastCell: null,
    hoverCell: null,
    undoStack: [],
    redoStack: [],
    isPlaying: true,
    previewIndex: 0,
    fps: 4,
    lastPreviewTick: 0
  };

  const editorCanvas = document.getElementById("editor-canvas");
  const ctx = editorCanvas.getContext("2d");
  const previewCanvas = document.getElementById("preview-canvas");
  const previewCtx = previewCanvas.getContext("2d");

  const sizeSelect = document.getElementById("canvas-size");
  const colorInput = document.getElementById("color-input");
  const hexInput = document.getElementById("hex-input");
  const paletteSelect = document.getElementById("palette-select");
  const paletteSwatches = document.getElementById("palette-swatches");
  const frameList = document.getElementById("frame-list");
  const cursorCoords = document.getElementById("cursor-coords");
  const frameStatus = document.getElementById("frame-status");
  const symmetryStatus = document.getElementById("symmetry-status");
  const fpsSlider = document.getElementById("fps-slider");
  const fpsLabel = document.getElementById("fps-label");
  const onionSkinToggle = document.getElementById("onion-skin");

  const btnGrid = document.getElementById("btn-grid");
  const btnMirrorX = document.getElementById("btn-mirror-x");
  const btnMirrorY = document.getElementById("btn-mirror-y");
  const btnUndo = document.getElementById("btn-undo");
  const btnRedo = document.getElementById("btn-redo");
  const btnClear = document.getElementById("btn-clear");
  const btnPreset = document.getElementById("btn-preset");
  const btnExportPng = document.getElementById("btn-export-png");
  const btnExportSheet = document.getElementById("btn-export-sheet");
  const btnPlay = document.getElementById("btn-play");
  const btnAddFrame = document.getElementById("btn-add-frame");
  const btnDupFrame = document.getElementById("btn-dup-frame");
  const btnDelFrame = document.getElementById("btn-del-frame");

  function createBlankFrame(size) {
    return new Array(size * size).fill(null);
  }

  function cloneState() {
    return {
      size: state.size,
      currentFrame: state.currentFrame,
      frames: state.frames.map((frame) => frame.slice())
    };
  }

  function pushHistory() {
    state.undoStack.push(cloneState());
    if (state.undoStack.length > 50) state.undoStack.shift();
    state.redoStack = [];
  }

  function restoreSnapshot(snap) {
    state.size = snap.size;
    sizeSelect.value = String(snap.size);
    state.frames = snap.frames.map((frame) => frame.slice());
    state.currentFrame = Math.min(snap.currentFrame, state.frames.length - 1);
    renderAll();
  }

  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(cloneState());
    restoreSnapshot(state.undoStack.pop());
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(cloneState());
    restoreSnapshot(state.redoStack.pop());
  }

  function setActiveColor(hex) {
    const clean = hex.toUpperCase();
    state.color = clean;
    colorInput.value = clean;
    hexInput.value = clean;
    document.querySelectorAll(".swatch").forEach((el) => {
      el.classList.toggle("active", el.dataset.color === clean);
    });
  }

  function setTool(tool) {
    state.tool = tool;
    document.querySelectorAll(".tool-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === tool);
    });
  }

  function buildPalette(key) {
    paletteSwatches.innerHTML = "";
    PALETTES[key].forEach((hex) => {
      const btn = document.createElement("button");
      btn.className = "swatch";
      btn.style.background = hex;
      btn.dataset.color = hex.toUpperCase();
      btn.title = hex.toUpperCase();
      btn.addEventListener("click", () => {
        setActiveColor(hex);
        if (state.tool === "eraser" || state.tool === "eyedropper") {
          setTool("pencil");
        }
      });
      paletteSwatches.appendChild(btn);
    });
    setActiveColor(state.color);
  }

  function paintCell(x, y, value) {
    const frame = state.frames[state.currentFrame];
    const points = [[x, y]];
    if (state.mirrorX) points.push([state.size - 1 - x, y]);
    if (state.mirrorY) points.push([x, state.size - 1 - y]);
    if (state.mirrorX && state.mirrorY) {
      points.push([state.size - 1 - x, state.size - 1 - y]);
    }
    for (const [px, py] of points) {
      if (px >= 0 && px < state.size && py >= 0 && py < state.size) {
        frame[py * state.size + px] = value;
      }
    }
  }

  function paintLine(x0, y0, x1, y1, value) {
    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    let sx = x0 < x1 ? 1 : -1;
    let sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      paintCell(x0, y0, value);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  function floodFill(startX, startY, targetColor) {
    const frame = state.frames[state.currentFrame];
    const startIdx = startY * state.size + startX;
    const origColor = frame[startIdx];
    if (origColor === targetColor) return;

    const queue = [[startX, startY]];
    const visited = new Uint8Array(state.size * state.size);

    while (queue.length) {
      const [x, y] = queue.shift();
      const idx = y * state.size + x;
      if (visited[idx] || frame[idx] !== origColor) continue;
      visited[idx] = 1;
      frame[idx] = targetColor;

      if (x > 0) queue.push([x - 1, y]);
      if (x < state.size - 1) queue.push([x + 1, y]);
      if (y > 0) queue.push([x, y - 1]);
      if (y < state.size - 1) queue.push([x, y + 1]);
    }
  }

  function getCellFromPointer(evt) {
    const rect = editorCanvas.getBoundingClientRect();
    const x = Math.floor(((evt.clientX - rect.left) / rect.width) * state.size);
    const y = Math.floor(((evt.clientY - rect.top) / rect.height) * state.size);
    return {
      x: Math.max(0, Math.min(state.size - 1, x)),
      y: Math.max(0, Math.min(state.size - 1, y))
    };
  }

  function drawCheckerboard(targetCtx, width, height, cells) {
    const step = width / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        targetCtx.fillStyle = (x + y) % 2 === 0 ? "#161d27" : "#1f2937";
        targetCtx.fillRect(x * step, y * step, step, step);
      }
    }
  }

  function drawFrameToContext(targetCtx, frame, width, height, alpha = 1) {
    const cellSize = width / state.size;
    targetCtx.save();
    targetCtx.globalAlpha = alpha;
    for (let y = 0; y < state.size; y++) {
      for (let x = 0; x < state.size; x++) {
        const col = frame[y * state.size + x];
        if (!col) continue;
        targetCtx.fillStyle = col;
        targetCtx.fillRect(
          Math.floor(x * cellSize),
          Math.floor(y * cellSize),
          Math.ceil(cellSize),
          Math.ceil(cellSize)
        );
      }
    }
    targetCtx.restore();
  }

  function renderEditor() {
    const w = editorCanvas.width;
    const h = editorCanvas.height;
    const cellSize = w / state.size;

    drawCheckerboard(ctx, w, h, state.size);

    if (state.onionSkin && state.currentFrame > 0) {
      drawFrameToContext(ctx, state.frames[state.currentFrame - 1], w, h, 0.25);
    }

    drawFrameToContext(ctx, state.frames[state.currentFrame], w, h, 1);

    if (state.showGrid) {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < state.size; i++) {
        const pos = Math.round(i * cellSize) + 0.5;
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, h);
        ctx.moveTo(0, pos);
        ctx.lineTo(w, pos);
      }
      ctx.stroke();
    }

    if (state.mirrorX) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
    }

    if (state.mirrorY) {
      ctx.strokeStyle = "rgba(245, 158, 11, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    }

    if (state.hoverCell) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        state.hoverCell.x * cellSize + 1,
        state.hoverCell.y * cellSize + 1,
        cellSize - 2,
        cellSize - 2
      );
    }
  }

  function renderFrames() {
    frameList.innerHTML = "";
    state.frames.forEach((frame, idx) => {
      const card = document.createElement("button");
      card.className = "frame-thumb" + (idx === state.currentFrame ? " active" : "");

      const thumb = document.createElement("canvas");
      thumb.width = 64;
      thumb.height = 64;
      const tCtx = thumb.getContext("2d");
      drawCheckerboard(tCtx, 64, 64, 8);
      drawFrameToContext(tCtx, frame, 64, 64, 1);

      const label = document.createElement("span");
      label.textContent = `#${idx + 1}`;

      card.appendChild(thumb);
      card.appendChild(label);
      card.addEventListener("click", () => {
        state.currentFrame = idx;
        renderAll();
      });
      frameList.appendChild(card);
    });
  }

  function renderPreview(frameIndex) {
    const idx = frameIndex % state.frames.length;
    drawCheckerboard(previewCtx, previewCanvas.width, previewCanvas.height, 8);
    drawFrameToContext(
      previewCtx,
      state.frames[idx],
      previewCanvas.width,
      previewCanvas.height,
      1
    );
  }

  function updateStatus() {
    frameStatus.textContent = `Frame ${state.currentFrame + 1} / ${state.frames.length}`;
    const syms = [];
    if (state.mirrorX) syms.push("X");
    if (state.mirrorY) syms.push("Y");
    symmetryStatus.textContent = `Symmetry: ${syms.length ? syms.join(" + ") : "Off"}`;
  }

  function renderAll() {
    renderEditor();
    renderFrames();
    renderPreview(state.isPlaying ? state.previewIndex : state.currentFrame);
    updateStatus();
  }

  function loadDemoSprite() {
    pushHistory();
    state.size = 16;
    sizeSelect.value = "16";

    const colorMap = {
      ".": null,
      "B": "#1D2B53",
      "C": "#38BDF8",
      "W": "#FFF1E8",
      "A": "#F59E0B",
      "R": "#FF004D",
      "Y": "#FFEC27"
    };

    const frame1Rows = [
      ".......WW.......",
      "......WWWW......",
      ".....WWCCWW.....",
      ".....WCCCCW.....",
      "....WWCCCCWW....",
      "....WWBBBBWW....",
      "....WWWWWWWW....",
      "...RWWWWWWWWR...",
      "..RRWWWWWWWWRR..",
      "..RRWWCCCCWWRR..",
      "..RRWWWWWWWWRR..",
      "...R..WWWW..R...",
      "......AAAA......",
      ".....AAYYAA.....",
      "......YYYY......",
      ".......YY......."
    ];

    const frame2Rows = [
      "................",
      ".......WW.......",
      "......WWWW......",
      ".....WWCCWW.....",
      ".....WCCCCW.....",
      "....WWCCCCWW....",
      "....WWBBBBWW....",
      "....WWWWWWWW....",
      "...RWWWWWWWWR...",
      "..RRWWWWWWWWRR..",
      "..RRWWCCCCWWRR..",
      "..RRWWWWWWWWRR..",
      "...R..WWWW..R...",
      ".....AAYYAA.....",
      "....AAYYYYAA....",
      "......RYYR......"
    ];

    const parseRows = (rows) => {
      const arr = createBlankFrame(16);
      rows.forEach((row, y) => {
        for (let x = 0; x < 16; x++) {
          arr[y * 16 + x] = colorMap[row[x]] || null;
        }
      });
      return arr;
    };

    state.frames = [parseRows(frame1Rows), parseRows(frame2Rows)];
    state.currentFrame = 0;
    state.previewIndex = 0;
    renderAll();
  }

  function downloadCanvas(canvas, filename) {
    const link = document.createElement("a");
    link.download = filename;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  function exportCurrentPng() {
    const scale = 32;
    const out = document.createElement("canvas");
    out.width = state.size * scale;
    out.height = state.size * scale;
    const oCtx = out.getContext("2d");
    oCtx.imageSmoothingEnabled = false;
    drawFrameToContext(oCtx, state.frames[state.currentFrame], out.width, out.height, 1);
    downloadCanvas(out, `pixelforge-frame-${state.currentFrame + 1}.png`);
  }

  function exportSpriteSheet() {
    const scale = 16;
    const frameW = state.size * scale;
    const out = document.createElement("canvas");
    out.width = frameW * state.frames.length;
    out.height = frameW;
    const oCtx = out.getContext("2d");
    oCtx.imageSmoothingEnabled = false;

    state.frames.forEach((frame, idx) => {
      oCtx.save();
      oCtx.translate(idx * frameW, 0);
      drawFrameToContext(oCtx, frame, frameW, frameW, 1);
      oCtx.restore();
    });

    downloadCanvas(out, `pixelforge-spritesheet-${state.frames.length}f.png`);
  }

  editorCanvas.addEventListener("pointerdown", (evt) => {
    editorCanvas.setPointerCapture(evt.pointerId);
    const cell = getCellFromPointer(evt);

    if (state.tool === "eyedropper") {
      const picked = state.frames[state.currentFrame][cell.y * state.size + cell.x];
      if (picked) {
        setActiveColor(picked);
        setTool("pencil");
      }
      return;
    }

    pushHistory();
    if (state.tool === "fill") {
      floodFill(cell.x, cell.y, state.color);
      renderAll();
      return;
    }

    state.isDrawing = true;
    state.lastCell = cell;
    const value = state.tool === "eraser" ? null : state.color;
    paintCell(cell.x, cell.y, value);
    renderAll();
  });

  editorCanvas.addEventListener("pointermove", (evt) => {
    const cell = getCellFromPointer(evt);
    state.hoverCell = cell;
    cursorCoords.textContent = `X: ${cell.x}, Y: ${cell.y}`;

    if (state.isDrawing && state.lastCell) {
      const value = state.tool === "eraser" ? null : state.color;
      paintLine(state.lastCell.x, state.lastCell.y, cell.x, cell.y, value);
      state.lastCell = cell;
      renderAll();
    } else {
      renderEditor();
    }
  });

  const endStroke = () => {
    state.isDrawing = false;
    state.lastCell = null;
  };
  editorCanvas.addEventListener("pointerup", endStroke);
  editorCanvas.addEventListener("pointercancel", endStroke);
  editorCanvas.addEventListener("pointerleave", () => {
    state.hoverCell = null;
    endStroke();
    renderEditor();
  });

  document.querySelectorAll(".tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => setTool(btn.dataset.tool));
  });

  colorInput.addEventListener("input", (evt) => setActiveColor(evt.target.value));
  hexInput.addEventListener("change", (evt) => {
    const val = evt.target.value.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
      setActiveColor(val);
    } else {
      hexInput.value = state.color;
    }
  });

  paletteSelect.addEventListener("change", (evt) => buildPalette(evt.target.value));

  sizeSelect.addEventListener("change", (evt) => {
    const newSize = Number(evt.target.value);
    pushHistory();
    state.size = newSize;
    state.frames = [createBlankFrame(newSize)];
    state.currentFrame = 0;
    state.previewIndex = 0;
    renderAll();
  });

  btnGrid.addEventListener("click", () => {
    state.showGrid = !state.showGrid;
    btnGrid.classList.toggle("active", state.showGrid);
    renderEditor();
  });

  btnMirrorX.addEventListener("click", () => {
    state.mirrorX = !state.mirrorX;
    btnMirrorX.classList.toggle("active", state.mirrorX);
    renderAll();
  });

  btnMirrorY.addEventListener("click", () => {
    state.mirrorY = !state.mirrorY;
    btnMirrorY.classList.toggle("active", state.mirrorY);
    renderAll();
  });

  btnUndo.addEventListener("click", undo);
  btnRedo.addEventListener("click", redo);

  btnClear.addEventListener("click", () => {
    pushHistory();
    state.frames[state.currentFrame] = createBlankFrame(state.size);
    renderAll();
  });

  btnPreset.addEventListener("click", loadDemoSprite);
  btnExportPng.addEventListener("click", exportCurrentPng);
  btnExportSheet.addEventListener("click", exportSpriteSheet);

  btnPlay.addEventListener("click", () => {
    state.isPlaying = !state.isPlaying;
    btnPlay.textContent = state.isPlaying ? "Pause" : "Play";
    btnPlay.classList.toggle("active", state.isPlaying);
    if (!state.isPlaying) renderPreview(state.currentFrame);
  });

  fpsSlider.addEventListener("input", (evt) => {
    state.fps = Number(evt.target.value);
    fpsLabel.textContent = `${state.fps} FPS`;
  });

  onionSkinToggle.addEventListener("change", (evt) => {
    state.onionSkin = evt.target.checked;
    renderEditor();
  });

  btnAddFrame.addEventListener("click", () => {
    pushHistory();
    state.frames.splice(state.currentFrame + 1, 0, createBlankFrame(state.size));
    state.currentFrame += 1;
    renderAll();
  });

  btnDupFrame.addEventListener("click", () => {
    pushHistory();
    const copy = state.frames[state.currentFrame].slice();
    state.frames.splice(state.currentFrame + 1, 0, copy);
    state.currentFrame += 1;
    renderAll();
  });

  btnDelFrame.addEventListener("click", () => {
    if (state.frames.length <= 1) return;
    pushHistory();
    state.frames.splice(state.currentFrame, 1);
    state.currentFrame = Math.max(0, state.currentFrame - 1);
    renderAll();
  });

  window.addEventListener("keydown", (evt) => {
    if (evt.target.tagName === "INPUT" || evt.target.tagName === "SELECT") return;
    const key = evt.key.toLowerCase();
    if ((evt.ctrlKey || evt.metaKey) && key === "z") {
      evt.preventDefault();
      if (evt.shiftKey) redo();
      else undo();
      return;
    }
    if ((evt.ctrlKey || evt.metaKey) && key === "y") {
      evt.preventDefault();
      redo();
      return;
    }
    if (key === "b") setTool("pencil");
    if (key === "e") setTool("eraser");
    if (key === "g") setTool("fill");
    if (key === "i") setTool("eyedropper");
    if (key === "h") btnGrid.click();
    if (key === "x") btnMirrorX.click();
    if (key === "y") btnMirrorY.click();
  });

  function animationLoop(timestamp) {
    if (state.isPlaying && state.frames.length > 1) {
      const interval = 1000 / state.fps;
      if (timestamp - state.lastPreviewTick >= interval) {
        state.lastPreviewTick = timestamp;
        state.previewIndex = (state.previewIndex + 1) % state.frames.length;
        renderPreview(state.previewIndex);
      }
    }
    requestAnimationFrame(animationLoop);
  }

  buildPalette("pico8");
  state.frames = [createBlankFrame(state.size)];
  loadDemoSprite();
  state.undoStack = [];
  requestAnimationFrame(animationLoop);
})();
