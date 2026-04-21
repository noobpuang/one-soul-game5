const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
// server.js
const io = new Server(server, {
    cors: {
        origin: "*", // 이 줄이 있어야 ngrok 외부 접속을 서버가 받아들입니다.
        methods: ["GET", "POST"]
    }
});

app.use(express.static(path.join(__dirname, 'public')));

// --- [변수 설정] ---
let playerInfos = {}; 
const directions = ['UP', 'LEFT', 'DOWN', 'RIGHT'];
const possibleKeys = ['W', 'A', 'S', 'D'];

let flipState = false;

// --- [핵심 수정: 30초마다 화면 반전 + 역할 재분배] ---
setInterval(() => {
    flipState = !flipState;
    console.log(">>> [SERVER] 30초 경과: 화면 반전 및 역할 재배치 시작!"); 
    
    // 1. 화면 반전 신호 전송
    io.emit('flip-screen', flipState); 

    // 2. 플레이어 역할 다시 섞기
    const ids = Object.keys(playerInfos);
    if (ids.length > 0) {
        // W, A, S, D 리스트를 무작위로 섞음
        const shuffledRoles = ['W', 'A', 'S', 'D'].sort(() => Math.random() - 0.5);
        
        ids.forEach((id, index) => {
            // 새 역할 할당
            const newRole = shuffledRoles[index % shuffledRoles.length];
            playerInfos[id].role = newRole;
            
            // 각 폰(컨트롤러)에 새 역할 정보 전송 -> 폰의 버튼이 바뀜
            io.to(id).emit('assign-role', newRole);
        });
        // [이 줄을 추가하세요!] 모든 클라이언트(PC 포함)에게 갱신된 명단을 보냅니다.
        io.emit('player-list-update', Object.values(playerInfos));
    }
}, 30000); 

// ------------------------------------------

io.on('connection', (socket) => {
    // [PC 전용]
    socket.on('join-as-pc', () => {
        socket.isPC = true;
        socket.emit('player-list-update', Object.values(playerInfos));
    });

    // [폰 전용] 접속 시 닉네임 등록
    socket.on('join-as-controller', (data) => {
        if (Object.keys(playerInfos).length < 4) {
            playerInfos[socket.id] = { nick: data.nickname, role: null };
            io.emit('player-list-update', Object.values(playerInfos));
        } else {
            socket.emit('error-message', '방이 가득 찼습니다.');
        }
    });

    // [PC에서 시작 버튼 클릭] 초기 역할 배정
    socket.on('start-game-request', () => {
        const ids = Object.keys(playerInfos);
        if (ids.length >= 1) { 
            const roles = ['W', 'A', 'S', 'D'].sort(() => Math.random() - 0.5);
            ids.forEach((id, index) => {
                const assignedRole = roles[index % roles.length];
                playerInfos[id].role = assignedRole;
                io.to(id).emit('assign-role', assignedRole);
            });
            io.emit('game-start-signal');
        }
    });

    // [폰에서 버튼 입력]
    socket.on('input', (data) => {
        const player = playerInfos[socket.id];
        if (player && player.role) {
            // 서버는 해당 플레이어의 현재 역할(role)을 확인하여 PC에 전달합니다.
            io.emit('game-input', { key: player.role, isDown: data.isDown });
        }
    });

    socket.on('disconnect', () => {
        if (playerInfos[socket.id]) {
            delete playerInfos[socket.id];
            io.emit('player-list-update', Object.values(playerInfos));
        }
    });
});

server.listen(3000, '0.0.0.0', () => {
    console.log('Server is running on port 3000');
});