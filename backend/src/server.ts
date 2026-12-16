
import express from "express";
import { createServer } from "node:http";
import { attachSynchronization } from "./modules/synchronization/synchronization.server.js";

const app = express();

const PORT = Number(process.env.PORT) || 5000;

app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "SyncDoc backend is running",
  });
});

const server = createServer(app);

// Attach the Yjs WebSocket synchronization engine.
attachSynchronization(server);

server.listen(PORT, () => {
  console.log(`SyncDoc backend running on port ${PORT}`);
  console.log(`Health endpoint: http://localhost:${PORT}/api/health`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}/sync/:documentId`);
});
