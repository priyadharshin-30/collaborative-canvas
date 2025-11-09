const SERVER = "http://localhost:3000";
const socket = io(SERVER, { autoConnect: false });

// Simple ping measurement
let lastPingTs = 0;
function ping() {
  lastPingTs = Date.now();
  socket.emit('ping_check', { t: lastPingTs });
}
socket.on('pong_check', ({ t }) => {
  const now = Date.now();
  const rtt = now - t;
  document.getElementById('latency').innerText = `${rtt} ms`;
});

// wrapper to easily send draw ops
function joinRoom(roomId, name) {
  socket.connect();
  socket.emit('join', { roomId, userName: name });
}

socket.on('init', ({ ops, users }) => {
  // initial replay
  console.log('INIT:', ops.length, 'ops');
  window.canvasApp && window.canvasApp.replayOps(ops);
  updateUserList(users);
});

socket.on('remote_ops', ({ ops }) => {
  // apply incoming ops
  window.canvasApp && window.canvasApp.applyRemoteOps(ops);
});

socket.on('user_list', (users) => updateUserList(users));
socket.on('remote_cursor', (cursor) => window.canvasApp && window.canvasApp.updateRemoteCursor(cursor));
socket.on('remote_cursor_remove', ({ userId }) => window.canvasApp && window.canvasApp.removeRemoteCursor(userId));

function updateUserList(users) {
  const ul = document.getElementById('users');
  ul.innerHTML = '';
  users.forEach(u => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'cursor-dot';
    dot.style.background = u.color || '#333';
    li.appendChild(dot);
    li.appendChild(document.createTextNode(u.name || u.id));
    ul.appendChild(li);
  });
}
