// server.js

require("dotenv").config();

const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);

// ✅ Middleware
app.use(express.json());
app.use(cors());

// ✅ Socket.IO
const io = new Server(server, {
  cors: { origin: "*" }
});

// =======================
// 🗄️ MongoDB Models
// =======================

// Latest location (1 per device)
const latestSchema = new mongoose.Schema({
  deviceId: { type: String, index: true },
  lat: Number,
  lng: Number,
  speed: Number,
  timestamp: Date,
  updatedAt: { type: Date, default: Date.now }
});

const LatestLocation = mongoose.model("LatestLocation", latestSchema);

// History (optional)
const historySchema = new mongoose.Schema({
  deviceId: String,
  lat: Number,
  lng: Number,
  speed: Number,
  timestamp: Date
});

// Auto delete after 24 hours
historySchema.index({ timestamp: 1 }, { expireAfterSeconds: 86400 });

const LocationHistory = mongoose.model("LocationHistory", historySchema);

// =======================
// 🔌 Socket.IO Connection
// =======================
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  socket.on("join-device", (deviceId) => {
    socket.join(deviceId);
  });

  socket.on("disconnect", () => {
    console.log("Client disconnected");
  });
});

// =======================
// 📡 Webhook Endpoint
// =======================
app.post("/api/gps/webhook", async (req, res) => {
  try {
    const data = req.body;

    // 🔐 Optional security
    const token = req.headers.authorization;
    if (token && token !== "Bearer SECRET") {
      return res.sendStatus(403);
    }

    // 🧠 Parse OwnTracks format
    const location = {
      deviceId: data.tid || "unknown",
      lat: data.lat,
      lng: data.lon,
      speed: data.vel || 0,
      timestamp: new Date(data.tst * 1000)
    };

    if (!location.lat || !location.lng) {
      return res.sendStatus(400);
    }

    console.log("📍", location);

    // =======================
    // 🗄️ Save Latest (update)
    // =======================
    await LatestLocation.updateOne(
      { deviceId: location.deviceId },
      location,
      { upsert: true }
    );

    // =======================
    // 📚 Save History (optional)
    // =======================
    await LocationHistory.create(location);

    // =======================
    // 🔥 Real-time emit
    // =======================
    io.to(location.deviceId).emit("location-update", location);

    res.sendStatus(200);
  } catch (err) {
    console.error(err);
    res.sendStatus(500);
  }
});

// =======================
// ❤️ Health Check
// =======================
app.get("/", (req, res) => {
  res.send("GPS Tracking Server Running 🚀");
});

// =======================
// 🚀 Start Server
// =======================
const PORT = process.env.PORT || 5000;

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");

    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch(err => console.error(err));