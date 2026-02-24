document.addEventListener('DOMContentLoaded', () => {
    // Register Service Worker
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('./sw.js');
        });
    }

    const drawBtn = document.getElementById('draw-btn');
    const resetBtn = document.getElementById('reset-btn');
    const historyBtn = document.getElementById('history-btn');
    const closeHistoryBtn = document.getElementById('close-history-btn');
    const minNumInput = document.getElementById('min-num');
    const maxNumInput = document.getElementById('max-num');
    const currentNumberSpan = document.getElementById('current-number');
    const bingoBall = document.getElementById('bingo-ball');
    
    // New Elements
    const cageContainer = document.getElementById('cage-container');
    const drawnBallContainer = document.getElementById('drawn-ball-container');
    const tinyBallsContainer = document.getElementById('tiny-balls');
    
    const historyOverlay = document.getElementById('history-overlay');
    const historyList = document.getElementById('history-list');

    const speedBtns = document.querySelectorAll('.speed-btn');

    let drawnNumbers = [];
    let isDrawing = false;
    let availableNumbers = [];
    let currentSpeed = 'normal';
    
    // Speed configurations { maxTicks, interval, cssSpinDuration }
    const speedConfig = {
        'fast': { ticks: 20, intervalMs: 30, spinDuration: '0.1s' },
        'normal': { ticks: 40, intervalMs: 50, spinDuration: '0.25s' },
        'slow': { ticks: 60, intervalMs: 80, spinDuration: '0.5s' }
    };

    // Setup Web Audio API
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    function playTickSound() {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(800, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1400, audioCtx.currentTime + 0.05);
        
        gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.05);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.05);
    }

    function playWinSound() {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const freqs = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
        
        freqs.forEach((freq, idx) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'square';
            
            const startTime = audioCtx.currentTime + (idx * 0.08);
            osc.frequency.setValueAtTime(freq, startTime);
            
            gain.gain.setValueAtTime(0, startTime);
            gain.gain.linearRampToValueAtTime(0.1, startTime + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.4);
            
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start(startTime);
            osc.stop(startTime + 0.4);
        });
    }

    function initAvailableNumbers() {
        const min = parseInt(minNumInput.value) || 1;
        const max = parseInt(maxNumInput.value) || 75;
        
        if (min >= max) {
            alert('最大值必須大於最小值');
            return false;
        }

        availableNumbers = [];
        for (let i = min; i <= max; i++) {
            if (!drawnNumbers.includes(i)) {
                availableNumbers.push(i);
            }
        }
        
        // Refresh the tiny balls whenever range is verified or draw is finished
        createTinyBalls();
        
        return true;
    }

    function createTinyBalls() {
        tinyBallsContainer.innerHTML = '';
        const ballColors = ['#ff5252', '#448aff', '#69f0ae', '#ffd740', '#e040fb', '#ffab40', '#ffffff'];
        
        // Render 30 to 45 balls max to not overcrowd the cage visually
        const ballsToShow = availableNumbers.slice(0, 40);
        
        ballsToShow.forEach((num, idx) => {
            const ball = document.createElement('div');
            ball.className = 'tiny-ball';
            ball.textContent = num;
            ball.style.background = ballColors[idx % ballColors.length];
            
            // The radius of the cage is ~85 (170/2), the tiny ball is 13 (26/2)
            // So available radius distance is about 65
            const maxRadius = 60; 
            const angle = Math.random() * Math.PI * 2;
            const dist = Math.random() * maxRadius;
            
            // Center is at 85
            const x = 85 - 13 + Math.cos(angle) * dist;
            const y = 85 - 13 + Math.sin(angle) * dist;
            
            ball.style.left = `${x}px`;
            ball.style.top = `${y}px`;
            
            // Randomize tumbling behavior for CSS
            ball.style.animationDelay = `${Math.random() * 0.4}s`;
            ball.style.animationDuration = `${0.3 + Math.random() * 0.3}s`;
            ball.style.transform = `rotate(${Math.random() * 360}deg)`;

            tinyBallsContainer.appendChild(ball);
        });
    }

    // Call it initially when page loads
    initAvailableNumbers();

    // Catch changes to max min numbers to refresh cage if user finishes typing
    minNumInput.addEventListener('change', initAvailableNumbers);
    maxNumInput.addEventListener('change', initAvailableNumbers);

    speedBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (isDrawing) return; // Prevent changing speed while drawing
            speedBtns.forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentSpeed = e.target.getAttribute('data-speed');
            
            // Apply CSS speed logic manually
            const spinAnimDuration = speedConfig[currentSpeed].spinDuration;
            document.documentElement.style.setProperty('--spin-duration', spinAnimDuration);
        });
    });

    drawBtn.addEventListener('click', () => {
        if (isDrawing) return;
        
        if (!initAvailableNumbers()) return;

        if (availableNumbers.length === 0) {
            alert('指定範圍內的所有號碼已抽完！');
            return;
        }
        
        isDrawing = true;
        
        // Hide previously drawn (if any) and reset classes
        drawnBallContainer.classList.add('hidden');
        drawnBallContainer.classList.remove('show');
        
        // Start Crank animation
        cageContainer.classList.add('cranking');
        
        let ticks = 0;
        const config = speedConfig[currentSpeed];
        const maxTicks = config.ticks; // Rolling duration
        const intervalMs = config.intervalMs;
        
        const interval = setInterval(() => {
            // Tick sound during spinning
            if (ticks % 3 === 0) playTickSound();
            ticks++;
            
            if (ticks >= maxTicks) {
                clearInterval(interval);
                finishDraw();
            }
        }, intervalMs);
    });

    function finishDraw() {
        const finalIndex = Math.floor(Math.random() * availableNumbers.length);
        const finalNumber = availableNumbers[finalIndex];
        
        drawnNumbers.push(finalNumber);
        currentNumberSpan.textContent = finalNumber;
        
        // Stop turning the cage
        cageContainer.classList.remove('cranking');
        
        // Display drawn ball with a pop-out animation
        drawnBallContainer.classList.remove('hidden');
        
        // Force reflow and trigger show animation
        void drawnBallContainer.offsetWidth;
        drawnBallContainer.classList.add('show');
        
        // Pop scaling for the big ball itself
        currentNumberSpan.classList.remove('pop');
        void currentNumberSpan.offsetWidth;
        currentNumberSpan.classList.add('pop');
        
        playWinSound();
        isDrawing = false;
        
        updateHistoryUI();
        
        // Rerender tiny balls minus the drawn one
        createTinyBalls();
    }

    function updateHistoryUI() {
        historyList.innerHTML = '';
        // Display newest numbers first
        const reversedList = [...drawnNumbers].reverse();
        reversedList.forEach(num => {
            const item = document.createElement('div');
            item.className = 'history-item';
            item.textContent = num;
            historyList.appendChild(item);
        });
    }

    resetBtn.addEventListener('click', () => {
        if (confirm('確定要重置所有開獎紀錄嗎？')) {
            drawnNumbers = [];
            currentNumberSpan.textContent = '?';
            drawnBallContainer.classList.remove('show'); // Hide ball if reset
            setTimeout(() => {
                drawnBallContainer.classList.add('hidden');
            }, 500);
            updateHistoryUI();
            initAvailableNumbers(); // Reset the cage container contents
        }
    });

    historyBtn.addEventListener('click', () => {
        historyOverlay.classList.remove('hidden');
    });

    closeHistoryBtn.addEventListener('click', () => {
        historyOverlay.classList.add('hidden');
    });
});
