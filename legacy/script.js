const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

canvas.width = window.innerWidth;
canvas.height = window.innerHeight;

const WORLD_WIDTH = 1800;
const WORLD_HEIGHT = 1200;

ctx.imageSmoothingEnabled = false;

const images = {
    player: new Image(),
    teacher: new Image(),
    poop: new Image() 
};
images.player.src = "images/vitamin.png";
images.teacher.src = "images/stoecker.png";
images.poop.src = "images/kaka.png";

let keys = {};
let bullets = [];
let splats = [];
let playerHistory = [];
let echoTimer = 0;
let particles = [];
let teacherFootprints = [];
let frameCount = 0;
let pathUpdateTimer = 0;


const player = {
    x: 100, y: 100,
    size: 75, 
    hitBoxPadding: 18,
    speed: 5.0,
    health: 100,
    flipX: false,
    jump: 0, vY: 0, isJumping: false
};

const teacher = {
    x: 1600, y: 1000,
    size: 95,
    hitBoxPadding: 22,
    baseSpeed: 3.2,
    speed: 3.2,
    dirtyTimer: 0,
    flipX: false,
    status: "",
    statusColor: "white", // Новое поле для цвета
    suspicion: 0,         // Шкала подозрения (0-100)
    angle: 0,
    stuckTimer: 0,
    patrolTarget: null,
    lastKnownPos: null,
    
};

const walls = [
    { x: 0, y: 0, w: WORLD_WIDTH, h: 30, wallHeight: 100, color: "#444" },
    { x: 0, y: WORLD_HEIGHT - 30, w: WORLD_WIDTH, h: 30, wallHeight: 120, color: "#444" },
    { x: 0, y: 0, w: 30, h: WORLD_HEIGHT, wallHeight: 200, color: "#444" },
    { x: WORLD_WIDTH - 30, y: 0, w: 30, h: WORLD_HEIGHT, wallHeight: 150, color: "#444" },
    { x: WORLD_WIDTH / 2 - 100, y: WORLD_HEIGHT / 2 - 100, w: 200, h: 200, wallHeight: 100, color: "#7f8c8d" },
    { x: 100, y: 250, w: 400, h: 40, wallHeight: 90, color: "#95a5a6" },
    { x: WORLD_WIDTH - 500, y: 300, w: 400, h: 40, wallHeight: 60, color: "#95a5a6" },
    { x: 300, y: WORLD_HEIGHT - 350, w: 60, h: 350, wallHeight: 170, color: "#bdc3c7" },
    { x: WORLD_WIDTH - 360, y: 0, w: 60, h: 400, wallHeight: 130, color: "#bdc3c7" },
    { x: WORLD_WIDTH / 2 - 30, y: 0, w: 60, h: 300, wallHeight: 120, color: "#6c7a89" },
    { x: 600, y: 600, w: 500, h: 50, wallHeight: 110, color: "#95a5a6" }
];


const camera = { x: 0, y: 0 };

document.addEventListener("keydown", e => keys[e.key.toLowerCase()] = true);
document.addEventListener("keyup", e => keys[e.key.toLowerCase()] = false);
document.addEventListener("keydown", e => {
    if (e.key === " " && !player.isJumping) {
        player.vY = -11; player.isJumping = true;
    }
});

document.addEventListener("mousedown", e => {
    const targetX = e.clientX + camera.x;
    const targetY = e.clientY + camera.y;
    const angle = Math.atan2(targetY - (player.y + 37), targetX - (player.x + 37));
    bullets.push({
        x: player.x + 37, y: player.y + 37, z: 0, vz: -5,
        vx: Math.cos(angle) * 9, vy: Math.sin(angle) * 9,
        gravity: 0.22, size: 45, rotation: 0, 
        rotSpeed: (Math.random() - 0.5) * 0.3, active: true
    });
});

function checkCollision(nx, ny, size, padding) {
    const hb = { x: nx + padding, y: ny + padding, w: size - (padding * 2), h: size - (padding * 2) };
    for (let w of walls) {
        if (hb.x < w.x + w.w && hb.x + hb.w > w.x && hb.y < w.y + w.h && hb.y + hb.h > w.y) return true;
    }
    return false;
}

function drawSmartVision(e) {
    const centerX = e.x + 47;
    const centerY = e.y + 47;
    const coneLen = 380;
    const coneAngle = 0.9;
    const segments = 30;

    e.flicker = Math.sin(frameCount * 0.5) * 0.1 + (Math.random() * 0.05);

    ctx.save();
    const grad = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, coneLen);
    
    // Цвет фонаря меняется в зависимости от статуса
    let color = "255, 255, 255"; // Белый по умолчанию
    if (e.status === "!") color = "255, 0, 0"; // Красный
    if (e.status === "?!" || e.status === "?") color = "255, 165, 0"; // Оранжевый

    const alpha = (0.25 + e.flicker) * (e.status === "!" ? 1.4 : 0.8);
    grad.addColorStop(0, `rgba(${color}, ${alpha})`);
    grad.addColorStop(1, `rgba(${color}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);

    for (let i = 0; i <= segments; i++) {
        const currAngle = (e.angle - coneAngle / 2) + (coneAngle * i / segments);
        let dist = coneLen;
        for (let d = 0; d < coneLen; d += 20) {
            const rx = centerX + Math.cos(currAngle) * d;
            const ry = centerY + Math.sin(currAngle) * d;
            if (checkCollision(rx - 2, ry - 2, 4, 0)) { dist = d; break; }
        }
        ctx.lineTo(centerX + Math.cos(currAngle) * dist, centerY + Math.sin(currAngle) * dist);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (frameCount % 4 === 0) {
        const pAngle = (e.angle - coneAngle / 2) + Math.random() * coneAngle;
        const pDist = Math.random() * coneLen;
        particles.push({
            x: centerX + Math.cos(pAngle) * pDist,
            y: centerY + Math.sin(pAngle) * pDist,
            life: 25,
            vX: (Math.random() - 0.5) * 1, vY: (Math.random() - 0.5) * 1
        });
    }
}

function update(dt) {
    frameCount++;

    // --- ИГРОК ---
    if (player.isJumping) {
        player.jump += player.vY * dt; 
        player.vY += 0.55 * dt;
        if (player.jump >= 0) { player.jump = 0; player.isJumping = false; }
    }

    let pdx = 0, pdy = 0;
    if (keys.w) pdy = -1; if (keys.s) pdy = 1;
    if (keys.a) { pdx = -1; player.flipX = true; } 
    if (keys.d) { pdx = 1; player.flipX = false; }
    
    if (pdx !== 0 || pdy !== 0) {
        const len = Math.hypot(pdx, pdy);
        let mx = (pdx / len) * player.speed;
        let my = (pdy / len) * player.speed;
        if (!checkCollision(player.x + mx * dt, player.y, player.size, player.hitBoxPadding)) player.x += mx * dt;
        if (!checkCollision(player.x, player.y + my * dt, player.size, player.hitBoxPadding)) player.y += my * dt;

        if (frameCount % 5 === 0) {
            playerHistory.push({x: player.x, y: player.y});
            if (playerHistory.length > 60) playerHistory.shift(); 
        }
    }

    camera.x += (player.x - canvas.width / 2 - camera.x) * 0.1 * dt;
    camera.y += (player.y - canvas.height / 2 - camera.y) * 0.1 * dt;
    camera.x = Math.max(0, Math.min(camera.x, WORLD_WIDTH - canvas.width));
    camera.y = Math.max(0, Math.min(camera.y, WORLD_HEIGHT - canvas.height));

    // --- УЧИТЕЛЬ (ИИ) ---
    teacher.speed = teacher.dirtyTimer > 0 ? teacher.baseSpeed * 0.5 : teacher.baseSpeed;
    if (teacher.dirtyTimer > 0) teacher.dirtyTimer -= 1 * dt;
    teacher.memoryTimer = 0; // Таймер того, как долго учитель "помнит" о погоне после потери видимости

    const dxP = player.x - teacher.x;
    const dyP = player.y - teacher.y;
    const distP = Math.hypot(dxP, dyP);
    
    // 1. Проверка видимости
    let canSee = false;
    if (distP < 600) {
        const rayAngle = Math.atan2(dyP, dxP);
        let angleDiff = rayAngle - teacher.angle;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        if (Math.abs(angleDiff) < 1.1 || distP < 150) {
            let blocked = false;
           // Улучшенный Raycast (шаг 20 вместо 40)
            for(let d = 0; d < distP; d += 20) {
                let checkX = teacher.x + 47 + Math.cos(rayAngle) * d;
                let checkY = teacher.y + 47 + Math.sin(rayAngle) * d;
                if(checkCollision(checkX, checkY, 10, 0)) { 
                    blocked = true; 
                    break; 
                }
            }
            if(!blocked) canSee = true;
        }
    }

    // 2. Логика шкалы подозрения
    if (canSee) {
        let suspicionSpeed = Math.max(0.6, 2.5 - (distP / 350));
        teacher.suspicion += suspicionSpeed * dt;
    } else {
        teacher.suspicion -= 0.4 * dt;
    }
    teacher.suspicion = Math.max(0, Math.min(100, teacher.suspicion));

    // --- 3. Выбор цели (Логика "Погони сквозь стены") ---
    let target = null;

    if (canSee) {
        // Если видит — таймер памяти всегда на максимуме, подозрение растет
        teacher.memoryTimer = 300; // 5 секунд при 60 FPS
        teacher.suspicion = Math.min(100, teacher.suspicion + 2.0 * dt);
    } else {
        // Если скрылся — таймер начинает тикать вниз
        if (teacher.memoryTimer > 0) {
            teacher.memoryTimer -= 1 * dt;
        }
        teacher.suspicion -= 0.3 * dt;
    }

    // ЛОГИКА ПРЕСЛЕДОВАНИЯ
    if (teacher.memoryTimer > 0 || teacher.suspicion >= 100) {
        // ПОКА ТАЙМЕР НЕ КОНЧИЛСЯ, ОН БЕЖИТ ЗА ТОБОЙ, ДАЖЕ НЕ ВИДЯ
        teacher.status = "!";
        teacher.statusColor = "#ff0000";
        
        // КЛЮЧЕВОЙ МОМЕНТ: целью ставим твои реальные координаты x и y
        target = { x: player.x, y: player.y }; 
        
        // На всякий случай обновляем последнюю позицию для истории
        teacher.lastKnownPos = { x: player.x, y: player.y };
        echoTimer = 400; 

    } else if (teacher.suspicion > 60) {
        // Если 5 секунд прошли, но подозрение еще высокое — он замирает и смотрит
        teacher.status = "?!";
        teacher.statusColor = "#ffa500";
        target = { x: player.x, y: player.y }; 
        teacher.speed = 0; 

    } else if (echoTimer > 0 && playerHistory.length > 0) {
        // Если совсем потерял, но остался "эхо-след" (старая логика поиска по точкам)
        teacher.status = "?";
        teacher.statusColor = "#ff8000";
        target = playerHistory[0];
        echoTimer -= 1 * dt;

    } else {
        // ПАТРУЛЬ (если всё спокойно и 5 секунд вышли)
        teacher.status = "...";
        teacher.statusColor = "#ffffff";
        teacher.speed = teacher.baseSpeed;
        if (!teacher.patrolTarget) {
            teacher.patrolTarget = {
                x: Math.random() * (WORLD_WIDTH - 200) + 100,
                y: Math.random() * (WORLD_HEIGHT - 200) + 100
            };
        }
        target = teacher.patrolTarget;
    }

    
    // 4. Движение к цели
    if (target && typeof target.x !== 'undefined') {
        const dx = target.x - teacher.x;
        const dy = target.y - teacher.y;
        const d = Math.hypot(dx, dy);

        if (d > 25) {
            let vx = (dx / d) * teacher.speed;
            let vy = (dy / d) * teacher.speed;

            // Проверка коллизий для учителя
            let moveX = !checkCollision(teacher.x + vx * dt, teacher.y, teacher.size, teacher.hitBoxPadding);
            let moveY = !checkCollision(teacher.x, teacher.y + vy * dt, teacher.size, teacher.hitBoxPadding);

            if (moveX) teacher.x += vx * dt;
            if (moveY) teacher.y += vy * dt;

            // Если уперся в стену — сбрасываем цель патруля
            if (!moveX || !moveY) {
                teacher.stuckTimer += 1 * dt;
                if (teacher.stuckTimer > 40) {
                    teacher.patrolTarget = null;
                    teacher.stuckTimer = 0;
                }
            } else { teacher.stuckTimer = 0; }

            const targetAngle = Math.atan2(vy, vx);
            let diff = targetAngle - teacher.angle;
            while (diff < -Math.PI) diff += Math.PI * 2;
            while (diff > Math.PI) diff -= Math.PI * 2;
            teacher.angle += diff * 0.1 * dt;
            teacher.flipX = vx < 0;
        } else {
            // Если дошли до точки:
            if (teacher.suspicion >= 100 && !canSee && playerHistory.length > 0) {
                playerHistory.shift(); // Удаляем точку, до которой дошли, чтобы идти к следующей
            } else {
                teacher.patrolTarget = null; // Ищем новую цель для патруля
            }
        }
    }

    // --- ЭФФЕКТЫ И ПУЛИ (Без изменений) ---
    particles.forEach(p => { p.x += p.vX * dt; p.y += p.vY * dt; p.life -= 1 * dt; });
    particles = particles.filter(p => p.life > 0);

    if (distP < 55 && Math.abs(player.jump) < 25) {
        player.health -= 1.8 * dt;
        if (player.health <= 0) { 
            player.x = 100; player.y = 100; player.health = 100; 
            playerHistory = []; echoTimer = 0; teacher.suspicion = 0;
        }
    }

    bullets.forEach(b => {
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz += b.gravity * dt; b.rotation += b.rotSpeed * dt; 
        if (b.z >= 0) { b.z = 0; b.active = false; splats.push({ x: b.x, y: b.y, rot: b.rotation, timer: 400 }); }
        
        const distToT = Math.hypot(b.x - (teacher.x + 47), b.y - (teacher.y + 47));
        if (distToT < 55 && b.z > -70) {
            teacher.dirtyTimer = 400; // Замедляем
            teacher.suspicion = Math.min(100, teacher.suspicion + 30); // Попадание сильно настораживает!
            b.active = false; 
        }
    });
    bullets = bullets.filter(b => b.active);
    splats.forEach(s => s.timer -= 1 * dt);
    splats = splats.filter(s => s.timer > 0);
}

function drawWall(w) {
    const d = w.wallHeight * 0.4;
    ctx.strokeStyle = "black"; ctx.lineWidth = 3;
    ctx.fillStyle = "#2c3e50"; ctx.beginPath();
    ctx.moveTo(w.x, w.y + w.h); ctx.lineTo(w.x - d, w.y + w.h - d);
    ctx.lineTo(w.x - d, w.y - d - w.wallHeight); ctx.lineTo(w.x, w.y - w.wallHeight);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#34495e"; ctx.fillRect(w.x, w.y, w.w, w.h); ctx.strokeRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = w.color; ctx.beginPath();
    ctx.moveTo(w.x, w.y - w.wallHeight); ctx.lineTo(w.x + w.w, w.y - w.wallHeight);
    ctx.lineTo(w.x + w.w - d, w.y - d - w.wallHeight); ctx.lineTo(w.x - d, w.y - d - w.wallHeight);
    ctx.closePath(); ctx.fill(); ctx.stroke();
}

function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(-camera.x, -camera.y);
    ctx.fillStyle = "#1b3022"; ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    
    splats.forEach(s => {
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
        ctx.globalAlpha = Math.min(1, s.timer / 50);
        ctx.drawImage(images.poop, -22, -10, 45, 20); ctx.restore();
    });

    const entities = [
        ...walls.map(w => ({ type: 'wall', ...w, sortY: w.y + w.h })),
        { type: 'player', ...player, sortY: player.y + player.size },
        { type: 'teacher', ...teacher, sortY: teacher.y + teacher.size }
    ];
    entities.sort((a, b) => a.sortY - b.sortY);

    entities.forEach(e => {
        if (e.type === 'wall') drawWall(e);
        else if (e.type === 'player') {
            ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(e.x + 37, e.y + 75, 25, 8, 0, 0, Math.PI*2); ctx.fill();
            ctx.save(); ctx.translate(0, e.jump);
            if (e.flipX) { ctx.translate(e.x + 75, e.y); ctx.scale(-1, 1); ctx.drawImage(images.player, 0, 0, 75, 75); }
            else ctx.drawImage(images.player, e.x, e.y, 75, 75);
            ctx.restore();
        } else if (e.type === 'teacher') {
            drawSmartVision(e);
            ctx.save();
            ctx.translate(e.x + 47.5, e.y + 47.5); 
            if (e.flipX) { ctx.scale(-1, 1); }
            ctx.drawImage(images.teacher, -47.5, -47.5, 95, 95);
            if (e.dirtyTimer > 0) {
                ctx.save();
                ctx.globalAlpha = 0.8;
                ctx.drawImage(images.poop, -25, -25, 35, 35);
                ctx.drawImage(images.poop, 5, 5, 30, 30);
                ctx.restore();
            }
            ctx.restore();

            // Статус и шкала
            if (e.status !== "") {
                ctx.fillStyle = e.statusColor;
                ctx.font = "bold 45px Arial"; 
                ctx.textAlign = "center";
                ctx.fillText(e.status, e.x + 47, e.y - 30);
                
                // Рисуем маленькую полоску подозрения над головой
                ctx.fillStyle = "rgba(0,0,0,0.5)";
                ctx.fillRect(e.x + 12, e.y - 25, 70, 8);
                ctx.fillStyle = e.statusColor;
                ctx.fillRect(e.x + 12, e.y - 25, (e.suspicion / 100) * 70, 8);
            }
        }
    });

    particles.forEach(p => {
        ctx.fillStyle = `rgba(255, 50, 50, ${p.life/25})`;
        ctx.fillRect(p.x, p.y, 2, 2);
    });

    bullets.forEach(b => {
        ctx.save(); ctx.translate(b.x, b.y + b.z); ctx.rotate(b.rotation);
        ctx.drawImage(images.poop, -b.size/2, -b.size/2, b.size, b.size); ctx.restore();
    });

    ctx.restore();
    const v = ctx.createRadialGradient(canvas.width/2, canvas.height/2, canvas.width/4, canvas.width/2, canvas.height/2, canvas.width);
    v.addColorStop(0, "transparent"); v.addColorStop(1, "rgba(20, 0, 0, 0.7)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.fillStyle = "white"; ctx.font = "bold 24px Arial"; 
    ctx.fillText(`HEALTH: ${Math.floor(player.health)}%`, 30, 45);
}

let lastTimestamp = 0;
function loop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = (timestamp - lastTimestamp) / 16.67; 
    lastTimestamp = timestamp;
    update(dt || 1);
    draw();
    requestAnimationFrame(loop);
}
requestAnimationFrame(loop);