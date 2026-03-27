const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// UI Elements
const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const liveScoreEl = document.getElementById('live-score');
const finalScoreEl = document.getElementById('final-score');
const bestScoreEl = document.getElementById('best-score');
const lbBestEl = document.getElementById('lb-best');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');

// NEW: Create Pause UI dynamically if not in HTML
let pauseScreen = document.getElementById('pause-screen');
if (!pauseScreen) {
    pauseScreen = document.createElement('div');
    pauseScreen.id = 'pause-screen';
    pauseScreen.className = 'screen hidden';
    pauseScreen.innerHTML = '<h2>PAUSED</h2><p>Tap to Resume</p>';
    document.getElementById('game-container').appendChild(pauseScreen);
}

// Game State
let frames = 0;
let score = 0;
let bestScore = localStorage.getItem('neonFlapBest') || 0;
let currentState = 'START'; 
let animationId;

// Physics & Dimensions
const gravity = 0.25;
const jumpStrength = -5.5;
const pipeWidth = 60;
let currentPipeGap = 160;
let currentPipeSpeed = 3;

// Set Canvas Size
let logicalWidth, logicalHeight;
function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    logicalWidth = rect.width;
    logicalHeight = rect.height;
    canvas.width = logicalWidth * dpr;
    canvas.height = logicalHeight * dpr;
    canvas.style.width = logicalWidth + 'px';
    canvas.style.height = logicalHeight + 'px';
    ctx.scale(dpr, dpr);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// --- Audio Engine ---
const AudioContext = window.AudioContext || window.webkitAudioContext;
let audioCtx;

function initAudio() {
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSound(type) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    if (type === 'jump') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(600, audioCtx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.1);
    } else if (type === 'score') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(800, audioCtx.currentTime);
        osc.frequency.setValueAtTime(1200, audioCtx.currentTime + 0.05);
        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.1);
    } else if (type === 'crash') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.3);
        gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
    }
}

// --- Game Entities ---
const bird = {
    x: logicalWidth / 3,
    y: logicalHeight / 2,
    radius: 12,
    velocity: 0,
    rotation: 0,
    draw() {
        ctx.save();
        ctx.translate(this.x, this.y);
        // Rotate bird based on velocity
        this.rotation = Math.min(Math.PI / 4, Math.max(-Math.PI / 4, this.velocity * 0.1));
        ctx.rotate(this.rotation);
        
        ctx.beginPath();
        ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#00ff88';
        ctx.shadowBlur = 15;
        ctx.shadowColor = '#00ff88';
        ctx.fill();
        ctx.closePath();
        ctx.restore();
    },
    update() {
        this.velocity += gravity;
        this.y += this.velocity;

        if (this.y + this.radius >= logicalHeight) {
            this.y = logicalHeight - this.radius;
            triggerGameOver();
        }
        if (this.y - this.radius <= 0) {
            triggerGameOver();
        }
    },
    flap() {
        this.velocity = jumpStrength;
        playSound('jump');
    }
};

const pipes = {
    items: [],
    draw() {
        ctx.fillStyle = '#ff3366';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ff3366';
        for (let p of this.items) {
            ctx.fillRect(p.x, 0, pipeWidth, p.top);
            ctx.fillRect(p.x, canvas.height - p.bottom, pipeWidth, p.bottom);
        }
        ctx.shadowBlur = 0;
    },
    update() {
        if (frames % 100 === 0) {
            let maxPos = logicalHeight - 50 - currentPipeGap;
            let topHeight = Math.max(50, Math.random() * maxPos);
            let bottomHeight = logicalHeight - topHeight - currentPipeGap;
            
            this.items.push({
                x: logicalWidth,
                top: topHeight,
                bottom: bottomHeight,
                passed: false
            });
        }

        for (let i = 0; i < this.items.length; i++) {
            let p = this.items[i];
            p.x -= currentPipeSpeed;

            if (bird.x + bird.radius > p.x && bird.x - bird.radius < p.x + pipeWidth) {
                if (bird.y - bird.radius < p.top || bird.y + bird.radius > logicalHeight - p.bottom) {
                    triggerGameOver();
                }
            }

            if (p.x + pipeWidth < bird.x && !p.passed) {
                score++;
                p.passed = true;
                liveScoreEl.innerText = score;
                playSound('score');
                
                // DIFFICULTY SCALING: Faster speed and smaller gaps
                if (score % 5 === 0) {
                    currentPipeSpeed += 0.3;
                    currentPipeGap = Math.max(120, currentPipeGap - 5);
                }
            }
        }
        this.items = this.items.filter(p => p.x + pipeWidth > 0);
    },
    reset() {
        this.items = [];
        currentPipeSpeed = 3;
        currentPipeGap = 160;
    }
};

// --- Game Flow ---
function drawBackground() {
    ctx.fillStyle = '#121216';
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);
    
    // Parallax stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    for(let i=0; i<30; i++) {
        let starX = (i * 150 - frames * (i % 3 + 1) * 0.2) % logicalWidth;
        if (starX < 0) starX += logicalWidth;
        ctx.fillRect(starX, (i * 77) % logicalHeight, 2, 2);
    }
}

function togglePause() {
    if (currentState === 'PLAYING') {
        currentState = 'PAUSED';
        pauseScreen.classList.remove('hidden');
        cancelAnimationFrame(animationId);
    } else if (currentState === 'PAUSED') {
        currentState = 'PLAYING';
        pauseScreen.classList.add('hidden');
        loop();
    }
}

function loop() {
    if (currentState === 'PLAYING') {
        drawBackground();
        pipes.update();
        pipes.draw();
        bird.update();
        bird.draw();
        frames++;
        animationId = requestAnimationFrame(loop);
    }
}

function startGame() {
    initAudio(); 
    currentState = 'PLAYING';
    bird.y = logicalHeight / 2;
    bird.velocity = 0;
    pipes.reset();
    score = 0;
    frames = 0;
    
    liveScoreEl.innerText = score;
    liveScoreEl.classList.remove('hidden');
    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    
    bird.flap();
    loop();
}

function triggerGameOver() {
    currentState = 'GAMEOVER';
    playSound('crash');
    cancelAnimationFrame(animationId);
    
    if (score > bestScore) {
        bestScore = score;
        localStorage.setItem('neonFlapBest', bestScore);
    }
    
    liveScoreEl.classList.add('hidden');
    finalScoreEl.innerText = score;
    bestScoreEl.innerText = bestScore;
    lbBestEl.innerText = bestScore;
    gameOverScreen.classList.remove('hidden');
}

function handleInput(e) {
    if (e.type === 'touchstart') e.preventDefault(); 
    if (e.type === 'keydown' && (e.key === 'p' || e.key === 'P')) {
        togglePause();
        return;
    }
    if (e.type === 'keydown' && e.code !== 'Space') return;

    if (currentState === 'PLAYING') {
        bird.flap();
    } else if (currentState === 'PAUSED') {
        togglePause();
    }
}

window.addEventListener('keydown', handleInput);
canvas.addEventListener('mousedown', handleInput);
canvas.addEventListener('touchstart', handleInput, { passive: false });
pauseScreen.addEventListener('click', togglePause);
startBtn.addEventListener('click', startGame);
restartBtn.addEventListener('click', startGame);

// Initial Frame
drawBackground();
bird.draw();