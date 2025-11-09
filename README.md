1.Setup instructions
Extract the project
Extract the ZIP file and open the folder in your terminal:
```bash
cd collaborative-canvas
npm install && npm start
in browser http://localhost:3000

2.How to test with multiple users
After running the setup commands and starting the server, open your browser and go to http://localhost:3000
. You can test the real-time collaboration by opening the same link in multiple browser tabs or in different browsers (for example, Chrome and Edge). Each tab will act as a different user. When you draw on one tab, the strokes will instantly appear on all the others in real-time.

3.known Limitations/Bugs
The application works well for real-time drawing between multiple users on the same network, but there are a few small limitations. Sometimes, if two users draw very quickly at the same time, a slight delay or overlap in strokes can happen because of network latency. The undo and redo functions are global but may not always perfectly handle conflicts if multiple users try to undo at once. Also, the current version does not save the canvas permanently — once the page is refreshed, the drawings are lost
