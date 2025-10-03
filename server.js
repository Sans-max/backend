const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*", // En producción cambia a tu dominio de Vercel
    methods: ["GET", "POST"]
  }
});

// Estado del juego
const gameState = {
  players: [],
  calledWords: [],
  allWords: [],
  gameStarted: false,
  maxPlayers: 20
};

// Configuración CORS para Express
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  next();
});

// Ruta de salud para verificar que el servidor funciona
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    players: gameState.players.length,
    gameStarted: gameState.gameStarted
  });
});

// WebSocket connections
io.on('connection', (socket) => {
  console.log('🔌 Nuevo cliente conectado:', socket.id);

  // Enviar estado actual al nuevo jugador
  socket.emit('gameState', gameState);

  // Jugador se une al juego
  socket.on('playerJoin', (data) => {
    const { playerName, isHost } = data;
    
    if (gameState.players.length >= gameState.maxPlayers) {
      socket.emit('gameFull', { message: 'El juego está lleno (Máximo 20 jugadores)' });
      return;
    }

    // Evitar nombres duplicados
    const existingPlayer = gameState.players.find(p => p.name === playerName);
    if (existingPlayer && !isHost) {
      socket.emit('nameTaken', { message: 'Este nombre ya está en uso' });
      return;
    }

    const player = {
      id: socket.id,
      name: playerName,
      isHost: isHost || false,
      joinedAt: new Date()
    };

    gameState.players.push(player);
    
    console.log(`🎮 Jugador unido: ${playerName} (${gameState.players.length}/${gameState.maxPlayers})`);
    
    // Notificar a todos los jugadores
    io.emit('playersUpdate', {
      count: gameState.players.length,
      players: gameState.players.map(p => p.name)
    });

    // Enviar confirmación al jugador
    socket.emit('joinSuccess', { playerName, isHost });
    
    // Si es host, enviar estado completo
    if (isHost) {
      socket.emit('hostGameState', gameState);
    }
  });

  // Host inicia el juego
  socket.on('startGame', (data) => {
    const { words } = data;
    const player = gameState.players.find(p => p.id === socket.id);
    
    if (player && player.isHost) {
      gameState.allWords = words;
      gameState.calledWords = [];
      gameState.gameStarted = true;
      
      console.log('🎲 Juego iniciado con palabras:', words.length);
      
      io.emit('gameStarted', { 
        words: gameState.allWords,
        calledWords: gameState.calledWords
      });
    }
  });

  // Llamar palabra
  socket.on('callWord', (data) => {
    const { word } = data;
    const player = gameState.players.find(p => p.id === socket.id);
    
    if (player && player.isHost && gameState.gameStarted) {
      if (!gameState.calledWords.includes(word)) {
        gameState.calledWords.push(word);
        
        console.log(`📢 Palabra llamada: ${word}`);
        
        io.emit('wordCalled', { 
          word: word,
          calledBy: player.name
        });
        
        // Enviar lista actualizada de palabras llamadas
        io.emit('calledWordsUpdate', gameState.calledWords);
      }
    }
  });

  // Jugador marca celda
  socket.on('markCell', (data) => {
    const { playerName, word } = data;
    
    io.emit('cellMarked', {
      player: playerName,
      word: word
    });
  });

  // Jugador grita BINGO
  socket.on('bingo', (data) => {
    const { playerName } = data;
    
    console.log(`🎉 ¡BINGO! por ${playerName}`);
    
    io.emit('bingoCalled', {
      player: playerName,
      timestamp: new Date()
    });
  });

  // Jugador abandona el juego
  socket.on('playerLeave', (data) => {
    const { playerName } = data;
    
    gameState.players = gameState.players.filter(p => p.name !== playerName);
    
    console.log(`👋 Jugador abandonó: ${playerName}`);
    
    io.emit('playersUpdate', {
      count: gameState.players.length,
      players: gameState.players.map(p => p.name)
    });
  });

  // Desconexión
  socket.on('disconnect', () => {
    const player = gameState.players.find(p => p.id === socket.id);
    
    if (player) {
      gameState.players = gameState.players.filter(p => p.id !== socket.id);
      
      console.log(`❌ Cliente desconectado: ${player.name}`);
      
      io.emit('playersUpdate', {
        count: gameState.players.length,
        players: gameState.players.map(p => p.name)
      });
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 Servidor WebSocket corriendo en puerto ${PORT}`);
  console.log(`🎯 Máximo de jugadores: ${gameState.maxPlayers}`);
});