import * as mediasoupClient from "mediasoup-client";
import { io } from "socket.io-client";

const socket = io("https://192.168.1.42:3000");

// Global container
const appContainer = document.getElementById("app");
appContainer.innerHTML = `
  <h1>MediaSoup SFU Test</h1>
  <div style="display: flex; gap: 20px;">
    <div>
      <h3>Local Stream</h3>
      <video id="localVideo" autoplay playsinline muted style="width: 300px; border: 2px solid blue;"></video>
    </div>
    <div>
      <h3>Remote Stream (Loopback)</h3>
      <div id="remoteVideos"></div>
    </div>
  </div>
  <div style="margin-top: 20px;">
    <button id="startBtn" style="padding: 10px 20px; font-size: 16px;">Start Test</button>
    <p id="status">Click "Start Test" to begin</p>
  </div>
`;

let device;
let sendTransport;
let recvTransport;

// Helper to promisify socket requests
const request = (type, data = {}) => {
  return new Promise((resolve) => {
    socket.emit(type, data, resolve);
  });
};

async function init() {
  const statusEl = document.getElementById("status");

  try {
    console.log("🚀 Starting initialization...");
    statusEl.textContent = "🚀 Initializing...";

    // Check if mediaDevices is available
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Your browser doesn't support getUserMedia or the page is not served over HTTPS/localhost");
    }

    // 1. Get RTP Capabilities
    statusEl.textContent = "📡 Getting RTP capabilities...";
    const rtpCapabilities = await request("getRtpCapabilities");
    console.log("🎯 RTP Capabilities:", rtpCapabilities);

    // 2. Load Device
    statusEl.textContent = "📱 Loading device...";
    device = new mediasoupClient.Device();
    await device.load({ routerRtpCapabilities: rtpCapabilities });
    console.log("✅ Device loaded");

    // 3. Create Send Transport
    statusEl.textContent = "🚀 Creating send transport...";
    const sendTransportData = await request("createWebRtcTransport");
    sendTransport = device.createSendTransport(sendTransportData);

    sendTransport.on("connect", async ({ dtlsParameters }, callback, errback) => {
      try {
        await request("connectTransport", {
          transportId: sendTransport.id,
          dtlsParameters,
        });
        callback();
      } catch (error) {
        errback(error);
      }
    });

    sendTransport.on("produce", async ({ kind, rtpParameters }, callback, errback) => {
      try {
        const { id } = await request("produce", {
          transportId: sendTransport.id,
          kind,
          rtpParameters,
        });
        callback({ id });
      } catch (error) {
        errback(error);
      }
    });

    console.log("🚀 Send Transport ready");

    // 4. Create Receive Transport
    statusEl.textContent = "📥 Creating receive transport...";
    const recvTransportData = await request("createWebRtcTransport");
    recvTransport = device.createRecvTransport(recvTransportData);

    recvTransport.on("connect", async ({ dtlsParameters }, callback, errback) => {
      try {
        await request("connectTransport", {
          transportId: recvTransport.id,
          dtlsParameters,
        });
        callback();
      } catch (error) {
        errback(error);
      }
    });

    console.log("📄 Recv Transport ready");

    // 5. Get User Media and Produce
    statusEl.textContent = "🎥 Accessing camera and microphone...";
    const stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });

    const localVideo = document.getElementById("localVideo");
    localVideo.srcObject = stream;

    statusEl.textContent = "📤 Publishing streams...";
    const producers = [];
    for (const track of stream.getTracks()) {
      const producer = await sendTransport.produce({ track });
      producers.push(producer);
      console.log(`🎬 Producing ${producer.kind}, ID: ${producer.id}`);
    }

    // 6. Consume (Loopback)
    statusEl.textContent = "📥 Consuming streams (loopback test)...";
    for (const producer of producers) {
      if (producer.kind === 'video') {
        await consumeProducer(producer.id);
      }
      if (producer.kind === 'audio') {
        await consumeProducer(producer.id);
      }
    }

    statusEl.textContent = "✅ All done! You should see your video looped back.";
    statusEl.style.color = "green";

  } catch (error) {
    console.error("❌ Error during initialization:", error);
    statusEl.textContent = `❌ Error: ${error.message}`;
    statusEl.style.color = "red";
  }
}

async function consumeProducer(producerId) {
  const { rtpCapabilities } = device;

  const consumerData = await request("consume", {
    transportId: recvTransport.id,
    producerId,
    rtpCapabilities,
  });

  const { id, kind, rtpParameters } = consumerData;

  const consumer = await recvTransport.consume({
    id,
    producerId,
    kind,
    rtpParameters,
  });

  const stream = new MediaStream();
  stream.addTrack(consumer.track);

  if (kind === 'video') {
    const videoEl = document.createElement("video");
    videoEl.srcObject = stream;
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.style.width = "300px";
    videoEl.style.border = "2px solid red";
    document.getElementById("remoteVideos").appendChild(videoEl);
  } else if (kind === 'audio') {
    const audioEl = document.createElement("audio");
    audioEl.srcObject = stream;
    audioEl.autoplay = true;
    document.getElementById("remoteVideos").appendChild(audioEl);
  }

  console.log(`✅ Consuming ${kind}: ${id}`);
}

// Socket connection status
socket.on("connect", () => {
  console.log("✅ Connected to server");
  document.getElementById("status").textContent = "✅ Connected to server - Click 'Start Test'";
});

socket.on("disconnect", () => {
  console.log("❌ Disconnected from server");
  document.getElementById("status").textContent = "❌ Disconnected from server";
});

socket.on("connect_error", (error) => {
  console.error("❌ Connection error:", error);
  document.getElementById("status").textContent = "❌ Connection error: " + error.message;
});

// Start button handler
document.getElementById("startBtn").addEventListener("click", () => {
  document.getElementById("startBtn").disabled = true;
  init();
});