"use strict";

const canvas = document.getElementById("gameCanvas");
const context = canvas.getContext("2d");
const mainMenu = document.getElementById("mainMenu");
const startButton = document.getElementById("startButton");
const gameMessage = document.getElementById("gameMessage");
const restartLevelButton = document.getElementById("restartLevelButton");
const levelTwoButton = document.getElementById("levelTwoButton");
const victoryLevelTwoButton =
    document.getElementById("victoryLevelTwoButton");
const levelTwoStatus = document.getElementById("levelTwoStatus");
const levelUnlockStatus = document.getElementById("levelUnlockStatus");
const soundToggleButton = document.getElementById("soundToggleButton");

if (!context) {
    throw new Error("HTML5 Canvas 2D context is not supported.");
}

context.clearRect(0, 0, canvas.width, canvas.height);

const palette = {
    coal: "#121414",
    iron: "#252a2a",
    ironLight: "#4b5351",
    copper: "#b95f39",
    copperLight: "#df7b48",
    brass: "#d9a44c",
    steam: "#e7e0cf",
    shadow: "#090b0b"
};

const player = {
    x: 400,
    y: 546,
    speed: 170,
    facing: 1,
    moving: false,
    walkCycle: 0
};

const movementKeys = new Set();
const movementKeyNames = new Set([
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "a",
    "d",
    "w",
    "s"
]);

const mouseTarget = {
    active: false,
    x: player.x,
    y: player.y
};

const networkControls = {
    valves: [true, true, true],
    gearEngaged: true,
    switchOn: true,
    gearAngle: 0
};

const levelOneControlTargets = [
    { id: "valve-a", label: "Valve A", type: "valve", index: 0, x: 285, y: 248 },
    { id: "valve-b", label: "Valve B", type: "valve", index: 1, x: 526, y: 248 },
    { id: "valve-c", label: "Valve C", type: "valve", index: 2, x: 400, y: 330 },
    { id: "gear", label: "Drive Gear", type: "gear", x: 343, y: 478 },
    { id: "switch", label: "Machine Switch", type: "switch", x: 394, y: 392 }
];

const levelTwoControlTargets = [
    { id: "valve-a", label: "Valve A", type: "valve", index: 0, x: 230, y: 248 },
    { id: "valve-b", label: "Valve B", type: "valve", index: 1, x: 365, y: 248 },
    { id: "valve-c", label: "Valve C", type: "valve", index: 2, x: 520, y: 248 },
    { id: "valve-d", label: "Valve D", type: "valve", index: 3, x: 650, y: 248 },
    { id: "valve-e", label: "Valve E", type: "valve", index: 4, x: 590, y: 330 },
    { id: "gear", label: "Drive Gear", type: "gear", x: 343, y: 478 },
    { id: "switch", label: "Machine Switch", type: "switch", x: 394, y: 392 }
];

let controlTargets = levelOneControlTargets;
let currentLevel = "level-one";

const movingBlockers = [
    {
        axis: "horizontal",
        x: 300,
        y: 392,
        width: 46,
        height: 38,
        min: 300,
        max: 500,
        speed: 75,
        direction: 1,
        blocking: false
    },
    {
        axis: "vertical",
        x: 394,
        y: 345,
        width: 38,
        height: 46,
        min: 345,
        max: 520,
        speed: 65,
        direction: -1,
        blocking: false
    }
];

const objectHistories = new Map(
    [...levelOneControlTargets, ...levelTwoControlTargets]
        .map((control) => [control.id, []])
);
const historyLimit = 30;
let lastHistorySampleTime = 0;
let selectedControlId = null;

const rewindEnergy = {
    maximum: 100,
    current: 100,
    cost: 25,
    rechargeRate: 8,
    cooldownDuration: 1500,
    cooldownUntil: 0
};

const controlMessage = {
    text: "",
    until: 0
};

function initializeAudio() {
    if (!soundEnabled) {
        return;
    }

    if (!audioContext) {
        const AudioContextClass = window.AudioContext ||
            window.webkitAudioContext;
        if (AudioContextClass) {
            audioContext = new AudioContextClass();
        }
    }

    if (audioContext?.state === "suspended") {
        audioContext.resume();
    }
}

function playSound(type) {
    if (!soundEnabled) {
        return;
    }

    initializeAudio();
    if (!audioContext) {
        return;
    }

    const settings = {
        toggle: [240, 0.08, "square", 0.035],
        rewind: [430, 0.18, "sine", 0.045],
        victory: [620, 0.35, "sine", 0.055],
        failure: [110, 0.42, "sawtooth", 0.045],
        start: [180, 0.12, "triangle", 0.035]
    };
    const [frequency, duration, waveform, volume] =
        settings[type] || settings.toggle;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;

    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (type === "rewind") {
        oscillator.frequency.exponentialRampToValueAtTime(
            frequency * 1.8,
            now + duration
        );
    } else if (type === "failure") {
        oscillator.frequency.exponentialRampToValueAtTime(
            frequency * 0.55,
            now + duration
        );
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
}

function updateSoundButton() {
    soundToggleButton.textContent = soundEnabled
        ? "Sound: On"
        : "Sound: Off";
    soundToggleButton.setAttribute(
        "aria-pressed",
        soundEnabled ? "true" : "false"
    );
}

let gameStarted = false;
let previousFrameTime = 0;
let levelCompleted = false;
let levelFailed = false;
let levelTwoUnlocked = false;
let soundEnabled = true;
let audioContext = null;

const levelTwoStorageKey = "rewindSteamNetworks.levelTwoUnlocked";

const pressureSystem = {
    boilerPressure: 0,
    networkPressure: 0,
    flowRate: 0,
    targetPressure: 78,
    minimumOperatingPressure: 55,
    maximumSafePressure: 92,
    valveOpening: 0.82,
    machineOperating: false,
    status: "STANDBY",
    failureSeconds: 0,
    requiredFailureSeconds: 0.25
};

const pressureShift = {
    active: false,
    elapsed: 0,
    duration: 0,
    interval: 7,
    nextShiftAt: 4,
    amplitude: 0,
    componentEffect: "STABLE",
    componentTarget: null
};

const levelOne = {
    challengeIndex: 0,
    rewindTargetReady: false,
    rewindCompleted: false,
    stabilizationSeconds: 0,
    requiredStabilizationSeconds: 3,
    challenges: [
        {
            text: "Turn on the Machine Switch",
            isComplete: () => networkControls.switchOn
        },
        {
            text: "Open Valve A",
            isComplete: () => networkControls.valves[0]
        },
        {
            text: "Open Valve C",
            isComplete: () => networkControls.valves[2]
        },
        {
            text: "Close Valve B, then rewind it",
            isComplete: () => levelOne.rewindCompleted
        },
        {
            text: "Stabilize the machine for 3 seconds",
            isComplete: () =>
                levelOne.stabilizationSeconds >=
                levelOne.requiredStabilizationSeconds
        }
    ]
};

const levelTwo = {
    challengeIndex: 0,
    rewindTargetReady: false,
    rewindCompleted: false,
    stabilizationSeconds: 0,
    requiredStabilizationSeconds: 3,
    challenges: [
        {
            text: "Open all valves",
            isComplete: () =>
                networkControls.valves.every(Boolean)
        },
        {
            text: "Close Valve D, then rewind it",
            isComplete: () => levelTwo.rewindCompleted
        },
        {
            text: "Turn on the Machine Switch",
            isComplete: () => networkControls.switchOn
        },
        {
            text: "Maintain stable machine operation",
            isComplete: () =>
                levelTwo.stabilizationSeconds >=
                levelTwo.requiredStabilizationSeconds
        }
    ]
};

function roundedRect(x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
}

function drawBrickWall() {
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, "#313535");
    gradient.addColorStop(0.7, "#242827");
    gradient.addColorStop(1, "#171919");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.strokeStyle = "rgba(9, 11, 11, 0.42)";
    context.lineWidth = 2;
    for (let y = 0; y < 360; y += 32) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(canvas.width, y);
        context.stroke();

        const offset = (y / 32) % 2 === 0 ? 0 : 42;
        for (let x = offset; x < canvas.width; x += 84) {
            context.beginPath();
            context.moveTo(x, y);
            context.lineTo(x, y + 32);
            context.stroke();
        }
    }

    context.fillStyle = "rgba(0, 0, 0, 0.22)";
    context.fillRect(0, 350, canvas.width, 250);
}

function drawWindow(x, y, width, height) {
    context.fillStyle = "#111616";
    context.fillRect(x, y, width, height);
    context.strokeStyle = "#777b70";
    context.lineWidth = 6;
    context.strokeRect(x, y, width, height);

    const glow = context.createLinearGradient(x, y, x, y + height);
    glow.addColorStop(0, "#f1b456");
    glow.addColorStop(1, "#7b3d21");
    context.fillStyle = glow;
    context.fillRect(x + 8, y + 8, width - 16, height - 16);

    context.fillStyle = "rgba(20, 17, 14, 0.65)";
    context.fillRect(x + width / 2 - 3, y + 8, 6, height - 16);
    context.fillRect(x + 8, y + height / 2 - 3, width - 16, 6);
}

function drawPipe(x, y, length, horizontal = true) {
    context.save();
    context.strokeStyle = palette.shadow;
    context.lineWidth = 28;
    context.lineCap = "round";
    context.beginPath();
    if (horizontal) {
        context.moveTo(x, y);
        context.lineTo(x + length, y);
    } else {
        context.moveTo(x, y);
        context.lineTo(x, y + length);
    }
    context.stroke();

    context.strokeStyle = palette.ironLight;
    context.lineWidth = 18;
    context.beginPath();
    if (horizontal) {
        context.moveTo(x, y);
        context.lineTo(x + length, y);
    } else {
        context.moveTo(x, y);
        context.lineTo(x, y + length);
    }
    context.stroke();

    context.strokeStyle = "rgba(255, 255, 255, 0.13)";
    context.lineWidth = 3;
    context.beginPath();
    if (horizontal) {
        context.moveTo(x, y - 6);
        context.lineTo(x + length, y - 6);
    } else {
        context.moveTo(x - 6, y);
        context.lineTo(x - 6, y + length);
    }
    context.stroke();

    const jointCount = Math.max(1, Math.floor(length / 110));
    for (let index = 1; index <= jointCount; index += 1) {
        const position = (length / (jointCount + 1)) * index;
        context.fillStyle = palette.copper;
        if (horizontal) {
            context.fillRect(x + position - 5, y - 16, 10, 32);
        } else {
            context.fillRect(x - 16, y + position - 5, 32, 10);
        }
    }
    context.restore();
}

function drawPressureHud() {
    const statusColor = pressureSystem.status === "OPERATING"
        ? "#76d17d"
        : pressureSystem.status === "OVERPRESSURE"
            ? "#ef5f52"
            : palette.brass;

    context.save();
    context.fillStyle = "rgba(9, 11, 11, 0.82)";
    context.fillRect(24, 24, 184, 104);
    context.strokeStyle = "rgba(243, 179, 95, 0.58)";
    context.lineWidth = 2;
    context.strokeRect(24, 24, 184, 104);

    context.fillStyle = palette.steam;
    context.font = "600 11px 'Roboto Mono', monospace";
    context.fillText("STEAM PRESSURE", 38, 48);

    context.fillStyle = palette.brass;
    context.fillRect(38, 58, 156, 10);
    context.fillStyle = statusColor;
    context.fillRect(38, 58,
        Math.max(0, Math.min(156, pressureSystem.networkPressure * 1.56)), 10);

    context.fillStyle = palette.steam;
    context.font = "600 10px 'Roboto Mono', monospace";
    context.textAlign = "right";
    context.fillText(`${Math.round(pressureSystem.networkPressure)} PSI`, 194, 48);

    context.textAlign = "left";
    context.fillStyle = "rgba(233, 225, 209, 0.62)";
    context.font = "600 10px 'Roboto Mono', monospace";
    context.fillText("MACHINE STATUS", 38, 92);

    context.fillStyle = statusColor;
    context.font = "700 13px 'Roboto Mono', monospace";
    context.fillText(pressureSystem.status, 38, 113);
    context.restore();
}

function drawRewindHud(time) {
    const cooldownRemaining = Math.max(0, rewindEnergy.cooldownUntil - time);
    const status = cooldownRemaining > 0
        ? `COOLDOWN ${(cooldownRemaining / 1000).toFixed(1)}S`
        : rewindEnergy.current < rewindEnergy.cost
            ? "EMPTY"
            : "READY";
    const statusColor = status === "READY"
        ? "#76d17d"
        : status === "EMPTY"
            ? "#ef5f52"
            : palette.brass;

    context.save();
    context.fillStyle = "rgba(9, 11, 11, 0.82)";
    context.fillRect(592, 24, 184, 104);
    context.strokeStyle = "rgba(243, 179, 95, 0.58)";
    context.lineWidth = 2;
    context.strokeRect(592, 24, 184, 104);

    context.fillStyle = palette.steam;
    context.font = "600 11px 'Roboto Mono', monospace";
    context.fillText("REWIND ENERGY", 606, 48);

    context.fillStyle = palette.brass;
    context.fillRect(606, 58, 156, 10);
    context.fillStyle = statusColor;
    context.fillRect(606, 58,
        rewindEnergy.current / rewindEnergy.maximum * 156, 10);

    context.fillStyle = palette.steam;
    context.font = "600 10px 'Roboto Mono', monospace";
    context.textAlign = "right";
    context.fillText(
        `${Math.ceil(rewindEnergy.current)} / ${rewindEnergy.maximum}`,
        762,
        48
    );

    context.textAlign = "left";
    context.fillStyle = statusColor;
    context.font = "700 13px 'Roboto Mono', monospace";
    context.fillText(status, 606, 92);

    context.fillStyle = "rgba(233, 225, 209, 0.62)";
    context.font = "600 10px 'Roboto Mono', monospace";
    context.fillText(`COST ${rewindEnergy.cost}`, 606, 113);
    context.restore();
}

function getSelectedControl() {
    return controlTargets.find(
        (control) => control.id === selectedControlId
    );
}

function getControlStateText(control) {
    if (control.type === "valve") {
        return networkControls.valves[control.index] ? "OPEN" : "CLOSED";
    }

    if (control.type === "gear") {
        return networkControls.gearEngaged ? "ENGAGED" : "DISENGAGED";
    }

    return networkControls.switchOn ? "ON" : "OFF";
}

function getPuzzleProgress() {
    if (currentLevel === "level-two") {
        return {
            completed: levelTwo.challengeIndex,
            total: levelTwo.challenges.length
        };
    }

    return {
        completed: levelOne.challengeIndex,
        total: levelOne.challenges.length
    };
}

function getCurrentChallengeText() {
    if (currentLevel === "level-two") {
        const challenge = levelTwo.challenges[levelTwo.challengeIndex];
        if (!challenge) {
            return "LEVEL 2 COMPLETE";
        }

        return pressureShift.active
            ? `PRESSURE SHIFT: ${pressureShift.componentEffect}`
            : movingBlockers.some((blocker) => blocker.blocking)
            ? "BLOCKER ACTIVE: Keep machine connection clear"
            : challenge.text;
    }

    const challenge = levelOne.challenges[levelOne.challengeIndex];
    if (!challenge) {
        return "LEVEL 1 COMPLETE";
    }

    if (levelOne.challengeIndex === 4) {
        return `${challenge.text} (${levelOne.stabilizationSeconds.toFixed(1)} / ${
            levelOne.requiredStabilizationSeconds
        }S)`;
    }

    return challenge.text;
}

function drawObjectiveHud() {
    const selectedControl = getSelectedControl();
    const progress = getPuzzleProgress();
    const progressRatio = progress.completed / progress.total;
    const selectedText = selectedControl
        ? `SELECTED: ${selectedControl.label} / ${getControlStateText(selectedControl)}`
        : "SELECTED: NONE";

    context.save();
    context.fillStyle = "rgba(9, 11, 11, 0.82)";
    context.fillRect(224, 24, 352, 132);
    context.strokeStyle = "rgba(243, 179, 95, 0.58)";
    context.lineWidth = 2;
    context.strokeRect(224, 24, 352, 132);

    context.fillStyle = palette.steam;
    context.font = "600 11px 'Roboto Mono', monospace";
    context.fillText(
        currentLevel === "level-two"
            ? "LEVEL 2 — EXPANDED FACTORY"
            : "LEVEL 1 — STARTER ROOM",
        238,
        48
    );

    context.fillStyle = palette.brass;
    context.font = "600 10px 'Roboto Mono', monospace";
    context.fillText(selectedText, 238, 72);

    context.fillStyle = palette.steam;
    context.fillText(`CHALLENGE: ${getCurrentChallengeText()}`, 238, 92);

    context.fillStyle = palette.brass;
    context.fillRect(238, 106, 324, 10);
    context.fillStyle = progressRatio === 1 ? "#76d17d" : palette.copper;
    context.fillRect(238, 106, 324 * progressRatio, 10);

    context.fillStyle = "rgba(233, 225, 209, 0.62)";
    context.font = "600 10px 'Roboto Mono', monospace";
    context.fillText(
        `PUZZLE PROGRESS ${progress.completed} / ${progress.total}`,
        238,
        133
    );
    context.restore();
}

function updatePressureShift(deltaSeconds) {
    if (currentLevel !== "level-two" || !gameStarted) {
        pressureShift.active = false;
        pressureShift.elapsed = 0;
        pressureShift.componentEffect = "STABLE";
        return;
    }

    pressureShift.elapsed += deltaSeconds;

    if (!pressureShift.active &&
        pressureShift.elapsed >= pressureShift.nextShiftAt) {
        pressureShift.active = true;
        pressureShift.duration = 2.4;
        pressureShift.amplitude = 13 + Math.random() * 9;
        pressureShift.componentTarget = Math.random() > 0.5
            ? "gear"
            : "switch";
        pressureShift.componentEffect =
            pressureShift.componentTarget === "gear"
                ? "GEAR LOAD SPIKE"
                : "SWITCH SURGE";
    }

    if (!pressureShift.active) {
        return;
    }

    pressureShift.duration -= deltaSeconds;
    if (pressureShift.duration <= 0) {
        pressureShift.active = false;
        pressureShift.componentEffect = "STABLE";
        pressureShift.componentTarget = null;
        pressureShift.nextShiftAt =
            pressureShift.elapsed + pressureShift.interval;
    }
}

function getPressureShiftOffset() {
    if (!pressureShift.active) {
        return 0;
    }

    const progress = Math.max(
        0,
        Math.min(1, pressureShift.duration / 2.4)
    );
    return Math.sin(progress * Math.PI * 5) *
        pressureShift.amplitude * (1 - progress * 0.35);
}

function drawBoiler(x, y, scale = 1) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);

    context.fillStyle = palette.shadow;
    context.fillRect(-54, 115, 108, 22);
    context.fillStyle = palette.iron;
    roundedRect(-50, -40, 100, 155, 48);
    context.fill();

    context.strokeStyle = palette.ironLight;
    context.lineWidth = 5;
    context.stroke();

    context.fillStyle = palette.copper;
    roundedRect(-45, -35, 90, 145, 44);
    context.fill();

    context.fillStyle = "#8b4028";
    context.fillRect(-50, 12, 100, 15);
    context.fillRect(-50, 74, 100, 15);

    context.fillStyle = palette.iron;
    context.fillRect(-12, -88, 24, 58);
    context.fillRect(-25, -94, 50, 12);
    context.fillStyle = palette.ironLight;
    context.fillRect(-8, -84, 16, 48);

    context.fillStyle = palette.coal;
    context.beginPath();
    context.arc(0, 32, 25, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = palette.brass;
    context.lineWidth = 5;
    context.stroke();

    context.fillStyle = palette.brass;
    context.beginPath();
    context.arc(0, 32, 7, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(0, 32);
    context.lineTo(14, 20);
    context.stroke();

    context.fillStyle = palette.iron;
    context.fillRect(-42, 103, 84, 18);
    context.fillStyle = palette.copperLight;
    context.fillRect(-34, 108, 68, 8);
    context.restore();
}

function drawGear(x, y, radius, teeth, rotation = 0) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.fillStyle = palette.copper;
    context.strokeStyle = palette.shadow;
    context.lineWidth = 4;
    context.beginPath();

    for (let index = 0; index < teeth * 2; index += 1) {
        const angle = (index / (teeth * 2)) * Math.PI * 2;
        const toothRadius = index % 2 === 0 ? radius : radius * 0.78;
        const px = Math.cos(angle) * toothRadius;
        const py = Math.sin(angle) * toothRadius;
        if (index === 0) {
            context.moveTo(px, py);
        } else {
            context.lineTo(px, py);
        }
    }
    context.closePath();
    context.fill();
    context.stroke();

    context.fillStyle = palette.iron;
    context.beginPath();
    context.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = palette.brass;
    context.beginPath();
    context.arc(0, 0, radius * 0.13, 0, Math.PI * 2);
    context.fill();
    context.restore();
}

function drawPlatform(x, y, width) {
    context.fillStyle = palette.shadow;
    context.fillRect(x - 5, y - 5, width + 10, 18);
    context.fillStyle = palette.ironLight;
    context.fillRect(x, y, width, 8);

    context.strokeStyle = palette.ironLight;
    context.lineWidth = 8;
    for (let px = x + 20; px < x + width; px += 70) {
        context.beginPath();
        context.moveTo(px, y + 10);
        context.lineTo(px - 20, y + 94);
        context.stroke();
    }

    context.strokeStyle = palette.copper;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(x, y - 22);
    context.lineTo(x + width, y - 22);
    context.stroke();
    for (let px = x; px <= x + width; px += 36) {
        context.beginPath();
        context.moveTo(px, y - 22);
        context.lineTo(px, y - 5);
        context.stroke();
    }
}

function drawMachine(x, y, operating = false, switchOn = true) {
    context.save();
    context.translate(x, y);
    context.fillStyle = palette.iron;
    roundedRect(-72, -34, 144, 68, 8);
    context.fill();
    context.strokeStyle = palette.ironLight;
    context.lineWidth = 5;
    context.stroke();

    context.fillStyle = palette.copper;
    context.fillRect(-58, -24, 116, 16);
    context.fillRect(-58, 12, 116, 16);

    context.fillStyle = palette.brass;
    context.beginPath();
    context.arc(-42, 0, 10, 0, Math.PI * 2);
    context.arc(42, 0, 10, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = operating ? "#76d17d" : "#8c3f35";
    context.beginPath();
    context.arc(54, -20, 6, 0, Math.PI * 2);
    context.fill();

    if (operating) {
        context.shadowColor = "#76d17d";
        context.shadowBlur = 12;
        context.fillStyle = "#76d17d";
        context.beginPath();
        context.arc(54, -20, 4, 0, Math.PI * 2);
        context.fill();
        context.shadowBlur = 0;
    }

    context.fillStyle = switchOn ? "#76d17d" : "#ef5f52";
    context.fillRect(48, 14, 12, 10);
    context.fillStyle = palette.shadow;
    context.fillRect(50, 8, 8, 12);

    context.fillStyle = palette.ironLight;
    context.fillRect(-10, -58, 20, 24);
    context.fillRect(-28, -65, 56, 10);
    context.restore();
}

function drawValve(x, y, rotation = 0, open = true) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);

    context.fillStyle = palette.shadow;
    context.fillRect(-17, -8, 34, 16);
    context.fillStyle = palette.copper;
    context.fillRect(-12, -12, 24, 24);

    context.strokeStyle = palette.brass;
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(0, -12);
    context.lineTo(0, -35);
    context.stroke();

    context.fillStyle = palette.copperLight;
    context.beginPath();
    context.moveTo(0, -45);
    context.lineTo(17, -30);
    context.lineTo(7, -17);
    context.lineTo(-7, -17);
    context.lineTo(-17, -30);
    context.closePath();
    context.fill();
    context.strokeStyle = palette.shadow;
    context.lineWidth = 3;
    context.stroke();

    context.save();
    context.translate(0, -31);
    context.rotate(open ? 0 : Math.PI / 4);
    context.fillStyle = palette.brass;
    context.beginPath();
    context.arc(0, 0, 5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = palette.brass;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-15, 0);
    context.lineTo(15, 0);
    context.moveTo(0, -15);
    context.lineTo(0, 15);
    context.stroke();
    context.restore();

    context.fillStyle = open ? "#76d17d" : "#ef5f52";
    context.beginPath();
    context.arc(0, -11, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
}

function drawPressureGauge(x, y, pressure = 0) {
    context.save();
    context.translate(x, y);

    context.strokeStyle = palette.shadow;
    context.lineWidth = 8;
    context.beginPath();
    context.moveTo(0, 20);
    context.lineTo(0, 38);
    context.stroke();

    context.fillStyle = palette.brass;
    context.beginPath();
    context.arc(0, 0, 24, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = palette.shadow;
    context.lineWidth = 4;
    context.stroke();

    context.fillStyle = "#f1d8a2";
    context.beginPath();
    context.arc(0, 0, 17, 0, Math.PI * 2);
    context.fill();

    const pressureRatio = Math.max(0, Math.min(1, pressure / 100));
    const needleAngle = (135 - pressureRatio * 90) * Math.PI / 180;
    context.strokeStyle = palette.copper;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(Math.cos(needleAngle) * 12, Math.sin(needleAngle) * 12);
    context.stroke();

    context.fillStyle = palette.shadow;
    context.beginPath();
    context.arc(0, 0, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
}

function drawPipeHub(x, y) {
    context.save();
    context.translate(x, y);
    context.fillStyle = palette.shadow;
    context.beginPath();
    context.arc(0, 0, 22, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = palette.copper;
    context.beginPath();
    context.arc(0, 0, 15, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = palette.brass;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 8, 0, Math.PI * 2);
    context.stroke();
    context.restore();
}

function drawNetwork(time) {
    if (currentLevel === "level-two") {
        drawLevelTwoNetwork(time);
        return;
    }

    drawPipe(82, 248, 636);
    drawPipe(155, 248, 110, false);
    drawPipe(642, 248, 110, false);
    drawPipe(400, 248, 150, false);
    drawPipe(290, 330, 300);

    drawPipeHub(155, 248);
    drawPipeHub(400, 248);
    drawPipeHub(642, 248);
    drawPipeHub(400, 330);

    drawValve(285, 248, Math.PI / 2, networkControls.valves[0]);
    drawValve(526, 248, Math.PI / 2, networkControls.valves[1]);
    drawValve(400, 330, 0, networkControls.valves[2]);
    drawPressureGauge(400, 205, pressureSystem.networkPressure);

    context.save();
    context.fillStyle = pressureSystem.machineOperating
        ? "rgba(243, 179, 95, 0.82)"
        : "rgba(233, 225, 209, 0.24)";
    const flowOffset = (time * (0.03 + pressureSystem.flowRate * 0.0014)) % 110;
    for (let x = 92 + flowOffset; x < 710; x += 110) {
        context.beginPath();
        context.arc(x, 248, pressureSystem.machineOperating ? 3 : 2, 0, Math.PI * 2);
        context.fill();
    }
    context.restore();
}

function drawLevelTwoNetwork(time) {
    drawPipe(82, 248, 636);
    drawPipe(155, 248, 110, false);
    drawPipe(642, 248, 110, false);
    drawPipe(400, 248, 150, false);
    drawPipe(290, 330, 300);
    drawPipe(155, 330, 250);
    drawPipe(400, 330, 190);
    drawPipe(590, 330, 90, false);
    drawPipe(394, 392, 110);
    drawPipe(394, 392, 56, false);

    [
        [155, 248],
        [400, 248],
        [642, 248],
        [400, 330],
        [590, 330],
        [394, 392]
    ].forEach(([x, y]) => drawPipeHub(x, y));

    drawValve(230, 248, Math.PI / 2, networkControls.valves[0]);
    drawValve(365, 248, Math.PI / 2, networkControls.valves[1]);
    drawValve(520, 248, Math.PI / 2, networkControls.valves[2]);
    drawValve(650, 248, Math.PI / 2, networkControls.valves[3]);
    drawValve(590, 330, 0, networkControls.valves[4]);
    drawPressureGauge(400, 205, pressureSystem.networkPressure);

    context.save();
    context.fillStyle = pressureSystem.machineOperating
        ? "rgba(243, 179, 95, 0.82)"
        : "rgba(233, 225, 209, 0.24)";
    const flowOffset = (time * (0.03 + pressureSystem.flowRate * 0.0014)) % 110;
    for (let x = 92 + flowOffset; x < 710; x += 110) {
        context.beginPath();
        context.arc(x, 248, pressureSystem.machineOperating ? 3 : 2, 0, Math.PI * 2);
        context.fill();
    }
    context.restore();
}

function drawMovingBlockers() {
    if (currentLevel !== "level-two") {
        return;
    }

    movingBlockers.forEach((blocker) => {
        context.save();
        context.translate(blocker.x, blocker.y);
        context.fillStyle = blocker.blocking ? "#ef5f52" : palette.copper;
        context.strokeStyle = palette.shadow;
        context.lineWidth = 4;
        context.fillRect(
            -blocker.width / 2,
            -blocker.height / 2,
            blocker.width,
            blocker.height
        );
        context.strokeRect(
            -blocker.width / 2,
            -blocker.height / 2,
            blocker.width,
            blocker.height
        );

        context.strokeStyle = palette.brass;
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(-blocker.width / 3, -blocker.height / 3);
        context.lineTo(blocker.width / 3, blocker.height / 3);
        context.moveTo(blocker.width / 3, -blocker.height / 3);
        context.lineTo(-blocker.width / 3, blocker.height / 3);
        context.stroke();
        context.restore();
    });
}

function blockerTouchesMachine(blocker) {
    const machineX = 394;
    const machineY = 392;
    const machineRadius = 24;
    const nearestX = Math.max(
        blocker.x - blocker.width / 2,
        Math.min(machineX, blocker.x + blocker.width / 2)
    );
    const nearestY = Math.max(
        blocker.y - blocker.height / 2,
        Math.min(machineY, blocker.y + blocker.height / 2)
    );

    return Math.hypot(machineX - nearestX, machineY - nearestY)
        <= machineRadius;
}

function updateMovingBlockers(deltaSeconds) {
    if (currentLevel !== "level-two" || !gameStarted) {
        movingBlockers.forEach((blocker) => {
            blocker.blocking = false;
        });
        return;
    }

    movingBlockers.forEach((blocker) => {
        const position = blocker.axis === "horizontal"
            ? blocker.x
            : blocker.y;
        let nextPosition = position + blocker.speed *
            blocker.direction * deltaSeconds;

        if (nextPosition >= blocker.max) {
            nextPosition = blocker.max;
            blocker.direction = -1;
        } else if (nextPosition <= blocker.min) {
            nextPosition = blocker.min;
            blocker.direction = 1;
        }

        if (blocker.axis === "horizontal") {
            blocker.x = nextPosition;
        } else {
            blocker.y = nextPosition;
        }

        blocker.blocking = blockerTouchesMachine(blocker);
    });
}

function updatePressureSystem(deltaSeconds) {
    if (!gameStarted) {
        return;
    }

    const pressureRise = (14 + getPressureShiftOffset()) * deltaSeconds;
    pressureSystem.boilerPressure = Math.max(
        0,
        Math.min(
            pressureSystem.targetPressure,
            pressureSystem.boilerPressure + pressureRise
        )
    );

    const networkResponse = Math.min(1, deltaSeconds * 1.8);
    pressureSystem.networkPressure +=
        (pressureSystem.boilerPressure - pressureSystem.networkPressure) * networkResponse;

    if (currentLevel === "level-two" && pressureShift.active) {
        pressureSystem.networkPressure +=
            Math.max(0, getPressureShiftOffset()) *
            deltaSeconds;
    }

    const openValveCount = networkControls.valves.filter(Boolean).length;
    pressureSystem.valveOpening = openValveCount / networkControls.valves.length * 0.82;
    pressureSystem.flowRate = pressureSystem.networkPressure *
        pressureSystem.valveOpening;

    const valvesConnected = currentLevel === "level-two"
        ? openValveCount === networkControls.valves.length
        : openValveCount > 0;

    const componentStable = currentLevel !== "level-two" ||
        !pressureShift.active ||
        (pressureShift.componentTarget === "gear"
            ? !networkControls.gearEngaged
            : !networkControls.switchOn);

    pressureSystem.machineOperating =
        networkControls.switchOn &&
        networkControls.gearEngaged &&
        valvesConnected &&
        componentStable &&
        !movingBlockers.some((blocker) => blocker.blocking) &&
        pressureSystem.networkPressure >= pressureSystem.minimumOperatingPressure &&
        pressureSystem.networkPressure <= pressureSystem.maximumSafePressure &&
        pressureSystem.flowRate >= 35;

    if (currentLevel === "level-two" && pressureShift.active) {
        pressureSystem.status = pressureShift.componentEffect;
    } else if (currentLevel === "level-two" &&
        movingBlockers.some((blocker) => blocker.blocking)) {
        pressureSystem.status = "BLOCKER ACTIVE";
    } else if (!networkControls.switchOn) {
        pressureSystem.status = "SWITCH OFF";
    } else if (!networkControls.gearEngaged) {
        pressureSystem.status = "GEAR OFF";
    } else if (openValveCount === 0) {
        pressureSystem.status = "VALVES CLOSED";
    } else if (pressureSystem.networkPressure >= pressureSystem.maximumSafePressure) {
        pressureSystem.status = "OVERPRESSURE";
    } else if (pressureSystem.machineOperating) {
        pressureSystem.status = "OPERATING";
    } else if (pressureSystem.networkPressure > 0) {
        pressureSystem.status = "BUILDING";
    } else {
        pressureSystem.status = "STANDBY";
    }
}

function updateFailureState(deltaSeconds) {
    if (!gameStarted || levelCompleted || levelFailed) {
        return;
    }

    if (pressureSystem.networkPressure >
        pressureSystem.maximumSafePressure) {
        pressureSystem.failureSeconds += deltaSeconds;
    } else {
        pressureSystem.failureSeconds = 0;
    }

    if (pressureSystem.failureSeconds >=
        pressureSystem.requiredFailureSeconds) {
        triggerLevelFailure();
    }
}

function triggerLevelFailure() {
    levelFailed = true;
    gameStarted = false;
    gameMessage.classList.add("failed");
    const title = gameMessage.querySelector("p");
    const detail = gameMessage.querySelector("span");
    title.textContent = "Network Failure";
    detail.textContent =
        "Pressure exceeded safe limits. Press X to restart instantly.";
    levelTwoStatus.hidden = true;
    victoryLevelTwoButton.hidden = true;
    restartLevelButton.textContent =
        currentLevel === "level-two"
            ? "Restart Level 2"
            : "Restart Level 1";
    gameMessage.hidden = false;
    playSound("failure");
}

function updateControls(deltaSeconds) {
    if (networkControls.gearEngaged) {
        networkControls.gearAngle += deltaSeconds * 2.5;
    }
}

function getControlState(control) {
    if (control.type === "valve") {
        return {
            open: networkControls.valves[control.index]
        };
    }

    if (control.type === "gear") {
        return {
            engaged: networkControls.gearEngaged,
            angle: networkControls.gearAngle
        };
    }

    return {
        on: networkControls.switchOn
    };
}

function recordObjectHistory(control, timestamp) {
    const history = objectHistories.get(control.id);
    if (!history) {
        return;
    }

    history.push({
        timestamp,
        position: {
            x: control.x,
            y: control.y
        },
        state: getControlState(control)
    });

    if (history.length > historyLimit) {
        history.shift();
    }
}

function recordAllObjectHistory(timestamp) {
    controlTargets.forEach((control) => {
        recordObjectHistory(control, timestamp);
    });
}

function initializeObjectHistory(timestamp) {
    objectHistories.forEach((history) => {
        history.length = 0;
    });
    lastHistorySampleTime = timestamp;
    recordAllObjectHistory(timestamp);
}

function updateObjectHistory(timestamp) {
    if (!gameStarted || timestamp - lastHistorySampleTime < 500) {
        return;
    }

    lastHistorySampleTime = timestamp;
    recordAllObjectHistory(timestamp);
}

function initializeRewindEnergy() {
    rewindEnergy.current = rewindEnergy.maximum;
    rewindEnergy.cooldownUntil = 0;
}

function initializeLevelOne() {
    currentLevel = "level-one";
    controlTargets = levelOneControlTargets;
    networkControls.valves = [false, true, false];
    networkControls.gearEngaged = true;
    networkControls.switchOn = false;
    networkControls.gearAngle = 0;

    pressureSystem.boilerPressure = 0;
    pressureSystem.networkPressure = 0;
    pressureSystem.flowRate = 0;
    pressureSystem.targetPressure = 78;
    pressureSystem.minimumOperatingPressure = 55;
    pressureSystem.valveOpening = 0.82;
    pressureSystem.machineOperating = false;
    pressureSystem.status = "STANDBY";
    pressureSystem.failureSeconds = 0;

    levelOne.challengeIndex = 0;
    levelOne.rewindTargetReady = false;
    levelOne.rewindCompleted = false;
    levelOne.stabilizationSeconds = 0;
    levelCompleted = false;
    levelFailed = false;
    selectedControlId = null;
    gameMessage.classList.remove("failed");
    restartLevelButton.textContent = "Replay Level 1";
}

function initializeLevelTwo() {
    currentLevel = "level-two";
    controlTargets = levelTwoControlTargets;
    networkControls.valves = [false, false, false, false, false];
    networkControls.gearEngaged = true;
    networkControls.switchOn = false;
    networkControls.gearAngle = 0;

    pressureSystem.boilerPressure = 0;
    pressureSystem.networkPressure = 0;
    pressureSystem.flowRate = 0;
    pressureSystem.targetPressure = 86;
    pressureSystem.minimumOperatingPressure = 60;
    pressureSystem.valveOpening = 0.82;
    pressureSystem.machineOperating = false;
    pressureSystem.status = "STANDBY";
    pressureSystem.failureSeconds = 0;

    pressureShift.active = false;
    pressureShift.elapsed = 0;
    pressureShift.duration = 0;
    pressureShift.nextShiftAt = 4;
    pressureShift.amplitude = 0;
    pressureShift.componentEffect = "STABLE";
    pressureShift.componentTarget = null;

    levelCompleted = false;
    levelFailed = false;
    selectedControlId = null;
    gameMessage.classList.remove("failed");
    levelTwo.challengeIndex = 0;
    levelTwo.rewindTargetReady = false;
    levelTwo.rewindCompleted = false;
    levelTwo.stabilizationSeconds = 0;
    restartLevelButton.textContent = "Replay Level 2";
    movingBlockers[0].x = 300;
    movingBlockers[0].direction = 1;
    movingBlockers[1].y = 345;
    movingBlockers[1].direction = -1;
    movingBlockers.forEach((blocker) => {
        blocker.blocking = false;
    });
}

function updateLevelTwo(deltaSeconds) {
    if (currentLevel !== "level-two" || !gameStarted || levelCompleted) {
        return;
    }

    const challenge = levelTwo.challenges[levelTwo.challengeIndex];
    if (levelTwo.challengeIndex === 3 &&
        pressureSystem.machineOperating) {
        levelTwo.stabilizationSeconds += deltaSeconds;
    }

    if (!challenge || !challenge.isComplete()) {
        return;
    }

    levelTwo.challengeIndex += 1;
    levelTwo.rewindTargetReady = false;
    levelTwo.rewindCompleted = false;
    levelTwo.stabilizationSeconds = 0;

    if (levelTwo.challengeIndex >= levelTwo.challenges.length) {
        levelCompleted = true;
        gameMessage.classList.remove("failed");
        const title = gameMessage.querySelector("p");
        const detail = gameMessage.querySelector("span");
        title.textContent = "Level 2 Complete";
        detail.textContent = "Advanced steam network stabilized.";
        updateLevelUnlockFeedback();
        gameMessage.hidden = false;
        playSound("victory");
        return;
    }

    controlMessage.text = `LEVEL 2 CHALLENGE ${
        levelTwo.challengeIndex + 1
    }: ${levelTwo.challenges[levelTwo.challengeIndex].text}`;
    controlMessage.until = performance.now() + 2200;
}

function updateLevelOne(deltaSeconds) {
    if (currentLevel !== "level-one" || !gameStarted || levelCompleted) {
        return;
    }

    const challenge = levelOne.challenges[levelOne.challengeIndex];
    if (levelOne.challengeIndex === 4) {
        levelOne.stabilizationSeconds = pressureSystem.machineOperating
            ? levelOne.stabilizationSeconds + deltaSeconds
            : 0;
    }

    if (!challenge || !challenge.isComplete()) {
        return;
    }

    levelOne.challengeIndex += 1;
    levelOne.rewindTargetReady = false;
    levelOne.rewindCompleted = false;
    levelOne.stabilizationSeconds = 0;

    if (levelOne.challengeIndex >= levelOne.challenges.length) {
        levelCompleted = true;
        gameMessage.classList.remove("failed");
        const title = gameMessage.querySelector("p");
        const detail = gameMessage.querySelector("span");
        title.textContent = "Level 1 Complete";
        detail.textContent = "Starter steam network stabilized.";
        unlockLevelTwo();
        gameMessage.hidden = false;
        playSound("victory");
        return;
    }

    controlMessage.text = `CHALLENGE ${levelOne.challengeIndex + 1}: ${
        levelOne.challenges[levelOne.challengeIndex].text
    }`;
    controlMessage.until = performance.now() + 2200;
}

function loadLevelTwoUnlock() {
    try {
        levelTwoUnlocked =
            localStorage.getItem(levelTwoStorageKey) === "true";
    } catch (error) {
        console.warn("Could not read Level 2 unlock state.", error);
    }

    updateLevelUnlockFeedback();
}

function unlockLevelTwo() {
    levelTwoUnlocked = true;
    try {
        localStorage.setItem(levelTwoStorageKey, "true");
    } catch (error) {
        console.warn("Could not save Level 2 unlock state.", error);
    }

    updateLevelUnlockFeedback();
}

function updateLevelUnlockFeedback() {
    const statusText = levelTwoUnlocked
        ? "LEVEL 2 UNLOCKED"
        : "LEVEL 2 LOCKED";
    levelUnlockStatus.textContent = statusText;
    levelTwoStatus.textContent = statusText;
    levelTwoStatus.hidden = !levelCompleted;
    levelTwoButton.hidden = !levelTwoUnlocked;
    victoryLevelTwoButton.hidden = !levelTwoUnlocked;
}

function updateRewindEnergy(deltaSeconds) {
    if (!gameStarted) {
        return;
    }

    rewindEnergy.current = Math.min(
        rewindEnergy.maximum,
        rewindEnergy.current + rewindEnergy.rechargeRate * deltaSeconds
    );
}

function toggleControl(control) {
    selectedControlId = control.id;

    if (control.type === "valve") {
        networkControls.valves[control.index] =
            !networkControls.valves[control.index];
        controlMessage.text = `${control.label}: ${
            networkControls.valves[control.index] ? "OPEN" : "CLOSED"
        }`;
    } else if (control.type === "gear") {
        networkControls.gearEngaged = !networkControls.gearEngaged;
        controlMessage.text = `Drive Gear: ${
            networkControls.gearEngaged ? "ENGAGED" : "DISENGAGED"
        }`;
    } else if (control.type === "switch") {
        networkControls.switchOn = !networkControls.switchOn;
        controlMessage.text = `Machine Switch: ${
            networkControls.switchOn ? "ON" : "OFF"
        }`;
    }

    if (currentLevel === "level-one" &&
        levelOne.challengeIndex === 3 &&
        control.id === "valve-b") {
        levelOne.rewindTargetReady = !networkControls.valves[control.index];
        levelOne.rewindCompleted = false;
    }

    if (currentLevel === "level-two" &&
        levelTwo.challengeIndex === 1 &&
        control.id === "valve-d") {
        levelTwo.rewindTargetReady =
            !networkControls.valves[control.index];
        levelTwo.rewindCompleted = false;
    }

    controlMessage.until = performance.now() + 1600;
    recordObjectHistory(control, performance.now());
    playSound("toggle");
}

function applyControlState(control, state) {
    if (control.type === "valve") {
        networkControls.valves[control.index] = state.open;
    } else if (control.type === "gear") {
        networkControls.gearEngaged = state.engaged;
        networkControls.gearAngle = state.angle;
    } else {
        networkControls.switchOn = state.on;
    }
}

function controlActionsMatch(control, firstState, secondState) {
    if (control.type === "valve") {
        return firstState.open === secondState.open;
    }

    if (control.type === "gear") {
        return firstState.engaged === secondState.engaged;
    }

    return firstState.on === secondState.on;
}

function rewindSelectedControl() {
    const control = controlTargets.find(
        (target) => target.id === selectedControlId
    );
    const history = selectedControlId
        ? objectHistories.get(selectedControlId)
        : null;

    if (!control || !history || history.length < 2) {
        controlMessage.text = control
            ? `${control.label}: NO RECENT ACTION`
            : "SELECT A CONTROL TO REWIND";
        controlMessage.until = performance.now() + 1600;
        return;
    }

    const now = performance.now();
    if (now < rewindEnergy.cooldownUntil) {
        controlMessage.text = "REWIND COOLDOWN";
        controlMessage.until = now + 1600;
        return;
    }

    if (rewindEnergy.current < rewindEnergy.cost) {
        controlMessage.text = "NOT ENOUGH REWIND ENERGY";
        controlMessage.until = now + 1600;
        return;
    }

    const currentState = history[history.length - 1].state;
    let rewindIndex = history.length - 2;

    while (rewindIndex >= 0 &&
        controlActionsMatch(control, currentState, history[rewindIndex].state)) {
        rewindIndex -= 1;
    }

    if (rewindIndex < 0) {
        controlMessage.text = `${control.label}: NO RECENT ACTION`;
        controlMessage.until = performance.now() + 1600;
        return;
    }

    const previousSnapshot = history[rewindIndex];
    history.splice(rewindIndex + 1);
    applyControlState(control, previousSnapshot.state);
    if (currentLevel === "level-one" &&
        levelOne.challengeIndex === 3 &&
        control.id === "valve-b" &&
        levelOne.rewindTargetReady) {
        levelOne.rewindCompleted = true;
    }

    if (currentLevel === "level-two" &&
        levelTwo.challengeIndex === 1 &&
        control.id === "valve-d" &&
        levelTwo.rewindTargetReady) {
        levelTwo.rewindCompleted = true;
    }
    rewindEnergy.current -= rewindEnergy.cost;
    rewindEnergy.cooldownUntil = now + rewindEnergy.cooldownDuration;
    controlMessage.text = `${control.label}: RECENT ACTION REWOUND`;
    controlMessage.until = now + 1600;
    playSound("rewind");
}

function findControlAtPoint(x, y, radius = 52) {
    return controlTargets.find((control) =>
        Math.hypot(control.x - x, control.y - y) <= radius
    );
}

function getNearestControl() {
    let nearestControl = null;
    let nearestDistance = 90;

    controlTargets.forEach((control) => {
        const distance = Math.hypot(control.x - player.x, control.y - player.y);
        if (distance < nearestDistance) {
            nearestControl = control;
            nearestDistance = distance;
        }
    });

    return nearestControl;
}

function drawControlFeedback(time) {
    const nearestControl = getNearestControl();
    const selectedControl = getSelectedControl();
    const showMessage = controlMessage.until > time;

    if (!showMessage && !nearestControl && !selectedControl) {
        return;
    }

    context.save();
    context.fillStyle = "rgba(9, 11, 11, 0.86)";
    context.fillRect(218, 558, 364, 30);
    context.strokeStyle = "rgba(243, 179, 95, 0.58)";
    context.lineWidth = 2;
    context.strokeRect(218, 558, 364, 30);
    context.fillStyle = palette.steam;
    context.font = "600 11px 'Roboto Mono', monospace";
    context.textAlign = "center";
    context.fillText(
        showMessage
            ? controlMessage.text
            : selectedControl
                ? `Selected: ${selectedControl.label} | R: Rewind`
                : `E / Click: ${nearestControl.label}`,
        400,
        578
    );
    context.restore();
}

function drawControlSelection(time) {
    const selectedControl = getSelectedControl();
    if (!selectedControl) {
        return;
    }

    const pulse = 38 + Math.sin(time * 0.006) * 4;
    context.save();
    context.translate(selectedControl.x, selectedControl.y);
    context.strokeStyle = palette.brass;
    context.lineWidth = 3;
    context.setLineDash([8, 7]);
    context.beginPath();
    context.arc(0, 0, pulse, 0, Math.PI * 2);
    context.stroke();
    context.restore();
}

function drawSteam(time) {
    context.save();
    context.fillStyle = "rgba(231, 224, 207, 0.16)";
    const steamPuffs = [
        [190, 250, 25],
        [384, 225, 22],
        [592, 258, 27],
        [690, 182, 20]
    ];

    steamPuffs.forEach(([x, y, radius], index) => {
        const lift = (time * (0.022 + index * 0.003)) % 82;
        const drift = Math.sin(time * 0.0015 + index * 1.7) * 12;
        const fade = 1 - lift / 82;
        context.globalAlpha = Math.max(0.08, fade * 0.7);
        context.beginPath();
        context.arc(
            x + drift,
            y - lift,
            radius * (0.8 + fade * 0.2),
            0,
            Math.PI * 2
        );
        context.arc(
            x + 18 + drift,
            y - 20 - lift * 0.78,
            radius * 0.72 * (0.8 + fade * 0.2),
            0,
            Math.PI * 2
        );
        context.fill();
    });
    context.globalAlpha = 1;
    context.restore();
}

function updatePlayer(deltaSeconds) {
    if (!gameStarted) {
        player.moving = false;
        return;
    }

    let horizontal = 0;
    let vertical = 0;

    if (movementKeys.has("ArrowLeft") || movementKeys.has("a")) {
        horizontal -= 1;
    }
    if (movementKeys.has("ArrowRight") || movementKeys.has("d")) {
        horizontal += 1;
    }
    if (movementKeys.has("ArrowUp") || movementKeys.has("w")) {
        vertical -= 1;
    }
    if (movementKeys.has("ArrowDown") || movementKeys.has("s")) {
        vertical += 1;
    }

    if (horizontal === 0 && vertical === 0 && mouseTarget.active) {
        const targetX = mouseTarget.x - player.x;
        const targetY = mouseTarget.y - player.y;
        const distance = Math.hypot(targetX, targetY);

        if (distance <= 4) {
            mouseTarget.active = false;
        } else {
            horizontal = targetX / distance;
            vertical = targetY / distance;
        }
    }

    player.moving = horizontal !== 0 || vertical !== 0;

    if (player.moving) {
        const length = Math.hypot(horizontal, vertical);
        horizontal /= length;
        vertical /= length;

        player.x += horizontal * player.speed * deltaSeconds;
        player.y += vertical * player.speed * deltaSeconds;
        player.walkCycle += deltaSeconds * 11;

        if (horizontal !== 0) {
            player.facing = Math.sign(horizontal);
        }
    }

    player.x = Math.max(24, Math.min(canvas.width - 24, player.x));
    player.y = Math.max(248, Math.min(546, player.y));
}

function drawMouseTarget(time) {
    if (!mouseTarget.active || !gameStarted) {
        return;
    }

    const pulse = 8 + Math.sin(time * 0.006) * 3;
    context.save();
    context.translate(mouseTarget.x, mouseTarget.y);
    context.strokeStyle = palette.brass;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, pulse, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(-pulse - 5, 0);
    context.lineTo(-pulse + 5, 0);
    context.moveTo(pulse - 5, 0);
    context.lineTo(pulse + 5, 0);
    context.moveTo(0, -pulse - 5);
    context.lineTo(0, -pulse + 5);
    context.moveTo(0, pulse - 5);
    context.lineTo(0, pulse + 5);
    context.stroke();
    context.restore();
}

function drawPlayer(time) {
    const walkAmount = player.moving ? Math.sin(player.walkCycle) : 0;
    const idleBob = player.moving ? 0 : Math.sin(time * 0.003) * 1.5;
    const legSwing = walkAmount * 7;
    const armSwing = walkAmount * 5;

    context.save();
    context.translate(player.x, player.y + idleBob);
    context.scale(player.facing, 1);

    context.fillStyle = "rgba(0, 0, 0, 0.38)";
    context.beginPath();
    context.ellipse(0, 3, 26, 8, 0, 0, Math.PI * 2);
    context.fill();

    context.save();
    context.translate(-10, -17);
    context.rotate(legSwing * Math.PI / 180);
    context.fillStyle = palette.coal;
    roundedRect(-6, -2, 12, 31, 5);
    context.fill();
    context.fillStyle = "#5d3c2e";
    context.fillRect(-7, 22, 15, 8);
    context.restore();

    context.save();
    context.translate(10, -17);
    context.rotate(-legSwing * Math.PI / 180);
    context.fillStyle = palette.coal;
    roundedRect(-6, -2, 12, 31, 5);
    context.fill();
    context.fillStyle = "#5d3c2e";
    context.fillRect(-8, 22, 15, 8);
    context.restore();

    context.fillStyle = "#3b2a24";
    roundedRect(-19, -68, 38, 55, 10);
    context.fill();
    context.strokeStyle = palette.copper;
    context.lineWidth = 4;
    context.stroke();

    context.fillStyle = palette.copper;
    context.fillRect(-17, -60, 34, 12);
    context.fillRect(-17, -36, 34, 10);

    context.save();
    context.translate(-20, -48);
    context.rotate(-armSwing * Math.PI / 180);
    context.fillStyle = "#3b2a24";
    roundedRect(-5, -5, 10, 31, 5);
    context.fill();
    context.restore();

    context.save();
    context.translate(20, -48);
    context.rotate(armSwing * Math.PI / 180);
    context.fillStyle = "#3b2a24";
    roundedRect(-5, -5, 10, 31, 5);
    context.fill();
    context.restore();

    context.fillStyle = palette.coal;
    context.beginPath();
    context.arc(0, -80, 19, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#c68856";
    context.beginPath();
    context.arc(0, -78, 14, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = palette.iron;
    context.fillRect(-16, -91, 32, 9);
    context.fillRect(-12, -99, 24, 10);

    context.fillStyle = palette.brass;
    context.fillRect(-14, -82, 28, 8);
    context.fillStyle = "#88c4c7";
    context.fillRect(-11, -80, 9, 5);
    context.fillRect(2, -80, 9, 5);

    context.fillStyle = palette.copper;
    context.fillRect(-27, -63, 8, 38);
    context.restore();
}

function drawFactory(time = 0) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawBrickWall();

    drawWindow(42, 48, 118, 142);
    drawWindow(640, 42, 118, 142);

    drawNetwork(time);
    drawMovingBlockers();

    drawPlatform(42, 425, 716);
    drawBoiler(155, 310, 1);
    drawBoiler(642, 314, 1);
    drawMachine(
        394,
        392,
        pressureSystem.machineOperating,
        networkControls.switchOn
    );

    drawGear(343, 478, 54, 14, networkControls.gearAngle);
    drawGear(478, 478, 42, 12, -networkControls.gearAngle * 0.8);
    drawGear(64, 510, 34, 10, time * 0.0003);

    context.fillStyle = "#0d0f0f";
    context.fillRect(0, 546, canvas.width, 54);
    context.fillStyle = "#3b4140";
    context.fillRect(0, 546, canvas.width, 8);

    context.fillStyle = "rgba(255, 255, 255, 0.08)";
    for (let x = 0; x < canvas.width; x += 64) {
        context.beginPath();
        context.moveTo(x, 600);
        context.lineTo(x + 32, 546);
        context.lineTo(x + 48, 546);
        context.lineTo(x + 16, 600);
        context.fill();
    }

    drawSteam(time);
    drawPressureHud();
    drawObjectiveHud();
    drawRewindHud(time);
    drawControlSelection(time);
    drawControlFeedback(time);
    drawMouseTarget(time);
    drawPlayer(time);
}

function animate(time) {
    const deltaSeconds = previousFrameTime === 0
        ? 0
        : Math.min((time - previousFrameTime) / 1000, 0.05);
    previousFrameTime = time;

    updatePlayer(deltaSeconds);
    updateMovingBlockers(deltaSeconds);
    updatePressureShift(deltaSeconds);
    updatePressureSystem(deltaSeconds);
    updateFailureState(deltaSeconds);
    updateControls(deltaSeconds);
    updateRewindEnergy(deltaSeconds);
    updateLevelOne(deltaSeconds);
    updateLevelTwo(deltaSeconds);
    updateObjectHistory(time);
    drawFactory(time);
    window.requestAnimationFrame(animate);
}

window.requestAnimationFrame(animate);
loadLevelTwoUnlock();

startButton.addEventListener("click", () => {
    initializeAudio();
    playSound("start");
    gameStarted = true;
    initializeLevelOne();
    initializeObjectHistory(performance.now());
    initializeRewindEnergy();
    mainMenu.hidden = true;
    gameMessage.hidden = true;
    canvas.focus();
});

function startLevelTwo() {
    initializeAudio();
    playSound("start");
    gameStarted = true;
    initializeLevelTwo();
    initializeObjectHistory(performance.now());
    initializeRewindEnergy();
    mainMenu.hidden = true;
    gameMessage.hidden = true;
    canvas.focus();
}

function restartCurrentLevel() {
    gameStarted = true;
    if (currentLevel === "level-two") {
        initializeLevelTwo();
    } else {
        initializeLevelOne();
    }
    initializeObjectHistory(performance.now());
    initializeRewindEnergy();
    gameMessage.hidden = true;
    canvas.focus();
}

soundToggleButton.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    updateSoundButton();
    if (soundEnabled) {
        initializeAudio();
        playSound("toggle");
    }
});

levelTwoButton.addEventListener("click", startLevelTwo);
victoryLevelTwoButton.addEventListener("click", startLevelTwo);

restartLevelButton.addEventListener("click", () => {
    restartCurrentLevel();
});

window.addEventListener("keydown", (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "m" && !event.repeat) {
        soundEnabled = !soundEnabled;
        updateSoundButton();
        if (soundEnabled) {
            initializeAudio();
            playSound("toggle");
        }
        event.preventDefault();
        return;
    }

    if (key === "x" && mainMenu.hidden && !event.repeat) {
        restartCurrentLevel();
        event.preventDefault();
        return;
    }

    if (key === "e") {
        if (!event.repeat && gameStarted) {
            const control = getNearestControl();
            if (control) {
                toggleControl(control);
            }
        }
        event.preventDefault();
        return;
    }

    if (key === "r") {
        if (!event.repeat && gameStarted) {
            rewindSelectedControl();
        }
        event.preventDefault();
        return;
    }

    if (!movementKeyNames.has(key)) {
        return;
    }

    event.preventDefault();
    mouseTarget.active = false;
    movementKeys.add(key);
});

window.addEventListener("keyup", (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    movementKeys.delete(key);
});

window.addEventListener("blur", () => {
    movementKeys.clear();
    mouseTarget.active = false;
});

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        movementKeys.clear();
        mouseTarget.active = false;
        previousFrameTime = 0;
    }
});

canvas.addEventListener("pointerdown", (event) => {
    if (!gameStarted) {
        return;
    }

    const bounds = canvas.getBoundingClientRect();
    const scaleX = canvas.width / bounds.width;
    const scaleY = canvas.height / bounds.height;

    const pointerX = Math.max(0, Math.min(canvas.width,
        (event.clientX - bounds.left) * scaleX));
    const pointerY = Math.max(0, Math.min(canvas.height,
        (event.clientY - bounds.top) * scaleY));
    const control = findControlAtPoint(pointerX, pointerY);

    if (control) {
        toggleControl(control);
        canvas.focus();
        return;
    }

    mouseTarget.x = Math.max(24, Math.min(canvas.width - 24, pointerX));
    mouseTarget.y = Math.max(248, Math.min(546, pointerY));
    mouseTarget.active = true;
    movementKeys.clear();
    canvas.focus();
});
