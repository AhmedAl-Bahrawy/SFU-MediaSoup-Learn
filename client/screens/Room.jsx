import React, { useEffect, useCallback, useState, useRef } from "react";
import { useSocket } from "../context/SocketProvider";

const Room = () => {
    const socket = useSocket();
    const [remoteSocketId, setRemoteSocketId] = useState(null);
    const [myStream, setMyStream] = useState(null);
    const myVideoRef = useRef(null);

    const handleUserJoined = useCallback(({ email, id }) => {
        console.log(`Email ${email}`);
        setRemoteSocketId(id);
    }, []);

    const handleCallUser = useCallback(async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        setMyStream(stream);
    }, [socket, remoteSocketId]);

    useEffect(() => {
        socket.on("user:joined", handleUserJoined);
        return () => {
            socket.off("user:joined", handleUserJoined);
        };
    }, [socket, handleUserJoined]);

    useEffect(() => {
        if (myStream && myVideoRef.current) {
            myVideoRef.current.srcObject = myStream;
        }
    }, [myStream]);

    return (
        <div>
            <h1>Room</h1>
            <h4>{remoteSocketId ? "Connected" : "No one in Room"}</h4>
            {remoteSocketId && <button onClick={handleCallUser}>Call</button>}
            {myStream && (
                <video
                    ref={myVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ width: "400px", height: "400px" }}
                />
            )}
        </div>
    );
};

export default Room;