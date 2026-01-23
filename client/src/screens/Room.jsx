import React, { useEffect, useCallback, useState, useRef } from "react";
import { useSocket } from "../context/SocketProvider";
import Peer from "../service/peer";

const Room = () => {
    const socket = useSocket();
    const [remoteSocketId, setRemoteSocketId] = useState(null);
    const [myStream, setMyStream] = useState(null);
    const [remoteStream, setRemoteStream] = useState(null);
    const myVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);

    const handleUserJoined = useCallback(({ email, id }) => {
        console.log(`Email ${email}`);
        setRemoteSocketId(id);
    }, []);

    // Reusable function to get user media
    const getUserMediaStream = useCallback(async () => {
        try {
            // First, check if mediaDevices is supported
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                alert("Your browser doesn't support media devices. Please use a modern browser.");
                return null;
            }

            console.log("Requesting media access...");

            // Try with both video and audio first
            let stream = null;
            try {
                stream = await Promise.race([
                    navigator.mediaDevices.getUserMedia({
                        video: {
                            width: { ideal: 1280 },
                            height: { ideal: 720 }
                        },
                        audio: true
                    }),
                    new Promise((_, reject) =>
                        setTimeout(() => reject(new Error("Media access timeout")), 10000)
                    )
                ]);
                console.log("Got media stream with video and audio");
            } catch (videoError) {
                console.warn("Failed to get video, trying audio only:", videoError.message);

                // Fallback to audio only
                try {
                    stream = await Promise.race([
                        navigator.mediaDevices.getUserMedia({ video: false, audio: true }),
                        new Promise((_, reject) =>
                            setTimeout(() => reject(new Error("Audio access timeout")), 5000)
                        )
                    ]);
                    console.log("Got media stream with audio only");
                    alert("Camera not available. Connected with audio only.");
                } catch (audioError) {
                    console.error("Failed to get audio:", audioError.message);
                    throw new Error("Could not access camera or microphone. Please check permissions and ensure no other app is using them.");
                }
            }

            return stream;
        } catch (error) {
            console.error("Error accessing media devices:", error);

            // Provide user-friendly error messages
            let errorMessage = "Failed to access camera/microphone. ";

            if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
                errorMessage += "Please allow camera and microphone permissions in your browser settings.";
            } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
                errorMessage += "No camera or microphone found. Please connect a device.";
            } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
                errorMessage += "Camera/microphone is already in use by another application. Please close other apps and try again.";
            } else if (error.name === "AbortError") {
                errorMessage += "Media access was aborted. This might be due to hardware issues or the device being in use.";
            } else if (error.message.includes("timeout")) {
                errorMessage += "Request timed out. Please check your camera/microphone and try again.";
            } else {
                errorMessage += error.message;
            }

            alert(errorMessage);
            return null;
        }
    }, []);

    const sendStreams = useCallback(() => {
        if (myStream) {
            for (const track of myStream.getTracks()) {
                Peer.peer.addTrack(track, myStream);
            }
            console.log("Sent streams to peer");
        }
    }, [myStream]);

    const handleInCommingCall = useCallback(async ({ from, offer }) => {
        setRemoteSocketId(from);
        console.log("Incoming call from:", from);

        // Get user's media stream
        const stream = await getUserMediaStream();
        if (stream) {
            setMyStream(stream);

            // Add tracks to peer connection
            for (const track of stream.getTracks()) {
                Peer.peer.addTrack(track, stream);
            }
        }

        const ans = await Peer.getAnswer(offer);
        socket.emit("call:accepted", { to: from, ans });
    }, [socket, getUserMediaStream]);

    const handleCallAccepted = useCallback(({ from, ans }) => {
        Peer.setLocalDescription(ans);
        console.log("Call accepted");
        sendStreams();
    }, [sendStreams]);

    const handleCallUser = useCallback(async () => {
        const stream = await getUserMediaStream();
        if (stream) {
            setMyStream(stream);
            const offer = await Peer.getOffer();
            socket.emit("user:call", { to: remoteSocketId, offer });
        }
    }, [socket, remoteSocketId, getUserMediaStream]);

    useEffect(() => {
        socket.on("user:joined", handleUserJoined);
        socket.on("incomming:call", handleInCommingCall);
        socket.on("call:accepted", handleCallAccepted);
        return () => {
            socket.off("user:joined", handleUserJoined);
            socket.off("incomming:call", handleInCommingCall);
            socket.off("call:accepted", handleCallAccepted);
        };
    }, [socket, handleUserJoined, handleInCommingCall, handleCallAccepted]);

    useEffect(() => {
        if (myStream && myVideoRef.current) {
            myVideoRef.current.srcObject = myStream;
        }
    }, [myStream]);

    useEffect(() => {
        if (remoteStream && remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream;
        }
    }, [remoteStream]);

    // Handle incoming remote tracks
    useEffect(() => {
        const handleTrackEvent = (ev) => {
            const remoteStream = ev.streams[0];
            console.log("Got remote track:", ev.track.kind);
            setRemoteStream(remoteStream);
        };

        Peer.peer.addEventListener("track", handleTrackEvent);

        return () => {
            Peer.peer.removeEventListener("track", handleTrackEvent);
        };
    }, []);

    // Cleanup: Stop all tracks when component unmounts
    useEffect(() => {
        return () => {
            if (myStream) {
                myStream.getTracks().forEach(track => {
                    track.stop();
                    console.log(`Stopped ${track.kind} track`);
                });
            }
        };
    }, [myStream]);

    return (
        <div>
            <h1>Room</h1>
            <h4>{remoteSocketId ? "Connected" : "No one in Room"}</h4>
            {remoteSocketId && <button onClick={handleCallUser}>Call</button>}
            <div style={{ display: "flex", gap: "20px", marginTop: "20px" }}>
                {myStream && (
                    <div>
                        <h3>My Video</h3>
                        <video
                            ref={myVideoRef}
                            autoPlay
                            playsInline
                            muted
                            style={{ width: "400px", height: "400px", border: "2px solid blue" }}
                        />
                    </div>
                )}
                {remoteStream && (
                    <div>
                        <h3>Remote Video</h3>
                        <video
                            ref={remoteVideoRef}
                            autoPlay
                            playsInline
                            style={{ width: "400px", height: "400px", border: "2px solid green" }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default Room;