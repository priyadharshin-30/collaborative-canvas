// server/server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path'); // 

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, '../client')));

// Store online users
let onlineUsers = {};

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  // When a new user joins, you can optionally ask for a name
  socket.on('newUser', (username) => {
    onlineUsers[socket.id] = username || `User-${socket.id.slice(0, 4)}`;
    io.emit('updateUserList', Object.values(onlineUsers));
  });

  // When a user disconnects
  socket.on('disconnect', () => {
    console.log('A user disconnected:', socket.id);
    delete onlineUsers[socket.id];
    io.emit('updateUserList', Object.values(onlineUsers));
  });

  // Handle drawing events (if you already have this)
  socket.on('draw', (data) => {
  socket.broadcast.emit('ondraw', data);
});

});

// In-memory state: { roomId: { ops: [], cursors: {} } }
const rooms = new Map();

/**
 * Operation format (example):
 * {
 *   id: '<uuid>',
 *   type: 'stroke' | 'erase' | 'cursor' | 'clear',
 *   userId: 'socketId',
 *   payload: {...}, // depends on type
 *   timestamp: Date.now()
 * }
 *
 * Undo is represented as an operation of type 'undo' with targetOpId in payload.
 * Redo is a 'redo' op referencing the original op id.
 */

function ensureRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      ops: [],         // operation log (immutable append)
      cursors: {},     // live cursor positions per user
      users: {}        // user metadata
    });
  }
  return rooms.get(roomId);
}

io.on('connection', (socket) => {
  // On join: { roomId, userName }
  socket.on('join', (data) => {
    const { roomId = 'default', userName = 'Anon' } = data || {};
    socket.join(roomId);
    socket.roomId = roomId;
    socket.userName = userName;

    const room = ensureRoom(roomId);
    room.users[socket.id] = { id: socket.id, name: userName, color: assignColor(socket.id) };

    // Send existing ops so the new client can replay
    socket.emit('init', { ops: room.ops, users: Object.values(room.users) });

    // Notify others
    io.to(roomId).emit('user_list', Object.values(room.users));
  });

  socket.on('draw_ops', (payload) => {
    // payload: { ops: [op, op, ...] } where each op should contain id,type,userId,payload,timestamp
    const room = ensureRoom(socket.roomId || 'default');
    const ops = Array.isArray(payload.ops) ? payload.ops : [];
    // Append to room log
    ops.forEach(op => room.ops.push(op));
    // Broadcast to others (including sender optionally)
    socket.to(socket.roomId).emit('remote_ops', { ops });
  });

  socket.on('cursor', (cursor) => {
    // cursor: { x, y, pressure? }
    const room = ensureRoom(socket.roomId || 'default');
    room.cursors[socket.id] = { ...cursor, userId: socket.id, name: socket.userName, color: room.users[socket.id]?.color };
    socket.to(socket.roomId).emit('remote_cursor', room.cursors[socket.id]);
  });

  socket.on('undo', ({ targetOpId }) => {
    // Create an undo op that references targetOpId
    const room = ensureRoom(socket.roomId || 'default');
    const undoOp = {
      id: genId(),
      type: 'undo',
      userId: socket.id,
      payload: { targetOpId },
      timestamp: Date.now()
    };
    room.ops.push(undoOp);
    io.to(socket.roomId).emit('remote_ops', { ops: [undoOp] });
  });

  socket.on('redo', ({ targetOpId }) => {
    const room = ensureRoom(socket.roomId || 'default');
    const redoOp = {
      id: genId(),
      type: 'redo',
      userId: socket.id,
      payload: { targetOpId },
      timestamp: Date.now()
    };
    room.ops.push(redoOp);
    io.to(socket.roomId).emit('remote_ops', { ops: [redoOp] });
  });
  
  socket.on('draw', (data) => {
  socket.to(socket.roomId).emit('ondraw', data);
  });

  socket.on('clear_canvas', () => {
    const room = ensureRoom(socket.roomId || 'default');
    const clearOp = { id: genId(), type: 'clear', userId: socket.id, payload: {}, timestamp: Date.now() };
    room.ops.push(clearOp);
    io.to(socket.roomId).emit('remote_ops', { ops: [clearOp] });
  });

  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (room) {
      delete room.users[socket.id];
      delete room.cursors[socket.id];
      io.to(roomId).emit('user_list', Object.values(room.users));
      io.to(roomId).emit('remote_cursor_remove', { userId: socket.id });
    }
  });
});

function assignColor(id) {
  // deterministic-ish color from id
  const colors = ['#e6194b','#3cb44b','#ffe119','#4363d8','#f58231','#911eb4','#46f0f0','#f032e6'];
  const n = Math.abs(hashCode(id)) % colors.length;
  return colors[n];
}

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h<<5)-h + str.charCodeAt(i) | 0;
  return h;
}

function genId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`;
}

server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
