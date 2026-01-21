const express = require("express");
const https = require("https");
const fs = require("fs");
const socketIO = require("socket.io");
const mediasoup = require("mediasoup");

const app = express();

// Serve static files (your HTML and client JS)
app.use(express.static("public"));

// Read SSL certificate files
const serverOptions = {
    key: fs.readFileSync('./key.pem'),
    cert: fs.readFileSync('./cert.pem')
};

const server = https.createServer(serverOptions, app);
const io = socketIO(server, {
    cors: { origin: "*" },
});

let worker;
let router;
const transports = new Map(); // Store transports here
const producers = new Map(); // Store producers here
const consumers = new Map(); // Store consumers here

(async () => {
    worker = await mediasoup.createWorker({
        rtcMinPort: 40000,
        rtcMaxPort: 49999,
    });

    console.log("✅ Worker is running");

    router = await worker.createRouter({
        mediaCodecs: [
            {
                kind: "audio",
                mimeType: "audio/opus",
                clockRate: 48000,
                channels: 2,
            },
            {
                kind: "video",
                mimeType: "video/VP8",
                clockRate: 90000,
            },
        ],
    });

    console.log("✅ Router is ready");
})();

io.on("connection", (socket) => {
    console.log("🟢 Client Connected:", socket.id);

    socket.on("getRtpCapabilities", (data, cb) => {
        // If the first argument is a function, it means (cb) was sent.
        // If the second is a function, it means (data, cb) was sent.
        if (typeof data === "function") {
            cb = data;
        }
        cb(router.rtpCapabilities);
    });

    socket.on("createWebRtcTransport", async (data, cb) => {
        if (typeof data === "function") {
            cb = data;
        }
        try {
            const transport = await router.createWebRtcTransport({
                listenIps: [
                    {
                        ip: "0.0.0.0",
                        announcedIp: "192.168.1.42", // Replace with your local IP
                    },
                ],
                enableUdp: true,
                enableTcp: true,
                preferUdp: true,
            });

            console.log("🚚 Transport Created:", transport.id);

            // Store the transport
            transports.set(transport.id, transport);

            cb({
                id: transport.id,
                iceParameters: transport.iceParameters,
                iceCandidates: transport.iceCandidates,
                dtlsParameters: transport.dtlsParameters,
            });
        } catch (error) {
            console.error("Error creating transport:", error);
            cb({ error: error.message });
        }
    });

    socket.on("connectTransport", async ({ transportId, dtlsParameters }, cb) => {
        const transport = transports.get(transportId);
        if (!transport) {
            return cb({ error: "Transport not found" });
        }

        try {
            await transport.connect({ dtlsParameters });
            console.log("🔗 Transport Connected:", transportId);
            cb({ connected: true });
        } catch (error) {
            console.error("Error connecting transport:", error);
            cb({ error: error.message });
        }
    });

    socket.on("produce", async ({ transportId, kind, rtpParameters }, cb) => {
        const transport = transports.get(transportId);
        if (!transport) return cb({ error: "Transport not found" });

        try {
            const producer = await transport.produce({ kind, rtpParameters });
            console.log(`🎬 Producer created: ${kind}, id=${producer.id}`);

            producers.set(producer.id, producer);

            cb({ id: producer.id });
        } catch (error) {
            console.error("Error producing:", error);
            cb({ error: error.message });
        }
    });

    socket.on("consume", async ({ transportId, producerId, rtpCapabilities }, cb) => {
        const transport = transports.get(transportId);
        if (!transport) return cb({ error: "Transport not found" });

        if (!router.canConsume({ producerId, rtpCapabilities })) {
            return cb({ error: "Cannot consume" });
        }

        try {
            const consumer = await transport.consume({
                producerId,
                rtpCapabilities,
                paused: false,
            });

            console.log(`🎯 Consumer created: id=${consumer.id}, producer=${producerId}`);
            consumers.set(consumer.id, consumer);

            cb({
                id: consumer.id,
                producerId: producerId,
                kind: consumer.kind,
                rtpParameters: consumer.rtpParameters,
            });
        } catch (error) {
            console.error("Error consuming:", error);
            cb({ error: error.message });
        }
    });

    socket.on("disconnect", () => {
        console.log("🔴 Client Disconnected:", socket.id);
    });
});

server.listen(3000, () => {
    console.log("🚀 Server is running on https://192.168.1.42:3000");
    console.log("⚠️  Remember to accept the self-signed certificate in your browser!");
});