1.Data Flow Diagram:
User Action: A user draws on the canvas → JS captures coordinates and color.
Client Emit: The client sends a “draw” event with stroke data via WebSocket.
Server Broadcast: The Node.js server receives the event and broadcasts it to all users.
Clients Update: Every connected user’s canvas updates instantly with the same stroke.
Undo/Redo: Similar events are shared globally to maintain the same state for all.

2.WebSocket Protocol:
The communication between the client and server happens through JSON messages using a few simple event types-
draw: When a user draws a new line or stroke.
start: Marks the beginning of a stroke.
end: Marks the end of a stroke.
undo / redo: Signals a global undo or redo action.
cursor: Updates the current position of each user’s cursor for live indicators.
user-join / user-leave: Notifies when users connect or disconnect.

3.Undo/Redo Strategy:
The app keeps a shared list of drawing operations for all users. Every stroke (a continuous drag from mouse down to mouse up) is stored as a single object in this list:
*When a user presses Undo, the last stroke is removed from the global history and broadcast to all users.
*Redo restores the next stroke if available.
*The history is synchronized through the server, so everyone’s canvas updates together.

4.Performance Decision:
To keep the app smooth even when users draw quickly:
*Only small sets of coordinates are sent instead of the whole canvas.
*Drawing uses a function to render smoothly without lag.
*WebSocket messages are small and frequent, instead of sending images or large payloads.

5.Conflict Resolution:
When multiple users draw at the same time, each stroke is handled independently by the server.
If strokes overlap, the latest event simply paints over the previous one .
For undo/redo conflicts, the first user’s request is processed first and broadcast globally — other users’ undo actions are ignored until the shared state updates again.
