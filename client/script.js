const socket = io();
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

// Ask for a name when joining
const username = prompt("Enter your name:");
socket.emit('newUser', username);

// Update online users list
socket.on('updateUserList', (users) => {
  const usersDiv = document.getElementById('onlineUsers');
  usersDiv.innerHTML = '<strong>Online:</strong><br>' + users.join('<br>');
});

// Basic drawing state
let drawing = false;
let currentTool = 'brush';
let currentColor = '#000000';
let currentSize = 3;

// Remote cursors map 
const remoteCursors = {};

//  get accurate position 
function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height)
  };
}

// Drawing functions 
function startDrawing(e) {
  drawing = true;
  const pos = getCanvasCoords(e);
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y);

  socket.emit('draw', {
    type: 'start',
    x: pos.x,
    y: pos.y,
    color: currentColor,
    size: currentSize,
    tool: currentTool
  });
}

function draw(e) {
  if (!drawing) return;
  const pos = getCanvasCoords(e);
  ctx.strokeStyle = currentTool === 'eraser' ? '#ffffff' : currentColor;
  ctx.lineWidth = currentSize;
  ctx.lineCap = 'round';
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();

  // Emit for real-time sync (continuous strokes)
  socket.emit('draw', {
    type: 'draw',
    x: pos.x,
    y: pos.y,
    color: currentColor,
    size: currentSize,
    tool: currentTool
  });

  // Emit cursor movement
  socket.emit('cursor', { x: pos.x, y: pos.y });
}

function stopDrawing() {
  if (!drawing) return;
  drawing = false;
  socket.emit('draw', { type: 'end' });
}

// Event Listeners for local drawing 
canvas.addEventListener('mousedown', startDrawing);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', stopDrawing);
canvas.addEventListener('mouseleave', stopDrawing);

// Socket: handle remote draw events 
socket.on('ondraw', (data) => {
  ctx.strokeStyle = data.tool === 'eraser' ? '#ffffff' : data.color;
  ctx.lineWidth = data.size;
  ctx.lineCap = 'round';

  if (data.type === 'start') {
    ctx.beginPath();
    ctx.moveTo(data.x, data.y);
  } else if (data.type === 'draw') {
    ctx.lineTo(data.x, data.y);
    ctx.stroke();
  } else if (data.type === 'end') {
    ctx.closePath();
  }
});

//  Remote Cursor Handling 
socket.on('remote_cursor', (data) => {
  let cursorEl = remoteCursors[data.userId];
  if (!cursorEl) {
    cursorEl = document.createElement('div');
    cursorEl.classList.add('remote-cursor');
    cursorEl.style.position = 'absolute';
    cursorEl.style.width = '10px';
    cursorEl.style.height = '10px';
    cursorEl.style.borderRadius = '50%';
    cursorEl.style.pointerEvents = 'none';
    cursorEl.style.backgroundColor = data.color || 'red';
    cursorEl.innerText = data.name ? data.name[0].toUpperCase() : '?';
    document.body.appendChild(cursorEl);
    remoteCursors[data.userId] = cursorEl;
  }
  cursorEl.style.left = data.x + 'px';
  cursorEl.style.top = data.y + 'px';
});

socket.on('remote_cursor_remove', ({ userId }) => {
  const cursorEl = remoteCursors[userId];
  if (cursorEl) {
    cursorEl.remove();
    delete remoteCursors[userId];
  }
});

// Online User List
socket.on('user_list', (users) => {
  const listDiv = document.getElementById('userList');
  if (!listDiv) return;
  listDiv.innerHTML = `<h4>Online Users</h4>` +
    users.map(u => `<div class="user-item" style="color:${u.color}">${u.name}</div>`).join('');
});

// Tool/Color Controls 
document.getElementById('brushBtn')?.addEventListener('click', () => currentTool = 'brush');
document.getElementById('eraserBtn')?.addEventListener('click', () => currentTool = 'eraser');
document.getElementById('color')?.addEventListener('input', (e) => currentColor = e.target.value);
document.getElementById('width')?.addEventListener('input', (e) => currentSize = parseInt(e.target.value, 10));
