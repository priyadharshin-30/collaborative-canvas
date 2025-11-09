function genId() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`; }

class CanvasApp {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.width = canvasEl.width = canvasEl.clientWidth;
    this.height = canvasEl.height = canvasEl.clientHeight;
    this.isDrawing = false;
    this.tool = 'brush'; 
    this.color = '#000';
    this.lineWidth = 3;
    this.userId = null;
    this.buffer = [];
    this.remoteCursors = {};
    this.opLog = [];
    this.pendingSends = [];
    this.setupListeners();

    this.localUndoStack = [];
    this.localRedoStack = [];
  }

  setupListeners() {
    const canvas = this.canvas;
    const ctx = this.ctx;

    const start = (e) => {
      e.preventDefault();
      this.isDrawing = true;
      const pt = this._getPos(e);

      //  Include tool in stroke payload
      this.currentStroke = {
        id: genId(),
        type: 'stroke',
        userId: socket.id,
        payload: {
          tool: this.tool,              
          color: this.color,
          width: this.lineWidth,
          points: [pt]
        },
        timestamp: Date.now()
      };

      // local preview
      this._drawPoint(pt, this._getEffectiveColor(), this.lineWidth);
    };

    const move = (e) => {
      e.preventDefault();
      const pos = this._getPos(e);
      if (this.isDrawing && this.currentStroke) {
        this.currentStroke.payload.points.push(pos);
        this._drawLineSegment(this.currentStroke.payload.points);
      }

      // send cursor position frequently (throttle)
      if (Date.now() - (this._lastCursorEmit || 0) > 50) {
        socket.emit('cursor', { x: pos.x, y: pos.y });
        this._lastCursorEmit = Date.now();
      }
    };

    const end = (e) => {
      e.preventDefault();
      if (!this.isDrawing) return;
      this.isDrawing = false;
      if (!this.currentStroke) return;

      // finalize stroke: push to local op log, send to server
      this.opLog.push(this.currentStroke);
      this.localUndoStack.push(this.currentStroke.id);
      this.localRedoStack = [];

      socket.emit('draw_ops', { ops: [this.currentStroke] });
      this.currentStroke = null;
    };

    // mouse
    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);

    // touch
    canvas.addEventListener('touchstart', (e) => start(e.touches[0]));
    canvas.addEventListener('touchmove', (e) => move(e.touches[0]));
    canvas.addEventListener('touchend', end);

    //  Tool buttons
    document.getElementById('brushBtn').onclick = () => { this.tool = 'brush'; };
    document.getElementById('eraserBtn').onclick = () => { this.tool = 'eraser'; };

    document.getElementById('color').oninput = (e) => { this.color = e.target.value; };
    document.getElementById('width').oninput = (e) => { this.lineWidth = parseInt(e.target.value, 10); };

    // Undo/Redo
    document.getElementById('undoBtn').onclick = () => {
      const lastOpId = this.localUndoStack.pop();
      if (!lastOpId) return;
      socket.emit('undo', { targetOpId: lastOpId });
      this.localRedoStack.push(lastOpId);
    };

    document.getElementById('redoBtn').onclick = () => {
      const redoId = this.localRedoStack.pop();
      if (!redoId) return;
      socket.emit('redo', { targetOpId: redoId });
      this.localUndoStack.push(redoId);
    };

    document.getElementById('clearBtn').onclick = () => {
      socket.emit('clear_canvas');
    };
  }

  _getPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (e.clientY - rect.top) * (this.canvas.height / rect.height)
    };
  }

  // choose white when eraser active
  _getEffectiveColor() {
    return this.tool === 'eraser' ? '#ffffff' : this.color;
  }

  _drawPoint(p, color, w) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, w / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawLineSegment(points) {
    if (points.length < 2) return;
    const ctx = this.ctx;
    const a = points[points.length - 2];
    const b = points[points.length - 1];

    ctx.strokeStyle = this._getEffectiveColor(); 
    ctx.lineWidth = this.lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Apply ops from server
  applyRemoteOps(ops) {
    ops.forEach(op => {
      this.opLog.push(op);
      if (op.type === 'stroke') this._replayStroke(op.payload);
      else if (op.type === 'clear') this._clearCanvas();
      else if (op.type === 'undo') this._applyUndo(op.payload.targetOpId);
      else if (op.type === 'redo') this._applyRedo(op.payload.targetOpId);
    });
  }

  replayOps(ops) {
    this._clearCanvas();
    this.opLog = [];
    ops.forEach(op => {
      this.opLog.push(op);
      if (op.type === 'stroke') this._replayStroke(op.payload);
      else if (op.type === 'clear') this._clearCanvas();
      else if (op.type === 'undo') this._applyUndo(op.payload.targetOpId);
      else if (op.type === 'redo') this._applyRedo(op.payload.targetOpId);
    });
  }

  //  eraser strokes replay correctly 
  _replayStroke(payload) {
    const pts = payload.points || [];
    if (pts.length === 0) return;
    const ctx = this.ctx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.strokeStyle = payload.tool === 'eraser' ? '#ffffff' : (payload.color || '#000');
    ctx.lineWidth = payload.width || 3;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  }

  _clearCanvas() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  _applyUndo(targetOpId) {
    this.opLog = this.opLog.map(op => {
      if (op.id === targetOpId) return { ...op, _undone: true };
      return op;
    });
    this._rebuildFromOpLog();
  }

  _applyRedo(targetOpId) {
    this.opLog = this.opLog.map(op => {
      if (op.id === targetOpId) {
        const copy = { ...op };
        delete copy._undone;
        return copy;
      }
      return op;
    });
    this._rebuildFromOpLog();
  }

  _rebuildFromOpLog() {
    this._clearCanvas();
    for (const op of this.opLog) {
      if (op._undone) continue;
      if (op.type === 'stroke') this._replayStroke(op.payload);
      else if (op.type === 'clear') this._clearCanvas();
    }
  }

  updateRemoteCursor(cursor) {
    let el = this.remoteCursors[cursor.userId];
    if (!el) {
      el = document.createElement('div');
      el.className = 'cursor-dot';
      el.style.position = 'absolute';
      el.style.width = '10px';
      el.style.height = '10px';
      el.style.borderRadius = '50%';
      el.style.pointerEvents = 'none';
      el.style.zIndex = 100;
      document.body.appendChild(el);
      this.remoteCursors[cursor.userId] = el;
    }
    const rect = this.canvas.getBoundingClientRect();
    el.style.left = `${rect.left + cursor.x * (rect.width / this.canvas.width) - 5}px`;
    el.style.top = `${rect.top + cursor.y * (rect.height / this.canvas.height) - 5}px`;
    el.style.background = cursor.color || '#333';
  }

  removeRemoteCursor(userId) {
    const el = this.remoteCursors[userId];
    if (el) {
      el.remove();
      delete this.remoteCursors[userId];
    }
  }
}

// Initialize
window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('c');
  window.canvasApp = new CanvasApp(canvas);

  document.getElementById('joinBtn').addEventListener('click', () => {
    const room = document.getElementById('room').value || 'default';
    const name = document.getElementById('name').value || 'User';
    joinRoom(room, name);
  });

  socket.on('remote_ops', ({ ops }) => window.canvasApp.applyRemoteOps(ops));
  socket.on('init', ({ ops }) => window.canvasApp.replayOps(ops));
  socket.on('remote_cursor', cursor => window.canvasApp.updateRemoteCursor(cursor));
  socket.on('remote_cursor_remove', ({ userId }) => window.canvasApp.removeRemoteCursor(userId));
});
